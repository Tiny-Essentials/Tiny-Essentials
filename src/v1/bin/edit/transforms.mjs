#!/usr/bin/env node
/**
 * Apply reusable formatting operations to source text.
 *
 * @fileoverview Named text transforms used by `tiny-edit transform`.
 *
 * A transform is a pure `(source, argument) => string` function. The name is the
 * value passed to `--op`, so the command line stays readable:
 *
 * ```bash
 * tiny-edit transform src/app.js --op trim-trailing --op eol=lf
 * ```
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { detectEol, hasTrailingNewline, joinLines, splitLines } from './text.mjs';

/**
 * Signature shared by named text transformations.
 * @typedef {(source: string, argument?: string) => string} Transform - Maps source text and an optional argument to the resulting text.
 */

/**
 * Removes the whitespace at the end of every line.
 *
 * @type {Transform} - Type of the `trimTrailing` function.
 */
function trimTrailing(source) {
  return source.replace(/[ \t]+$/gm, '');
}

/**
 * Parses a positive integer indent size argument.
 *
 * @param {string | undefined} argument - Argument used by `parseIndentSize`.
 * @param {number} [fallback=2] - Fallback used by `parseIndentSize`.
 * @returns {number} - Indentation width in spaces.
 */
function parseIndentSize(argument, fallback = 2) {
  if (argument === undefined || argument === '') return fallback;
  const size = Number(argument);
  if (!Number.isInteger(size) || size < 1) {
    throw new Error(`Invalid indent size: ${argument}`);
  }
  return size;
}

/**
 * Removes the whitespace at the start and the end of every line.
 *
 * @type {Transform} - Type of the `trimLines` function.
 */
function trimLines(source) {
  const eol = detectEol(source);
  const lines = splitLines(source).map((line) => line.trim());
  return joinLines(lines, eol, hasTrailingNewline(source));
}

/**
 * Converts every tab to the given amount of spaces (default 2).
 *
 * @type {Transform} - Type of the `tabsToSpaces` function.
 */
function tabsToSpaces(source, argument) {
  const size = parseIndentSize(argument);
  return source.replace(/\t/g, ' '.repeat(size));
}

/**
 * Converts the leading spaces to tabs.
 *
 * @type {Transform} - Type of the `spacesToTabs` function.
 */
function spacesToTabs(source, argument) {
  const size = parseIndentSize(argument);
  const pattern = new RegExp(`^(?: {${size}})+`, 'gm');
  return source.replace(pattern, (match) => '\t'.repeat(match.length / size));
}

/**
 * Rewrites the end of line of the whole file.
 *
 * @type {Transform} - Type of the `normalizeEol` function.
 */
function normalizeEol(source, argument) {
  const eol = String(argument).toLowerCase() === 'crlf' ? '\r\n' : '\n';
  return source.replace(/\r\n|\r|\n/g, '\n').replace(/\n/g, eol);
}

/**
 * Sorts the lines, keeping the trailing newline of the original.
 *
 * @type {Transform} - Type of the `sortLines` function.
 */
function sortLines(source) {
  const eol = detectEol(source);
  const lines = splitLines(source).sort((a, b) => a.localeCompare(b));
  return joinLines(lines, eol, hasTrailingNewline(source));
}

/**
 * Removes the duplicate lines, keeping the first occurrence.
 *
 * @type {Transform} - Type of the `uniqueLines` function.
 */
function uniqueLines(source) {
  const eol = detectEol(source);
  const seen = new Set();
  const kept = splitLines(source).filter((line) => {
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  });

  return joinLines(kept, eol, hasTrailingNewline(source));
}

/**
 * Sorts and removes the duplicate lines in one pass.
 *
 * @type {Transform} - Type of the `dedupe` function.
 */
function dedupe(source) {
  return uniqueLines(sortLines(source), '');
}

