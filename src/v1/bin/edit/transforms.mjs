#!/usr/bin/env node
/**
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
 * @typedef {(source: string, argument?: string) => string} Transform
 */

/**
 * Removes the whitespace at the end of every line.
 *
 * @type {Transform}
 */
function trimTrailing(source) {
  return source.replace(/[ \t]+$/gm, '');
}

/**
 * Parses a positive integer indent size argument.
 *
 * @param {string | undefined} argument
 * @param {number} [fallback=2]
 * @returns {number}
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
 * @type {Transform}
 */
function trimLines(source) {
  const eol = detectEol(source);
  const lines = splitLines(source).map((line) => line.trim());
  return joinLines(lines, eol, hasTrailingNewline(source));
}

/**
 * Converts every tab to the given amount of spaces (default 2).
 *
 * @type {Transform}
 */
function tabsToSpaces(source, argument) {
  const size = parseIndentSize(argument);
  return source.replace(/\t/g, ' '.repeat(size));
}

/**
 * Converts the leading spaces to tabs.
 *
 * @type {Transform}
 */
function spacesToTabs(source, argument) {
  const size = parseIndentSize(argument);
  const pattern = new RegExp(`^(?: {${size}})+`, 'gm');
  return source.replace(pattern, (match) => '\t'.repeat(match.length / size));
}

/**
 * Rewrites the end of line of the whole file.
 *
 * @type {Transform}
 */
function normalizeEol(source, argument) {
  const eol = String(argument).toLowerCase() === 'crlf' ? '\r\n' : '\n';
  return source.replace(/\r\n|\r|\n/g, '\n').replace(/\n/g, eol);
}

/**
 * Sorts the lines, keeping the trailing newline of the original.
 *
 * @type {Transform}
 */
function sortLines(source) {
  const eol = detectEol(source);
  const lines = splitLines(source).sort((a, b) => a.localeCompare(b));
  return joinLines(lines, eol, hasTrailingNewline(source));
}

/**
 * Removes the duplicate lines, keeping the first occurrence.
 *
 * @type {Transform}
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
 * @type {Transform}
 */
function dedupe(source) {
  return uniqueLines(sortLines(source), '');
}

/**
 * Removes the empty lines at the end of the file.
 *
 * @type {Transform}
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
 * @type {Transform}
 */
function formatJson(source, argument) {
  /** @type {string | number} */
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
 * @type {Transform}
 */
function sortJson(source) {
  /**
   * @param {unknown} value
   * @returns {unknown}
   */
  const sort = (value) => {
    if (Array.isArray(value)) return value.map(sort);
    if (value === null || typeof value !== 'object') return value;

    return Object.fromEntries(
      Object.keys(value)
        .sort((a, b) => a.localeCompare(b))
        .map((key) => [key, sort(/** @type {any} */ (value)[key])]),
    );
  };

  return `${JSON.stringify(sort(JSON.parse(source)), null, 2)}\n`;
}

/**
 * Ensures the file ends with exactly one newline.
 *
 * @type {Transform}
 */
function ensureNewline(source) {
  if (source === '') return '';
  const eol = detectEol(source);
  return `${source.replace(/(?:\r?\n)+$/, '')}${eol}`;
}

/**
 * Removes the trailing newline of the file.
 *
 * @type {Transform}
 */
function stripNewline(source) {
  return source.replace(/(?:\r?\n)+$/, '');
}

/**
 * Every transform, indexed by the name accepted by `--op`.
 *
 * @type {Record<string, Transform>}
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
 * @param {string} source
 * @param {string} name
 * @returns {string}
 * @since — v1.30.9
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
