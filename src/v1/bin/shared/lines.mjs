#!/usr/bin/env node
/**
 * @fileoverview Line/offset helpers shared by the binaries in `src/v1/bin`.
 *
 * Every command that reports a position needs to translate between an absolute
offset and a 1-based line number. The two representations are cheap to build
 * once and expensive to recompute, so the helpers live here instead of being
 * copied into each binary.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/**
 * Offsets where every line of `source` starts.
 *
 * @param {string} source - Source text to inspect.
 * @returns {number[]} - Offsets at which each source line begins.
 * @since — v1.30.6
 */
export function computeLineStarts(source) {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

/**
 * 0-based line index of an absolute offset.
 *
 * @param {number[]} starts Result of {@link computeLineStarts}.
 * @param {number} offset - Starting offset in the input.
 * @returns {number} - Line number containing the offset.
 * @since — v1.30.6
 */
export function lineOfOffset(starts, offset) {
  let low = 0;
  let high = starts.length - 1;

  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }

  return low;
}

/**
 * Builds a `lineOf(offset)` function for a source string.
 *
 * @param {string} source - Source text to inspect.
 * @returns {(offset: number) => number} - A `lineOf(offset)` function for a source string.
 * @since — v1.30.6
 */
export function createLineLocator(source) {
  const starts = computeLineStarts(source);
  return (offset) => lineOfOffset(starts, offset);
}
