/**
 * Browser checks for every documented behaviour of `src/v1/regexp/Emoji.mjs`.
 * Each entry is either a group heading or a single assertion result.
 */

/**
 * @typedef {{group:string}|{name:string, pass:boolean, message?:string}} SuiteEntry
 */

/**
 * @param {any} emoji The Emoji module namespace.
 * @returns {SuiteEntry[]} Flat list of results.
 */
export default function runSuite(emoji) {
  /** @type {SuiteEntry[]} */
  const results = [];

  /** @param {string} name */
  const group = (name) => results.push({ group: name });

  /**
   * @param {string} name
   * @param {boolean} pass
   * @param {string} [message]
   */
  const check = (name, pass, message = '') => {
    results.push({ name, pass: Boolean(pass), message });
  };

  /**
   * @param {string} name
   * @param {(() => any) | any} fn Value or thunk, so a throwing call is reported.
   * @param {any} expected
   */
  const equal = (name, fn, expected) => {
    try {
      const actual = typeof fn === 'function' ? fn() : fn;
      const ok = JSON.stringify(actual) === JSON.stringify(expected);
      check(
        name,
        ok,
        ok ? '' : 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual),
      );
    } catch (cause) {
      check(name, false, String(cause && cause.message ? cause.message : cause));
    }
  };

  /**
   * @param {string} name
   * @param {() => any} fn
   * @param {string} expected
   */
  const throws = (name, fn, expected) => {
    try {
      fn();
      check(name, false, 'expected ' + expected + ', nothing was thrown');
    } catch (cause) {
      const ok = cause && cause.constructor && cause.constructor.name === expected;
      check(
        name,
        ok,
        ok ? '' : 'expected ' + expected + ', got ' + (cause && cause.constructor.name),
      );
    }
  };

  /* ---------------------------------------------------------------------- */
  group('extractEmojis');
  equal('keeps source order and duplicates', () => emoji.extractEmojis('1 🇧🇷1️⃣🇧🇷'), [
    '🇧🇷',
    '1️⃣',
    '🇧🇷',
  ]);
  equal('returns an empty array without matches', () => emoji.extractEmojis('no emoji here'), []);
  equal('matches a ZWJ sequence as one entry', () => emoji.extractEmojis('a👩🏽‍💻b'), ['👩🏽‍💻']);
  equal('respects the text preset', () => emoji.extractEmojis('👍🏽 🏽', 'text'), ['👍🏽']);
  equal(
    'accepts an explicit status list',
    () => emoji.extractEmojis('👩‍⚕ ❤ 🏽', ['minimally-qualified', 'unqualified']),
    ['👩‍⚕', '❤'],
  );
  equal('an empty list matches nothing', () => emoji.extractEmojis('😀', []), []);
  throws('rejects an unknown status', () => emoji.extractEmojis('😀', 'nope'), 'RangeError');

  /* ---------------------------------------------------------------------- */
  group('isValidEmoji');
  equal('accepts a single emoji', () => emoji.isValidEmoji('😀'), true);
  equal('rejects text around the emoji', () => emoji.isValidEmoji('a😀'), false);
  equal('accepts the unqualified heart by default', () => emoji.isValidEmoji('❤'), true);
  equal('rejects the unqualified heart in strict mode', () => emoji.isValidEmoji('❤', true), false);
  equal(
    'accepts the emoji presentation in strict mode',
    () => emoji.isValidEmoji('❤️', true),
    true,
  );
  equal('accepts a component when asked', () => emoji.isValidEmoji('🏽', 'component'), true);
  equal('accepts a component in the default list', () => emoji.isValidEmoji('🏽'), true);
  equal('rejects a component in text mode', () => emoji.isValidEmoji('🏽', 'text'), false);

  /* ---------------------------------------------------------------------- */
  group('parseEmojis');
  equal('reports UTF-16 offsets and code points', () => emoji.parseEmojis('a👍🏽'), [
    { emoji: '👍🏽', start: 1, end: 5, codePoints: [128077, 127997] },
  ]);
  equal('returns an empty array without matches', () => emoji.parseEmojis('abc'), []);
  equal(
    'recovers the sequence with slice',
    () => {
      const [match] = emoji.parseEmojis('x🇧🇷y');
      return 'x🇧🇷y'.slice(match.start, match.end);
    },
    '🇧🇷',
  );

  /* ---------------------------------------------------------------------- */
  group('Regex builders');
  equal('findEmojiRegex is global', () => emoji.findEmojiRegex().flags, 'gu');
  equal('emojiRegex is anchored and not global', () => emoji.emojiRegex().flags, 'u');
  equal('findEmojiRegex matches every emoji', 'a😀b👍🏽'.match(emoji.findEmojiRegex()), ['😀', '👍🏽']);
  equal('emojiRegex anchors the whole string', () => emoji.emojiRegex().test('a😀'), false);
  equal('EMOJI_REGEX is global', emoji.EMOJI_REGEX.flags, 'gu');
  equal('FULLY_QUALIFIED_EMOJI_REGEX is global', emoji.FULLY_QUALIFIED_EMOJI_REGEX.flags, 'gu');
  equal(
    'strict is narrower than all',
    emoji.EMOJI_REGEX.source.length > emoji.FULLY_QUALIFIED_EMOJI_REGEX.source.length,
    true,
  );
  equal('an empty selection never matches', emoji.emojiRegex([]).test('😀'), false);

  /* ---------------------------------------------------------------------- */
  group('listEmojiGroups');
  const groups = emoji.listEmojiGroups();
  equal('returns 10 groups', groups.length, 10);
  equal(
    'returns 100 subgroups',
    groups.reduce((sum, entry) => sum + entry.subgroups.length, 0),
    100,
  );
  equal('starts with Smileys & Emotion', groups[0].group, 'Smileys & Emotion');
  equal('returns a fresh array', emoji.listEmojiGroups() !== groups, true);

  /* ---------------------------------------------------------------------- */
  group('searchEmojis — totals');
  equal('all entries', emoji.searchEmojis().total, 5225);
  equal('strict entries', emoji.searchEmojis({ selection: 'strict' }).total, 3944);
  equal('text entries', emoji.searchEmojis({ selection: 'text' }).total, 5216);
  equal('component entries', emoji.searchEmojis({ selection: 'component' }).total, 9);
  equal('heart query', emoji.searchEmojis({ query: 'heart' }).total, 243);
  equal('heart subgroup', emoji.searchEmojis({ subgroup: 'heart' }).total, 29);
  equal('no name is exactly heart', emoji.searchEmojis({ name: 'heart' }).total, 0);
  equal('red heart has two variants', emoji.searchEmojis({ name: 'red heart' }).total, 2);
  equal(
    'red heart strict has one variant',
    emoji.searchEmojis({ name: 'red heart', selection: 'strict' }).total,
    1,
  );
  equal(
    'group and subgroup intersect',
    emoji.searchEmojis({ selectedGroup: 'Flags', subgroup: 'heart' }).total,
    0,
  );

  /* ---------------------------------------------------------------------- */
  group('searchEmojis — records');
  equal('hex query resolves a record', emoji.searchEmojis({ query: 'U+1F600' }).items[0], {
    emoji: '😀',
    name: 'grinning face',
    aliases: [],
    version: '1.0',
    status: 'fully-qualified',
    group: 'Smileys & Emotion',
    subgroup: 'face-smiling',
    codePoints: [128512],
  });
  equal(
    'codePoints accepts a single number',
    emoji.searchEmojis({ codePoints: 0x1f600 }).items[0].emoji,
    '😀',
  );
  equal(
    'codePoints accepts a sequence',
    emoji.searchEmojis({ codePoints: [0x2764, 0xfe0f] }).items[0].emoji,
    '❤️',
  );
  equal('literal emoji query', emoji.searchEmojis({ query: '🇧🇷' }).items[0].name, 'flag: Brazil');
  equal(
    'aliases are derived from the label',
    emoji.searchEmojis({ query: '🇧🇷' }).items[0].aliases,
    ['flag', 'Brazil'],
  );
  equal('alias lookup works', emoji.searchEmojis({ name: 'Brazil' }).items[0].emoji, '🇧🇷');
  equal('invalid scalar returns nothing', emoji.searchEmojis({ codePoints: 0x110000 }).total, 0);
  equal('empty sequence returns nothing', emoji.searchEmojis({ codePoints: [] }).total, 0);

  /* ---------------------------------------------------------------------- */
  group('searchEmojis — typo tolerance');
  equal('name typos', emoji.searchEmojis({ name: 'red haert', maxTypos: 1 }).total, 2);
  equal('query typos', emoji.searchEmojis({ query: 'grining', maxTypos: 1 }).total > 0, true);
  equal(
    'explicit zero disables inheritance',
    emoji.searchEmojis({ maxTypos: 1, maxNameTypos: 0, name: 'red haert' }).total,
    0,
  );
  equal(
    'group typos',
    emoji.searchEmojis({ group: 'Smileys & Emotin', maxGroupTypos: 1 }).total > 0,
    true,
  );
  throws('negative limits throw', () => emoji.searchEmojis({ maxTypos: -1 }), 'RangeError');

  /* ---------------------------------------------------------------------- */
  group('searchEmojis — underscores');
  equal(
    'underscore query',
    emoji.searchEmojis({ query: 'grinning_face', allowUnderscores: true }).total > 0,
    true,
  );
  equal(
    'underscore disabled keeps the literal separator',
    emoji.searchEmojis({ query: 'grinning_face' }).total,
    0,
  );
  throws(
    'non boolean flag throws',
    () => emoji.searchEmojis({ allowUnderscores: 'yes' }),
    'TypeError',
  );

  /* ---------------------------------------------------------------------- */
  group('searchEmojis — pagination');
  const first = emoji.searchEmojis({ selection: 'strict', pageSize: 10 });
  equal('page size limits the items', first.items.length, 10);
  equal('total counts every match', first.total, 3944);
  equal('total pages', first.totalPages, 395);
  equal('page defaults to one', first.page, 1);
  equal('page size is echoed', first.pageSize, 10);
  equal('pageSize defaults to total', emoji.searchEmojis({ selection: 'component' }).pageSize, 9);
  equal(
    'page beyond the end is empty',
    emoji.searchEmojis({ selection: 'strict', pageSize: 10, page: 9999 }).items.length,
    0,
  );
  equal('empty result has no pages', emoji.searchEmojis({ query: 'zzzzzz' }).totalPages, 0);
  throws('page without pageSize throws', () => emoji.searchEmojis({ page: 2 }), 'RangeError');
  throws('zero pageSize throws', () => emoji.searchEmojis({ pageSize: 0 }), 'RangeError');
  equal(
    'menu filters are exact',
    emoji.searchEmojis({ selectedGroup: 'smileys & emotion' }).total,
    0,
  );
  equal(
    'menu and typed filters intersect',
    emoji.searchEmojis({ selectedGroup: 'Flags', selectedSubgroup: 'country-flag' }).total > 0,
    true,
  );

  /* ---------------------------------------------------------------------- */
  group('installEmojiPlugin');
  const uninstall = emoji.installEmojiPlugin({
    groups: { 'Smileys & Emotion': 'Rostos e Emoções' },
    names: { '😀': ['rosto sorridente', 'cara feliz'] },
    aliases: { '🇧🇷': ['Brasil'] },
  });
  equal(
    'renames a group',
    emoji.listEmojiGroups().some((entry) => entry.group === 'Rostos e Emoções'),
    true,
  );
  equal('renames a sequence', emoji.searchEmojis({ name: 'cara feliz' }).items[0].emoji, '😀');
  equal('appends aliases', emoji.searchEmojis({ name: 'Brasil' }).items[0].emoji, '🇧🇷');
  uninstall();
  equal('uninstall restores the catalog', emoji.listEmojiGroups()[0].group, 'Smileys & Emotion');
  throws(
    'unknown keys are rejected',
    () => emoji.installEmojiPlugin({ groups: { Nope: 'Nope' } }),
    'Error',
  );
  throws(
    'additions require permission',
    () =>
      emoji.installEmojiPlugin({
        additions: {
          '😀😀': { group: 'Smileys & Emotion', subgroup: 'face-smiling', name: 'double' },
        },
      }),
    'Error',
  );
  const remove = emoji.installEmojiPlugin(
    {
      additions: {
        '😀😀': { group: 'Smileys & Emotion', subgroup: 'face-smiling', name: 'double smile' },
      },
    },
    { allowNewEmojis: true },
  );
  equal(
    'additions are searchable',
    emoji.searchEmojis({ name: 'double smile' }).items[0].version,
    'custom',
  );
  remove();
  equal('additions are removed', emoji.searchEmojis({ name: 'double smile' }).total, 0);

  return results;
}
