import {
  installEmojiPlugin,
  listEmojiGroups,
  searchEmojis,
  EMOJI_REGEX,
  FULLY_QUALIFIED_EMOJI_REGEX,
  emojiRegex,
  findEmojiRegex,
  isValidEmoji,
  extractEmojis,
  parseEmojis,
} from '../../dist/v1/regexp/Emoji.mjs';
import { all as patterns, catalogData } from '../../dist/v1/regexp/_/emoji.mjs';
import { section, TestRunner } from './_helpers.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

// Pin the compiled patterns separately from the official corpus. This catches
// extra branches and duplicates even if they pass every positive example.
const integrity = {
  'fully-qualified': [3944, '1fdb89bfc42b2082116b513c22d1f5d1b4e946910cdc5d4b8cec8c2866bcc7d8'],
  'minimally-qualified': [1029, '0a935311bd6264ed4f386be3bc21752fedfcb736c18e67477774fae52264a30e'],
  unqualified: [243, '341ad0b1963cb1df86ab132a92d176064b03f7b3922f3a0f2cf9386658ebe43e'],
  component: [9, 'a8c2a63d30c3f7b19feaa52006229951e4fbbc88ac0548582962be76bf070d34'],
};
const statuses = Object.keys(integrity);

function checkLists(t, entries) {
  section('Unicode Emoji 17.0 — list integrity');
  t.deepEqual(Object.keys(patterns), statuses, 'exact list names and order');
  for (const [status, [total, digest]] of Object.entries(integrity)) {
    const serialized = JSON.stringify(patterns[status]);
    const actual = serialized && createHash('sha256').update(serialized).digest('hex');
    t.equal(actual, digest, status + ' — generated patterns SHA-256');
    const regex = emojiRegex(status);
    const missing = [];
    const unexpected = [];
    let accepted = 0;
    for (const [emoji, entry] of entries) {
      const matches = regex.test(emoji);
      if (matches) accepted++;
      if (matches !== (entry.status === status)) {
        (matches ? unexpected : missing).push(emoji);
      }
    }
    t.ok(
      accepted === total && !missing.length && !unexpected.length,
      status +
        ' — ' +
        accepted +
        '/' +
        total +
        ' accepted, ' +
        (entries.size - accepted) +
        ' rejected',
      { missing: missing.slice(0, 5), unexpected: unexpected.slice(0, 5) },
    );
  }
}

