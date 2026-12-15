import {
  EMOJI_REGEX,
  FULLY_QUALIFIED_EMOJI_REGEX,
  emojiRegex,
  findEmojiRegex,
  isValidEmoji,
  extractEmojis,
  parseEmojis,
} from '../../dist/v1/regexp/Emoji.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testEmoji() {
  const t = new TestRunner('Emoji');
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
  return t.summary();
}