/**
 * Removes the empty lines at the end of the file.
 *
 * @type {Transform} - Type of the `trimBlankLines` function.
 */
function trimBlankLines(source) {
  if (source === '') return '';
  const eol = detectEol(source);
  const stripped = source.replace(/(?:\r?\n)+$/, '');
  if (stripped === '') return '';
  return hasTrailingNewline(source) ? `${stripped}${eol}` : stripped;
}

/**
 * Re-indents a JSON document with the given amount of spaces (default 2).
 *
 * @type {Transform} - Type of the `formatJson` function.
 */
function formatJson(source, argument) {
  /**
   * Choose the indentation for JSON output.
   * @type {string | number} - Space count or a tab character.
   */
  let size = 2;
  if (argument === 'tab') {
    size = '\t';
  } else if (argument !== undefined && argument !== '') {
    const parsed = Number(argument);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new Error(`Invalid indent size: ${argument}`);
    }
    size = parsed;
  }
  return `${JSON.stringify(JSON.parse(source), null, size)}\n`;
}

/**
 * Sorts the keys of a JSON document, recursively.
 *
 * @type {Transform} - Type of the `sortJson` function.
 */
function sortJson(source) {
  /**
   * Recursively sorts object keys for consistent JSON output.
   * @param {unknown} value - JSON value whose keys should be sorted.
   * @returns {unknown} - Value with object keys sorted recursively.
   */
  const sort = (value) => {
    if (Array.isArray(value)) return value.map(sort);
    if (value === null || typeof value !== 'object') return value;

    return Object.fromEntries(
      Object.keys(value)
        .sort((a, b) => a.localeCompare(b))
        .map((key) => [
          key,
          sort(
            /**
             * Look up the current JSON property.
             * @type {any} - Object indexed by the sorted key.
             */ (value)[key],
          ),
        ]),
    );
  };

  return `${JSON.stringify(sort(JSON.parse(source)), null, 2)}\n`;
}

/**
 * Ensures the file ends with exactly one newline.
 *
 * @type {Transform} - Type of the `ensureNewline` function.
 */
function ensureNewline(source) {
  if (source === '') return '';
  const eol = detectEol(source);
  return `${source.replace(/(?:\r?\n)+$/, '')}${eol}`;
}

/**
 * Removes the trailing newline of the file.
 *
 * @type {Transform} - Type of the `stripNewline` function.
 */
function stripNewline(source) {
  return source.replace(/(?:\r?\n)+$/, '');
}

/**
 * Every transform, indexed by the name accepted by `--op`.
 *
 * @type {Record<string, Transform>} - Map from operation names to transform functions.
 * @since — v1.30.8
 */
export const TRANSFORMS = Object.freeze({
  'trim-trailing': trimTrailing,
  'trim-lines': trimLines,
  'trim-blank-lines': trimBlankLines,
  'tabs-to-spaces': tabsToSpaces,
  'spaces-to-tabs': spacesToTabs,
  eol: normalizeEol,
  sort: sortLines,
  unique: uniqueLines,
  dedupe: dedupe,
  json: formatJson,
  indent: formatJson,
  'sort-json': sortJson,
  'ensure-newline': ensureNewline,
  'strip-newline': stripNewline,
});

/**
 * Applies a named transform, or throws a helpful error when it is unknown.
 *
 * The name may carry an argument after `=` (`eol=crlf`, `tabs-to-spaces=4`).
 *
 * @param {string} source - Source text to inspect.
 * @param {string} name - Name for `applyTransform`.
 * @returns {string} - Transformed content.
 * @since — v1.30.8
 */
export function applyTransform(source, name) {
  const [key, ...rest] = name.split('=');
  const transform = TRANSFORMS[key];

  if (!transform) {
    throw new Error(
      `Unknown transform: ${key}\n\n  Available: ${Object.keys(TRANSFORMS).join(', ')}`,
    );
  }

  return transform(source, rest.join('='));
}