// Independent of build/emoji.mjs and the runtime's Unicode property tables.
// https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt
function readCorpus(t) {
  const data = readFileSync(new URL('../fixtures/unicode/emoji-test-17.0.txt', import.meta.url));
  t.equal(
    createHash('sha256').update(data).digest('hex'),
    '1d8a944f88d7952f7ef7c5167fef3c67995bcae24543949710231b03a201acda',
    'official Emoji 17.0 file is byte-for-byte intact',
  );
  const entries = new Map();
  let group, subgroup;

  for (const [index, line] of data.toString('utf8').split('\n').entries()) {
    if (line.startsWith('# group:')) group = line.split(': ')[1];
    if (line.startsWith('# subgroup:')) subgroup = line.split(': ')[1];
    if (!line.trim() || line.startsWith('#')) continue;
    const [fields, comment] = line.split(/\s+# /, 2);
    const [hex, status] = fields.split(';').map((field) => field.trim());
    const codePoints = hex.split(' ').map((code) => Number('0x' + code));
    const emoji = String.fromCodePoint(...codePoints);
    if (entries.has(emoji) || comment?.split(' ')[0] !== emoji) {
      throw new Error('Duplicate or mismatched emoji on line ' + (index + 1) + ': ' + hex);
    }
    const [, release, ...words] = comment.split(' ');
    const name = words.join(' ');
    const aliases = [];
    const separator = name.indexOf(': ');
    if (separator !== -1) {
      const rest = name.slice(separator + 2);
      aliases.push(name.slice(0, separator), rest, ...rest.split(', '));
    }
    if (name.endsWith(')')) aliases.push(...name.slice(0, -1).split(' ('));
    if (name.includes('“')) aliases.push(name.split('“')[1].split('”')[0]);
    entries.set(emoji, {
      aliases: [...new Set(aliases)],
      codePoints,
      status,
      group,
      subgroup,
      version: release.slice(1),
      name,
    });
    if (!statuses.includes(status))
      throw new Error('Unknown Unicode status on line ' + (index + 1));
  }
  t.equal(entries.size, 5225, 'unique official entries');
  return entries;
}

function checkPayload(t, expected) {
  section('Unicode 17.0 — raw payload and exact lookup coverage');
  const reference = {};
  for (const { group, subgroup, emoji, name, version, status } of expected) {
    const children = (reference[group] ??= {});
    const rows = (children[subgroup] ??= []);
    rows.push([emoji, name, version, statuses.indexOf(status)]);
  }
  const payload = JSON.parse(catalogData);
  t.deepEqual(Object.keys(payload), Object.keys(reference), 'exact group names and order');
  t.ok(
    isDeepStrictEqual(
      listEmojiGroups(),
      Object.entries(reference).map(([group, children]) => ({
        group,
        subgroups: Object.keys(children),
      })),
    ),
    'all category paths and menu order',
  );
  const errors = [];
  let count = 0;
  for (const [group, children] of Object.entries(reference)) {
    const actual = payload[group] ?? {};
    if (!isDeepStrictEqual(Object.keys(actual), Object.keys(children)))
      errors.push({ group, reason: 'subgroup names or order' });
    for (const [subgroup, rows] of Object.entries(children)) {
      const data = actual[subgroup] ?? [];
      count += data.length;
      if (data.length !== rows.length)
        errors.push({ group, subgroup, expected: rows.length, actual: data.length });
      rows.forEach((row, index) => {
        if (!isDeepStrictEqual(data[index], row))
          errors.push({ group, subgroup, index, expected: row, actual: data[index] });
      });
    }
  }
  t.ok(
    !errors.length && count === expected.length,
    count + ' payload rows — exact sequences, names, versions, status indexes and positions',
    errors.slice(0, 5),
  );

  const probes = {
    'literal emoji': (row) => ({ query: row.emoji }),
    'Unicode U+ sequence': (row) => ({
      query: row.codePoints.map((cp) => 'U+' + cp.toString(16).padStart(4, '0')).join(' '),
    }),
    'bare hexadecimal sequence': (row) => ({
      query: row.codePoints.map((cp) => cp.toString(16).padStart(4, '0')).join(' '),
    }),
    'numeric code points': (row) => ({ codePoints: row.codePoints }),
    'emoji within group, subgroup and qualification': (row) => ({
      query: row.emoji,
      group: row.group,
      subgroup: row.subgroup,
      selection: row.status,
    }),
  };
  for (const [label, options] of Object.entries(probes)) {
    const failures = [];
    for (const row of expected) {
      const result = searchEmojis(options(row));
      if (result.total !== 1 || !isDeepStrictEqual(result.items, [row]))
        failures.push({ expected: row, total: result.total, first: result.items[0] });
    }
    t.ok(
      !failures.length,
      label + ' — ' + (expected.length - failures.length) + '/' + expected.length,
      failures.slice(0, 3),
    );
  }
}

function checkSearchVisibility(t, expected) {
  section('Catalog visibility — official names, categories and pages');
  const byName = new Map();
  const primary = new Set();
  const aliases = new Set();
  const categories = new Set();
  for (const row of expected) {
    primary.add(row.name);
    for (const alias of row.aliases) aliases.add(alias);
    for (const key of new Set([row.name, ...row.aliases].map((s) => s.toLowerCase()))) {
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(row);
    }
    categories.add(row.group.toLowerCase());
    categories.add(row.subgroup.toLowerCase());
  }
  t.equal(aliases.size, 797, 'distinct aliases derived from the official labels');
  t.equal(
    expected.flatMap((row) => row.aliases).length,
    8471,
    'all derived aliases across qualification variants',
  );
  t.equal(primary.size, 3953, 'distinct Unicode 17.0 names');
  const failures = [];
  const visible = new Set();
  for (const [name, rows] of byName) {
    const { items, total } = searchEmojis({ name });
    if (total !== rows.length || !isDeepStrictEqual(items, rows))
      failures.push({ name, expected: rows.length, total });
    for (const row of items) visible.add(row.emoji);
  }
  t.ok(
    !failures.length,
    'exact name and all qualification variants — ' +
      (byName.size - failures.length) +
      '/' +
      byName.size,
    failures.slice(0, 3),
  );
  t.equal(
    visible.size,
    expected.length,
    'unique sequences returned by exact names — ' + visible.size + '/' + expected.length,
  );
  const fragments = new Set();
  for (const name of byName.keys()) {
    const word = name.match(/[a-z]{5,}/)?.[0];
    if (name.length > 1)
      fragments.add(word ? word.slice(1, 4) : name.slice(0, Math.min(3, name.length - 1)).trim());
  }
  const normalized = expected.map(({ name, aliases, group, subgroup }) => [
    [name, ...aliases].map((value) => value.toLowerCase()),
    group.toLowerCase(),
    subgroup.toLowerCase(),
  ]);
  for (const [label, terms] of [
    ['emoji names and aliases', byName],
    ['partial name fragments', fragments],
    ['group and subgroup names', categories],
  ]) {
    const errors = [];
    const found = new Set();
    for (const query of terms.keys()) {
      const matches = expected.filter((_, i) => {
        const [labels, group, subgroup] = normalized[i];
        return (
          labels.some((value) => value.includes(query)) || group === query || subgroup === query
        );
      });
      const { items, total } = searchEmojis({ query });
      if (total !== matches.length || !isDeepStrictEqual(items, matches))
        errors.push({ query, expected: matches.length, total });
      for (const row of items) found.add(row.emoji);
    }
    t.ok(
      !errors.length && terms.size > 0 && found.size === expected.length,
      `query by ${label} — ${terms.size - errors.length}/${terms.size} terms, ${found.size}/${expected.length} sequences`,
      errors.slice(0, 3),
    );
  }
  t.deepEqual(
    searchEmojis({ name: 'Brazil' }).items.map((row) => row.emoji),
    ['🇧🇷'],
    'country name alias',
  );
  t.ok(
    searchEmojis({ name: 'medium_skin_tone', allowUnderscores: true }).items.some(
      (row) => row.emoji === '👋🏽',
    ),
    'qualifier aliases with underscores',
  );
  t.ok(
    searchEmojis({ name: 'service charge' }).items.some((row) => row.emoji === '🈂️'),
    'quoted alias',
  );
  t.ok(
    searchEmojis({ name: 'blood type' }).items.some((row) => row.emoji === '🅰️'),
    'parenthetical alias',
  );
  const names = [...byName.keys()];
  const pageSize = 64;
  const pages = Math.ceil(expected.length / pageSize);
  const incorrectPages = [];
  for (let page = 1; page <= pages; page++) {
    const start = (page - 1) * pageSize;
    const result = searchEmojis({ name: names, page, pageSize });
    if (
      result.total !== expected.length ||
      result.totalPages !== pages ||
      !isDeepStrictEqual(result.items, expected.slice(start, start + pageSize))
    )
      incorrectPages.push(page);
  }
  t.ok(
    !incorrectPages.length,
    `all names across ${pages} pages — ${expected.length} records in order without gaps or duplicates`,
    { incorrectPages },
  );
  const options = {
    name: [' RED HEART ', 'grinning face', 'red heart'],
    group: 'Smileys & Emotion',
    subgroup: 'heart',
    selection: 'strict',
  };
  t.deepEqual(
    searchEmojis(options).items.map((row) => row.emoji),
    ['❤️'],
    'exact names intersect with nested filters and qualification',
  );
  t.equal(searchEmojis({ name: [] }).total, 0, 'empty name list');
  t.equal(searchEmojis({ name: 'grinning' }).total, 0, 'exact name excludes partial matches');
}

function checkTypos(t) {
  section('Optional typo tolerance — full names and fragments');
  const target = { codePoints: 0x1f600 };
  for (const name of ['grinning fac', 'grinning faace', 'grinning faxe', 'grinning faec']) {
    t.equal(searchEmojis({ ...target, name }).total, 0, 'disabled by default — ' + name);
    t.equal(searchEmojis({ ...target, name, maxTypos: 1 }).total, 1, 'one edit — ' + name);
  }
  const query = 'rinnxng z';
  for (const maxTypos of [0, 1, 2, 3]) {
    t.equal(
      searchEmojis({ ...target, query, maxTypos }).total,
      Number(maxTypos >= 2),
      'partial query with limit ' + maxTypos,
    );
  }
  t.equal(
    searchEmojis({ ...target, name: 'grinning', maxTypos: 1 }).total,
    0,
    'name still matches the whole string',
  );
  const filters = { name: ['RED HAERT', 'grining face'], maxTypos: 1 };
  const matches = searchEmojis(filters);
  t.deepEqual(
    matches.items.map((row) => row.emoji),
    ['😀', '❤️', '❤'],
    'multiple names, variants and CLDR order',
  );
  t.deepEqual(
    searchEmojis({ ...filters, pageSize: 1, page: 2 }).items,
    matches.items.slice(1, 2),
    'pagination after fuzzy matching',
  );
  t.equal(
    searchEmojis({ ...filters, subgroup: 'heart', selection: 'strict' }).total,
    1,
    'nested filters and strict qualification',
  );
  t.equal(
    searchEmojis({ ...filters, subgroup: 'haert' }).total,
    0,
    'category filters remain exact',
  );
  for (const literal of ['😀', 'U+1F600', '0x1f600'])
    t.equal(searchEmojis({ query: literal, maxTypos: 5 }).total, 1, 'exact lookup — ' + literal);
  for (const maxTypos of [-1, 0.5, NaN, Infinity, '1', null])
    t.throws(() => searchEmojis({ maxTypos }), 'invalid maxTypos ' + String(maxTypos));
}

function checkFieldLimits(t) {
  section('Independent typo limits');
  const target = { codePoints: 0x1f600 };
  const cases = [
    ['maxNameTypos', { ...target, name: ['grining face', 'unknown'] }],
    ['maxQueryTypos', { ...target, query: 'grining' }],
    ['maxGroupTypos', { ...target, group: ['Smileys & Emotin'] }],
    ['maxSubgroupTypos', { ...target, subgroup: 'face-smilng' }],
    ['maxGroupTypos', { ...target, query: 'Smileys & Emotin' }],
    ['maxSubgroupTypos', { ...target, query: 'face-smilng' }],
    ['maxEmojiTypos', { ...target, query: '😁' }],
    ['maxHexTypos', { ...target, query: 'U+1F601' }],
    ['maxCodePointTypos', { codePoints: 0x1f601, query: '😀' }],
  ];
  for (const [key, filters] of cases) {
    t.equal(searchEmojis(filters).total, 0, key + ' defaults to exact');
    t.equal(searchEmojis({ ...filters, [key]: 1 }).total, 1, key + ' allows one edit');
    t.equal(searchEmojis({ ...filters, maxTypos: 1, [key]: 0 }).total, 0, key + ' explicit zero');
    t.throws(() => searchEmojis({ [key]: -1 }), key + ' rejects negative limits');
  }
  const combined = {
    group: 'Smileys & Emotin',
    subgroup: 'face-smilng',
    name: 'grining fase',
    query: 'grinnnng',
    maxGroupTypos: 1,
    maxSubgroupTypos: 1,
    maxNameTypos: 2,
    maxQueryTypos: 1,
  };
  t.deepEqual(
    searchEmojis(combined).items.map((row) => row.emoji),
    ['😀'],
    'different limits intersect',
  );
  t.equal(
    searchEmojis({ ...combined, maxNameTypos: 1 }).total,
    0,
    'one stricter field excludes the result',
  );
  t.equal(
    searchEmojis({ query: '👩‍💻', maxEmojiTypos: 1, codePoints: [0x1f469, 0x1f3fd, 0x200d, 0x1f4bb] })
      .total,
    1,
    'one supplementary scalar insertion',
  );
  t.equal(
    searchEmojis({ query: 'U+1F600', maxEmojiTypos: 1 }).total,
    1,
    'literal tolerance does not expand hex',
  );
  t.equal(
    searchEmojis({ query: '😀', maxHexTypos: 1 }).total,
    1,
    'hex tolerance does not expand literal',
  );
  t.equal(
    searchEmojis({ query: 'U+1F600', maxHexTypos: 1, pageSize: 2 }).items.length,
    2,
    'hex lookup expands before pagination',
  );
  t.equal(
    searchEmojis({ codePoints: 0x110000, maxCodePointTypos: 2 }).total,
    0,
    'invalid scalars remain invalid',
  );
}

function checkPluginSearch(t) {
  section('Catalog plugins, selected categories and typed labels');
  const before = searchEmojis();
  const original = before.items[0];
  const target = { codePoints: original.codePoints };
  const addition = { group: 'Smileys & Emotion', subgroup: 'face-smiling', name: 'custom smile' };
  const custom = '😀\u200d😀';
  const plugin = { additions: { [custom]: addition } };
  t.throws(() => installEmojiPlugin(plugin), 'new sequences disabled by default');
  t.throws(
    () => installEmojiPlugin(plugin, { allowNewEmojis: 1 }),
    'explicit boolean permission required',
  );
  t.throws(
    () => installEmojiPlugin({ additions: { '😀': addition } }, { allowNewEmojis: true }),
    'existing sequences cannot be overwritten',
  );
  for (const forbidden of ['emoji', 'codePoints', 'status', 'version', 'group', 'subgroup']) {
    t.throws(
      () => installEmojiPlugin({ names: { '😀': { [forbidden]: 'changed' } } }),
      'reject changes to ' + forbidden,
    );
  }
  t.throws(
    () => installEmojiPlugin({ names: { '😀': 'changed', unknown: 'unknown' } }),
    'unknown key rejects entire plugin',
  );
  t.throws(
    () => installEmojiPlugin({ groups: { Flags: 'Objects' } }),
    'translations cannot merge categories',
  );
  t.throws(
    () => installEmojiPlugin({ subgroups: { heart: 'face-smiling' } }),
    'subgroup collision',
  );
  t.ok(isDeepStrictEqual(searchEmojis(), before), 'failed installations preserve every row');
  t.equal(searchEmojis({ query: '😀' }).items[0].name, original.name, 'warm exact index');
  const names = ['rosto sorridente', 'cara feliz'];
  const uninstall = installEmojiPlugin({
    groups: { 'Smileys & Emotion': 'Rostos e Emoções' },
    subgroups: { 'face-smiling': 'Rostos felizes' },
    names: { '😀': names },
    aliases: { '😀': ['sorriso_grande', 'cara feliz'], '❤️': 'coração vermelho', '🇧🇷': 'Brasil' },
  });
  try {
    names[0] = 'mutated';
    t.deepEqual(
      searchEmojis({ name: 'Brasil' }).items[0]?.aliases,
      ['flag', 'Brazil', 'Brasil'],
      'plugin extends default aliases',
    );
    const menu = listEmojiGroups()[0];
    t.equal(menu.group, 'Rostos e Emoções', 'translated group menu');
    t.equal(menu.subgroups[0], 'Rostos felizes', 'translated subgroup menu');
    const row = searchEmojis({ query: '😀' }).items[0];
    t.equal(row.name, 'rosto sorridente', 'translation invalidates existing lookup');
    t.deepEqual(
      row.aliases,
      ['cara feliz', 'sorriso_grande'],
      'replace and append names without duplicates',
    );
    row.aliases.push('changed');
    t.equal(searchEmojis({ name: 'changed' }).total, 0, 'returned aliases are isolated');
    t.equal(
      searchEmojis({ ...target, name: original.name }).total,
      0,
      'replacement removes old name',
    );
    t.equal(
      searchEmojis({ name: 'coração vermelho' }).items[0].name,
      'red heart',
      'alias preserves primary name',
    );
    const localized = searchEmojis().items;
    t.ok(
      localized.length === before.total &&
        localized.every(({ emoji, codePoints, version, status }, i) => {
          const expected = before.items[i];
          return (
            emoji === expected.emoji &&
            isDeepStrictEqual(codePoints, expected.codePoints) &&
            version === expected.version &&
            status === expected.status
          );
        }),
      'all 5,225 identities, code points, versions and statuses unchanged',
    );
    const selected = { selectedGroup: menu.group, selectedSubgroup: menu.subgroups[0] };
    t.equal(
      searchEmojis({ ...selected, query: 'cara feliz' }).total,
      1,
      'typed alias inside selected categories',
    );
    for (const [field, value] of [
      ['selectedGroup', 'Rostos_e_Emoções'],
      ['selectedSubgroup', 'Rostos felize'],
    ]) {
      t.equal(
        searchEmojis({
          ...target,
          ...selected,
          [field]: value,
          allowUnderscores: true,
          maxGroupTypos: 5,
          maxSubgroupTypos: 5,
        }).total,
        0,
        field + ' stays exact',
      );
    }
    t.equal(
      searchEmojis({ ...selected, group: 'Flags' }).total,
      0,
      'typed group cannot override menu selection',
    );
    t.equal(
      searchEmojis({ ...selected, subgroup: 'heart' }).total,
      0,
      'typed subgroup cannot override menu selection',
    );
    for (const [key, field, value, typo, limit] of [
      ['allowNameUnderscores', 'name', 'rosto_sorridente', 'rosto_sorrident', 'maxNameTypos'],
      ['allowQueryUnderscores', 'query', 'cara_feliz', 'cara_felix', 'maxQueryTypos'],
      ['allowGroupUnderscores', 'group', 'Rostos_e_Emoções', 'Rostos_e_Emoçõe', 'maxGroupTypos'],
      [
        'allowSubgroupUnderscores',
        'subgroup',
        'Rostos_felizes',
        'Rostos_felize',
        'maxSubgroupTypos',
      ],
    ]) {
      const filter = { ...target, [field]: value };
      t.equal(searchEmojis(filter).total, 0, key + ' disabled by default');
      t.equal(
        searchEmojis({ ...filter, allowUnderscores: true }).total,
        1,
        key + ' inherits global flag',
      );
      t.equal(
        searchEmojis({ ...filter, allowUnderscores: true, [key]: false }).total,
        0,
        key + ' explicit false',
      );
      t.equal(
        searchEmojis({ ...target, [field]: typo, [key]: true, [limit]: 1 }).total,
        1,
        key + ' before edit distance',
      );
      t.throws(() => searchEmojis({ [key]: 1 }), key + ' requires a boolean');
    }
    t.equal(
      searchEmojis({ name: 'sorriso grande', allowUnderscores: true }).total,
      1,
      'underscore in catalog label',
    );
    t.equal(
      searchEmojis({ query: 'Rostos_felizes', allowSubgroupUnderscores: true, ...target }).total,
      1,
      'category match in query',
    );
    const undo = installEmojiPlugin({ names: { '😀': ['novo', 'novo nome'] } });
    try {
      t.throws(uninstall, 'reverse removal order enforced');
      t.equal(searchEmojis({ name: 'novo nome' }).total, 1, 'second plugin replaces aliases');
    } finally {
      undo();
    }
    t.equal(searchEmojis({ name: 'cara feliz' }).total, 1, 'previous translation restored');
  } finally {
    uninstall();
  }
  const remove = installEmojiPlugin(plugin, { allowNewEmojis: true });
  try {
    t.equal(searchEmojis().total, before.total + 1, 'authorized catalog addition');
    t.equal(
      searchEmojis({ codePoints: [0x1f600, 0x200d, 0x1f600] }).items[0].emoji,
      custom,
      'new sequence lookup',
    );
    t.equal(isValidEmoji(custom), false, 'official regex unchanged');
  } finally {
    remove();
  }
  t.ok(isDeepStrictEqual(searchEmojis(), before), 'uninstall restores complete original catalog');
  t.equal(searchEmojis({ query: custom }).total, 0, 'no stale custom lookup');
}

// Compare whole records and page metadata, keeping a few reproducible failures.
function checkSearchCases(t, label, cases) {
  let checked = 0;
  let failed = 0;
  const examples = [];
  for (const [options, rows] of cases) {
    checked++;
    const { page = 1, pageSize = rows.length } = options;
    const start = (page - 1) * pageSize;
    const expected = rows.slice(start, start + pageSize);
    const result = searchEmojis(options);
    if (
      result.total === rows.length &&
      result.page === page &&
      result.pageSize === pageSize &&
      result.totalPages === (rows.length ? Math.ceil(rows.length / pageSize) : 0) &&
      isDeepStrictEqual(result.items, expected)
    )
      continue;
    failed++;
    if (examples.length < 3) {
      const i = expected.findIndex((row, index) => !isDeepStrictEqual(row, result.items[index]));
      const index = i < 0 ? expected.length : i;
      examples.push({
        options,
        expectedTotal: rows.length,
        actualTotal: result.total,
        index,
        expected: expected[index],
        actual: result.items[index],
      });
    }
  }
  t.ok(checked > 0 && !failed, `${label} — ${checked - failed}/${checked} searches`, examples);
}

function checkSearchMatrix(t, expected) {
  section('Menu paths, qualification filters and complete page traversal');
  const groups = [...new Set(expected.map((row) => row.group))];
  const subgroups = [...new Set(expected.map((row) => row.subgroup))];
  function* categoryCases() {
    for (const selectedGroup of groups) {
      const rows = expected.filter((row) => row.group === selectedGroup);
      yield [{ selectedGroup }, rows];
      for (const selectedSubgroup of subgroups) {
        const subset = rows.filter((row) => row.subgroup === selectedSubgroup);
        yield [{ selectedGroup, selectedSubgroup }, subset];
        yield [{ group: selectedGroup, subgroup: selectedSubgroup }, subset];
      }
    }
    for (const selectedSubgroup of subgroups)
      yield [{ selectedSubgroup }, expected.filter((row) => row.subgroup === selectedSubgroup)];
    for (const field of [
      'selectedGroup',
      'selectedSubgroup',
      'group',
      'subgroup',
      'name',
      'selection',
    ])
      yield [{ [field]: [] }, []];
  }
  checkSearchCases(t, 'all menu and typed paths, including incompatible pairs', categoryCases());

  function* qualificationCases() {
    for (let mask = 0; mask < 16; mask++) {
      const selection = statuses.filter((_, i) => mask & (1 << i));
      const rows = expected.filter((row) => selection.includes(row.status));
      yield [{ selection }, rows];
      const pageSize = 97;
      for (let page = 1; page <= Math.ceil(rows.length / pageSize) + 1; page++)
        yield [{ selection, page, pageSize }, rows];
      for (const subgroup of subgroups)
        yield [{ selection, subgroup }, rows.filter((row) => row.subgroup === subgroup)];
    }
    for (const selection of [true, false, 'strict', 'text', 'all', ...statuses]) {
      const included =
        selection === true || selection === 'strict'
          ? ['fully-qualified']
          : selection === 'text'
            ? statuses.slice(0, 3)
            : selection === false || selection === 'all'
              ? statuses
              : [selection];
      yield [{ selection }, expected.filter((row) => included.includes(row.status))];
    }
  }
  checkSearchCases(
    t,
    '16 list combinations, every subgroup, pages, presets and individual statuses',
    qualificationCases(),
  );

  section('Every Unicode sequence — typed input and independent edit limits');
  // Anchor a fuzzy probe with a different exact field so that the target must
  // survive every filter. The unanchored searches above check for extra results.
  const typed = (value) => value.replaceAll(' ', '_');
  const hex = (points) => points.map((cp) => '0x' + cp.toString(16).padStart(4, '0')).join(' ');
  const probes = {
    '0x sequence': (row) => ({ query: hex(row.codePoints) }),
    'exact menu and all typed categories': (row) => ({
      codePoints: row.codePoints,
      selectedGroup: [row.group],
      selectedSubgroup: [row.subgroup],
      group: [typed(row.group)],
      subgroup: [typed(row.subgroup)],
      allowUnderscores: true,
      selection: row.status,
      name: typed(row.name),
      query: typed(row.name),
    }),
    maxGroupTypos: (row) => ({
      codePoints: row.codePoints,
      group: typed(row.group) + 'x',
      allowGroupUnderscores: true,
    }),
    maxSubgroupTypos: (row) => ({
      codePoints: row.codePoints,
      subgroup: typed(row.subgroup) + 'x',
      allowSubgroupUnderscores: true,
    }),
    maxEmojiTypos: (row) => ({ codePoints: row.codePoints, query: row.emoji + '😀' }),
    maxHexTypos: (row) => ({
      codePoints: row.codePoints,
      query: hex([row.codePoints[0] ^ 1, ...row.codePoints.slice(1)]),
    }),
    maxCodePointTypos: (row) => ({
      query: row.emoji,
      codePoints: [row.codePoints[0] ^ 1, ...row.codePoints.slice(1)],
    }),
  };
  for (const [label, probe] of Object.entries(probes)) {
    function* cases() {
      for (const row of expected) {
        const options = probe(row);
        if (label.startsWith('max')) {
          yield [options, []];
          yield [{ ...options, [label]: 1 }, [row]];
        } else yield [options, [row]];
      }
    }
    checkSearchCases(t, label, cases());
  }
  for (const field of ['name', 'query']) {
    const limit = field === 'name' ? 'maxNameTypos' : 'maxQueryTypos';
    function* cases() {
      for (const row of expected) {
        for (const term of [row.name, ...row.aliases]) {
          const input = typed(term);
          const options = { codePoints: row.codePoints, allowUnderscores: true };
          yield [{ ...options, [field]: input }, [row]];
          yield [{ ...options, [field]: input + 'x', [limit]: 1 }, [row]];
        }
      }
    }
    checkSearchCases(
      t,
      limit + ' — every primary name and alias, underscores and one insertion',
      cases(),
    );
  }
}

// Synthetic labels exercise every key without maintaining a second Unicode file.
function checkTranslatedCatalog(t, expected) {
  section('Full catalog plugin — translated labels and aliases');
  const plugin = { groups: {}, subgroups: {}, names: {}, aliases: {} };
  const translated = expected.map((row, index) => {
    const group = 'Grupo ' + row.group;
    const subgroup = 'Subgrupo ' + row.subgroup;
    const name = 'Símbolo ' + index;
    const aliases = ['Apelido ' + index, 'Outro nome ' + index];
    plugin.groups[row.group] = group;
    plugin.subgroups[row.subgroup] = subgroup;
    plugin.names[row.emoji] = [name, aliases[0]];
    plugin.aliases[row.emoji] = aliases[1];
    return { ...row, group, subgroup, name, aliases };
  });
  const undo = installEmojiPlugin(plugin);
  try {
    function* cases() {
      yield [{}, translated];
      for (const row of translated) {
        const { group, subgroup, emoji, name, aliases, codePoints, status } = row;
        yield [
          {
            query: emoji,
            selectedGroup: group,
            selectedSubgroup: subgroup,
            name,
            selection: status,
          },
          [row],
        ];
        yield [
          {
            query: aliases[0].replaceAll(' ', '_'),
            name: aliases[1],
            allowUnderscores: true,
            codePoints,
            group,
            subgroup,
          },
          [row],
        ];
      }
      yield [{ name: translated.map((row) => row.aliases[1]) }, translated];
      yield [{ name: 'Brazil' }, []];
      yield [{ selectedGroup: 'Flags' }, []];
    }
    checkSearchCases(
      t,
      'translated names, replaced and appended aliases, menu and typed paths',
      cases(),
    );
  } finally {
    undo();
  }
  t.ok(
    isDeepStrictEqual(searchEmojis().items, expected),
    'all official records restored after plugin removal',
  );
}

function checkCatalog(t, entries) {
  const expected = Array.from(entries, ([emoji, record]) => ({ emoji, ...record }));
  checkPayload(t, expected);
  checkSearchVisibility(t, expected);
  checkSearchMatrix(t, expected);
  checkTranslatedCatalog(t, expected);
  checkTypos(t);
  checkFieldLimits(t);
  section('Group, subgroup and nested category filters');
  const result = searchEmojis();
  t.ok(
    result.total === 5225 && result.totalPages === 1 && isDeepStrictEqual(result.items, expected),
    'all 5,225 records, names, versions, qualifications, code points and CLDR order',
  );
  const groups = listEmojiGroups();
  t.equal(groups.length, 10, '10 groups');
  t.equal(groups.flatMap((g) => g.subgroups).length, 100, '100 subgroups');
  for (const { group, subgroups } of groups) {
    const rows = expected.filter((row) => row.group === group);
    t.ok(
      isDeepStrictEqual(searchEmojis({ group }).items, rows) &&
        isDeepStrictEqual(subgroups, [...new Set(rows.map((row) => row.subgroup))]) &&
        subgroups.every((subgroup) => {
          const subset = rows.filter((row) => row.subgroup === subgroup);
          return (
            isDeepStrictEqual(searchEmojis({ subgroup }).items, subset) &&
            isDeepStrictEqual(searchEmojis({ group, subgroup }).items, subset)
          );
        }),
      group + ' — ' + subgroups.length + ' subgroups, ' + rows.length + ' entries',
    );
  }
  section('Catalog search and pagination');
  for (const query of ['😀', 'U+1F600', '1f600'])
    t.ok(isDeepStrictEqual(searchEmojis({ query }).items, [expected[0]]), query);
  t.equal(searchEmojis({ query: '2764 FE0F' }).items[0]?.emoji, '❤️', 'multi-code-point lookup');
  t.equal(searchEmojis({ codePoints: 0x1f600 }).items[0]?.emoji, '😀', 'numeric scalar');
  t.equal(searchEmojis({ query: '0x2764 0xFE0F' }).items[0]?.emoji, '❤️', '0x sequence');
  t.equal(searchEmojis({ codePoints: 0x1f600, query: 'grinning' }).total, 1, 'code point and name');
  for (const options of [
    { codePoints: [] },
    { codePoints: [0xd83d, 0xde00] },
    { codePoints: 0x110000 },
    { query: '😀', group: 'Flags' },
    { query: '😀', subgroup: 'country-flag' },
    { query: '😀', codePoints: 0x1f601 },
    { query: '❤', selection: 'strict' },
  ])
    t.equal(searchEmojis(options).total, 0, 'no match for ' + JSON.stringify(options));
  const filters = {
    group: ['smileys & emotion', 'Flags'],
    subgroup: ['face-smiling', 'face-affection'],
    query: 'FACE',
    selection: 'strict',
  };
  const matches = expected.filter(
    (row) =>
      filters.subgroup.includes(row.subgroup) &&
      row.name.includes('face') &&
      row.status === 'fully-qualified',
  );
  const first = searchEmojis({ ...filters, pageSize: 3 });
  t.equal(first.total, matches.length, 'combined filters before pagination');
  t.equal(first.totalPages, Math.ceil(matches.length / 3), 'page count');
  const pages = Array.from(
    { length: first.totalPages },
    (_, i) => searchEmojis({ ...filters, page: i + 1, pageSize: 3 }).items,
  );
  t.ok(isDeepStrictEqual(pages.flat(), matches), 'pages preserve order without gaps or duplicates');
  t.equal(
    searchEmojis({ group: 'Flags', subgroup: 'face-smiling' }).totalPages,
    0,
    'incompatible categories',
  );
  t.equal(searchEmojis({ page: 999, pageSize: 20 }).items.length, 0, 'out-of-range page');
  t.equal(searchEmojis({ selection: 'component' }).total, 9, 'standalone components');
  t.equal(searchEmojis({ selection: 'text' }).total, 5216, 'text preset');
  for (const options of [
    { page: 0 },
    { page: 2 },
    { pageSize: 0 },
    { pageSize: 1.5 },
    { selection: 'invalid' },
  ])
    t.throws(() => searchEmojis(options), 'reject ' + JSON.stringify(options));
}

// Look up literal substrings, longest first. In strict mode a rejected sequence
// can still contain several valid matches, each with its own UTF-16 offsets.
function referenceMatches(text, dictionary, maxLength) {
  const result = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maxLength);
    while (end > start && !dictionary.has(text.slice(start, end))) end--;
    if (end === start) {
      start++;
      continue;
    }
    const emoji = text.slice(start, end);
    result.push({ emoji, start, end, codePoints: dictionary.get(emoji).codePoints });
    start = end;
  }
  return result;
}

