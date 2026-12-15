import {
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
    entries.set(emoji, {
      codePoints,
      status,
      group,
      subgroup,
      version: release.slice(1),
      name: words.join(' '),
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
  const categories = new Set();
  for (const row of expected) {
    const key = row.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(row);
    categories.add(row.group.toLowerCase());
    categories.add(row.subgroup.toLowerCase());
  }
  t.equal(byName.size, 3953, 'distinct Unicode 17.0 names');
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
  const normalized = expected.map(({ name, group, subgroup }) => [
    name.toLowerCase(),
    group.toLowerCase(),
    subgroup.toLowerCase(),
  ]);
  for (const [label, terms] of [
    ['emoji names', byName],
    ['group and subgroup names', categories],
  ]) {
    const errors = [];
    const found = new Set();
    for (const query of terms.keys()) {
      const matches = expected.filter((_, i) => {
        const [name, group, subgroup] = normalized[i];
        return name.includes(query) || group === query || subgroup === query;
      });
      const { items, total } = searchEmojis({ query });
      if (total !== matches.length || !isDeepStrictEqual(items, matches))
        errors.push({ query, expected: matches.length, total });
      for (const row of items) found.add(row.emoji);
    }
    t.ok(
      !errors.length && found.size === expected.length,
      `query by ${label} — ${terms.size - errors.length}/${terms.size} terms, ${found.size}/${expected.length} sequences`,
      errors.slice(0, 3),
    );
  }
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

function checkCatalog(t, entries) {
  const expected = Array.from(entries, ([emoji, record]) => ({ emoji, ...record }));
  checkPayload(t, expected);
  checkSearchVisibility(t, expected);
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
  return t.summary();
}
