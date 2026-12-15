import {
  EMOJI_REGEX,
  FULLY_QUALIFIED_EMOJI_REGEX,
  emojiRegex,
  findEmojiRegex,
  isValidEmoji,
  extractEmojis,
  parseEmojis,
} from '../../dist/v1/regexp/Emoji.mjs';
import { all as patterns } from '../../dist/v1/regexp/_/emoji.mjs';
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

  for (const [index, line] of data.toString('utf8').split('\n').entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [fields, comment] = line.split(/\s+# /, 2);
    const [hex, status] = fields.split(';').map((field) => field.trim());
    const codePoints = hex.split(' ').map((code) => Number('0x' + code));
    const emoji = String.fromCodePoint(...codePoints);
    if (entries.has(emoji) || comment?.split(' ')[0] !== emoji) {
      throw new Error('Duplicate or mismatched emoji on line ' + (index + 1) + ': ' + hex);
    }
    entries.set(emoji, { codePoints, status });
    if (!statuses.includes(status))
      throw new Error('Unknown Unicode status on line ' + (index + 1));
  }
  t.equal(entries.size, 5225, 'unique official entries');
  return entries;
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
