import { all, qualified } from './_/emoji.mjs';

/**
 * Global Unicode Emoji 17.0 search, including variants and components.
 * @since — v1.30.11
 */
export const EMOJI_REGEX = new RegExp(all, 'gu');

/**
 * Global Unicode Emoji 17.0 search restricted to fully qualified sequences.
 * @since — v1.30.11
 */
export const FULLY_QUALIFIED_EMOJI_REGEX = new RegExp(qualified, 'gu');

/**
 * Create an independent global search expression.
 * @param {boolean} [strict] Only match fully qualified emoji.
 * @returns {RegExp} A fresh Unicode expression.
 * @since — v1.30.11
 */
export function findEmojiRegex(strict = false) {
  return new RegExp(strict ? qualified : all, 'gu');
}

/**
 * Create a validator for exactly one emoji.
 * @param {boolean} [strict] Only match fully qualified emoji.
 * @returns {RegExp} A non-global Unicode expression.
 * @since — v1.30.11
 */
export function emojiRegex(strict = false) {
  return new RegExp('^' + (strict ? qualified : all) + '$', 'u');
}

/**
 * Test whether the entire string is one emoji.
 * @param {string} text Input string.
 * @param {boolean} [strict] Only match fully qualified emoji.
 * @returns {boolean} Whether the input is a single emoji.
 * @since — v1.30.11
 */
export function isValidEmoji(text, strict = false) {
  return emojiRegex(strict).test(text);
}

/**
 * Extract emoji in source order, preserving repetitions.
 * @param {string} text Input string.
 * @param {boolean} [strict] Only match fully qualified emoji.
 * @returns {string[]} Matched sequences.
 * @since — v1.30.11
 */
export function extractEmojis(text, strict = false) {
  return text.match(findEmojiRegex(strict)) ?? [];
}

/**
 * Parse emoji with UTF-16 offsets and numeric Unicode code points.
 * @param {string} text Input string.
 * @param {boolean} [strict] Only match fully qualified emoji.
 * @returns {{emoji:string, start:number, end:number, codePoints:number[]}[]} Matches with exclusive ends.
 * @since — v1.30.11
 */
export function parseEmojis(text, strict = false) {
  return Array.from(text.matchAll(findEmojiRegex(strict)), (match) => ({
    emoji: match[0],
    start: match.index,
    end: match.index + match[0].length,
    codePoints: Array.from(match[0], (char) => char.codePointAt(0) ?? 0),
  }));
}