function checkCorpus(t, entries, strict) {
  const mode = strict ? 'fully qualified' : 'all forms';
  const dictionary = new Map(
    [...entries].filter(([, entry]) => !strict || entry.status === 'fully-qualified'),
  );
  const maxLength = Math.max(...Array.from(dictionary.keys(), (emoji) => emoji.length));
  const raw = strict ? FULLY_QUALIFIED_EMOJI_REGEX : EMOJI_REGEX;
  const search = findEmojiRegex(strict);
  const single = emojiRegex(strict);
  t.deepEqual([raw.flags, search.flags, single.flags], ['gu', 'gu', 'u'], mode + ' flags');

  t.ok(
    raw.source === search.source && single.source === '^' + search.source + '$',
    mode + ' search and validation share the same pattern',
  );

  // Aggregate successes to keep CI logs readable. Keep concrete counterexamples.
  const examples = [];
  let failures = 0;
  function check(condition, api, input) {
    if (condition) return;
    failures++;
    if (examples.length < 5) {
      examples.push({ api, input, hex: Array.from(input, (c) => c.codePointAt(0).toString(16)) });
    }
  }

  for (const emoji of entries.keys()) {
    const valid = dictionary.has(emoji);
    check(single.test(emoji) === valid, 'emojiRegex', emoji);
    check(isValidEmoji(emoji, strict) === valid, 'isValidEmoji', emoji);
    if (valid) {
      check(
        isDeepStrictEqual(parseEmojis(emoji, strict), [
          {
            emoji,
            start: 0,
            end: emoji.length,
            codePoints: entries.get(emoji).codePoints,
          },
        ]),
        'isolated sequence',
        emoji,
      );
    }
    const text = '𝄞:' + emoji + emoji + '!';
    const expected = referenceMatches(text, dictionary, maxLength);
    const values = expected.map((match) => match.emoji);
    for (const regex of [raw, search]) {
      const hits = Array.from(text.matchAll(regex), (match) => [match[0], match.index]);
      check(
        isDeepStrictEqual(
          hits,
          expected.map((m) => [m.emoji, m.start]),
        ),
        regex === raw ? 'raw regex' : 'findEmojiRegex',
        emoji,
      );
    }
    check(isDeepStrictEqual(extractEmojis(text, strict), values), 'extractEmojis', emoji);
    check(isDeepStrictEqual(parseEmojis(text, strict), expected), 'parseEmojis', emoji);
    check(!single.test(text) && !isValidEmoji(emoji + emoji, strict), 'anchoring', emoji);
  }

  const stream = [...entries.keys()].join('');
  const expectedStream = referenceMatches(stream, dictionary, maxLength);
  t.ok(
    isDeepStrictEqual(parseEmojis(stream, strict), expectedStream) &&
      isDeepStrictEqual(
        extractEmojis(stream, strict),
        expectedStream.map((match) => match.emoji),
      ),
    mode + ' entire corpus without separators',
  );

  // Include every scalar and lone surrogates. Spot unexpected additions even
  // when all official positive cases still pass.
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    const char = String.fromCodePoint(cp);
    check(single.test(char) === dictionary.has(char), 'single code point', char);
  }

  // Some edits produce a different valid emoji. Consult the reference set
  // instead of assuming every mutation is invalid.
  const mutations = new Set();
  for (const emoji of entries.keys()) {
    const chars = [...emoji];
    for (let i = 0; i < chars.length; i++) {
      const before = chars.slice(0, i).join('');
      const after = chars.slice(i + 1).join('');
      mutations.add(before + after);
      mutations.add(before + chars[i].repeat(2) + after);
      for (const replacement of ['\u200d', '\ufe0f', '\ufe0e', '🏽', 'A']) {
        mutations.add(before + replacement + after);
      }
    }
  }
  for (const value of mutations) {
    check(single.test(value) === dictionary.has(value), 'mutated sequence', value);
  }
  t.ok(
    failures === 0,
    mode + ': 5,225 entries, all Unicode code points and ' + mutations.size + ' mutations',
    { failures, examples },
  );
}

