import { all } from './_/emoji.mjs';

/**
 * @typedef {keyof typeof all} EmojiStatus
 * @typedef {boolean | 'all' | 'strict' | 'text' | EmojiStatus | readonly EmojiStatus[]} EmojiSelection
 */

/** @type {Map<number, string>} */
const cache = new Map();
const statuses = /** @type {EmojiStatus[]} */ (Object.keys(all));

/**
 * Merge selected lists longest first so shorter prefixes cannot split a sequence.
 * @param {EmojiSelection} selection Matching preset or Unicode statuses.
 * @returns {string} Unicode regular expression source.
 */
function source(selection) {
  const selected =
    selection === false || selection === 'all'
      ? statuses
      : selection === true || selection === 'strict'
        ? statuses.slice(0, 1)
        : selection === 'text'
          ? statuses.slice(0, 3)
          : [selection].flat();
  let mask = 0;
  for (const status of selected) {
    const index = statuses.indexOf(status);
    if (index < 0) throw new RangeError('Unknown emoji status: ' + status);
    mask |= 1 << index;
  }
  if (!mask) return '(?!)';
  const cached = cache.get(mask);
  if (cached) return cached;
  const branches = statuses.flatMap((status, i) =>
    mask & (1 << i) ? Object.entries(all[status]) : [],
  );
  branches.sort(([a], [b]) => Number(b) - Number(a));
  const pattern = '(?:' + branches.map(([, value]) => value).join('|') + ')';
  cache.set(mask, pattern);
  return pattern;
}

/**
 * Global Unicode Emoji 17.0 search, including variants and components.
 * @since — v1.30.12
 */
export const EMOJI_REGEX = new RegExp(source(false), 'gu');

/**
 * Global Unicode Emoji 17.0 search restricted to fully qualified sequences.
 * @since — v1.30.12
 */
export const FULLY_QUALIFIED_EMOJI_REGEX = new RegExp(source(true), 'gu');

/**
 * Create an independent global search expression.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {RegExp} A fresh Unicode expression.
 * @since — v1.30.12
 */
export function findEmojiRegex(selection = false) {
  return new RegExp(source(selection), 'gu');
}

/**
 * Create a validator for exactly one emoji.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {RegExp} A non-global Unicode expression.
 * @since — v1.30.12
 */
export function emojiRegex(selection = false) {
  return new RegExp('^' + source(selection) + '$', 'u');
}

/**
 * Test whether the entire string is one emoji.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {boolean} Whether the input is a single emoji.
 * @since — v1.30.12
 */
export function isValidEmoji(text, selection = false) {
  return emojiRegex(selection).test(text);
}

/**
 * Extract emoji in source order, preserving repetitions.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {string[]} Matched sequences.
 * @since — v1.30.12
 */
export function extractEmojis(text, selection = false) {
  return text.match(findEmojiRegex(selection)) ?? [];
}

/**
 * Parse emoji with UTF-16 offsets and numeric Unicode code points.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {{emoji:string, start:number, end:number, codePoints:number[]}[]} Matches with exclusive ends.
 * @since — v1.30.12
 */
export function parseEmojis(text, selection = false) {
  return Array.from(text.matchAll(findEmojiRegex(selection)), (match) => ({
    emoji: match[0],
    start: match.index,
    end: match.index + match[0].length,
    codePoints: Array.from(match[0], (char) => char.codePointAt(0) ?? 0),
  }));
}