export default async function testEmoji() {
  const t = new TestRunner('Emoji');
  section('Official Unicode Emoji 17.0 fixture');
  const entries = readCorpus(t);
  checkLists(t, entries);
  checkCatalog(t, entries);
  section('Search, validation, repetitions and UTF-16 offsets');
  const england = '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}';
  const emojis = ['👩🏽‍💻', '🇧🇷', '1️⃣', england, '🫪', '❤️', '❤️'];
  t.deepEqual(extractEmojis(emojis.join(''), true), emojis, 'adjacent sequences and repeats');
  t.deepEqual(extractEmojis('abc 012 # * \u200d\ufe0f'), [], 'plain text and separators');
  t.deepEqual(extractEmojis('❤1⃣🏽'), ['❤', '1⃣', '🏽'], 'variants and components');
  t.deepEqual('❤❤️'.match(FULLY_QUALIFIED_EMOJI_REGEX), ['❤️'], 'qualified only');
  t.ok(isValidEmoji('👩‍⚕') && !isValidEmoji('👩‍⚕', true), 'minimal qualification');
  for (const input of ['', '😀😀', '😀\n', '🇧', 'A😀', '👩‍']) {
    t.equal(isValidEmoji(input), false, 'reject ' + JSON.stringify(input));
  }
  t.ok(emojiRegex().test(england), 'tag sequence');
  EMOJI_REGEX.exec('😀');
  t.deepEqual(extractEmojis('😀'), ['😀'], 'independent search state');
  EMOJI_REGEX.lastIndex = 0;
  t.equal(findEmojiRegex().lastIndex, 0, 'fresh expression');
  t.deepEqual(
    parseEmojis('𝄞👩🏽‍💻!'),
    [{ emoji: '👩🏽‍💻', start: 2, end: 9, codePoints: [0x1f469, 0x1f3fd, 0x200d, 0x1f4bb] }],
    'UTF-16 offsets and scalar values',
  );
  section('Full corpus, Unicode code points and mutations');
  for (const strict of [false, true]) checkCorpus(t, entries, strict);
  section('All 16 list combinations');
  for (let mask = 0; mask < 16; mask++) {
    const lists = statuses.filter((_, index) => mask & (1 << index));
    const label = lists.join(' + ') || 'empty selection';
    const validator = emojiRegex(lists);
    const dictionary = new Map([...entries].filter(([, entry]) => lists.includes(entry.status)));
    const text = [...entries.keys()].join(' ');
    const expected = referenceMatches(
      text,
      dictionary,
      Math.max(0, ...[...dictionary.keys()].map((e) => e.length)),
    );
    t.ok(
      [...entries.keys()].every((e) => validator.test(e) === dictionary.has(e)),
      label + ' — validation',
    );
    t.ok(
      isDeepStrictEqual(parseEmojis(text, lists.reverse()), expected),
      label + ' — longest matches',
    );
  }
  section('Presets and standalone components');
  t.deepEqual(extractEmojis('👩‍⚕ ❤ 🏽 👍🏽', 'text'), ['👩‍⚕', '❤', '👍🏽'], 'text preset');
  t.ok(isValidEmoji('🏽', 'component') && !isValidEmoji('🏽', 'text'), 'standalone component');
  t.equal(findEmojiRegex('strict').source, findEmojiRegex(true).source, 'strict preset');
  t.equal(findEmojiRegex('all').source, findEmojiRegex(false).source, 'all preset');
  checkPluginSearch(t);
  return t.summary();
}
