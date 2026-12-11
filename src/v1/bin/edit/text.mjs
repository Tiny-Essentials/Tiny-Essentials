#!/usr/bin/env node
/**
 * @fileoverview Pure text helpers used by `tiny-edit`.
 *
 * Nothing here touches the file system: every function takes a string (or a
 * list of lines) and returns a new value. That keeps the editing operations in
 * `ops.mjs` trivially testable and makes the diff renderer reusable.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/**
 * Detects the end of line of a source, defaulting to `\n`.
 *
 * @param {string} source
 * @returns {'\r\n'|'\n'}
 * @since — v1.30.9
 */
export function detectEol(source) {
  return source.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * Splits a source into lines, accepting `\n` and `\r\n`.
 *
 * A trailing newline does not create an extra empty line, which is what every
 * caller expects: `'a\nb\n'` is two lines, not three.
 *
 * @param {string} source
 * @returns {string[]}
 * @since — v1.30.9
 */
export function splitLines(source) {
  if (source === '') return [];

  const lines = source.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();

  return lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

/**
 * Joins the lines back, keeping a trailing newline when the original had one.
 *
 * @param {string[]} lines
 * @param {string} eol
 * @param {boolean} [trailing=true]
 * @returns {string}
 * @since — v1.30.9
 */
export function joinLines(lines, eol = '\n', trailing = true) {
  if (lines.length === 0) return '';
  return lines.join(eol) + (trailing ? eol : '');
}

/**
 * `true` when the source ends with a newline.
 *
 * @param {string} source
 * @returns {boolean}
 * @since — v1.30.9
 */
export function hasTrailingNewline(source) {
  return /\r?\n$/.test(source);
}

/**
 * Parses a 1-based line range (`10`, `10:20`, `10-20`, `:20`, `10:`) into a
 * `{ start, end }` pair. `null` means "open" and is only valid on `end`.
 *
 * @param {string} value
 * @returns {{ start: number, end: number | null }}
 * @since — v1.30.9
 */
export function parseRange(value) {
  const match = String(value)
    .trim()
    .match(/^(\d*)\s*(?::|\.\.|-|\+)?\s*(\d*)$/);

  if (!match) {
    throw new Error(`Invalid line range: ${value}`);
  }

  const [, rawStart, rawEnd] = match;
  const start = rawStart ? Number(rawStart) : 1;
  const end = rawEnd === '' ? (rawStart ? start : null) : Number(rawEnd);

  if (!Number.isInteger(start) || start < 1) {
    throw new Error(`Invalid line range: ${value}`);
  }
  if (end !== null && (!Number.isInteger(end) || end < start)) {
    throw new Error(`Invalid line range: ${value}`);
  }

  return { start, end };
}

/**
 * Normalizes a list of 1-based line numbers into sorted, unique indexes.
 *
 * @param {number[]} lines
 * @param {number} total
 * @returns {number[]}
 * @since — v1.30.9
 */
export function normalizeLineList(lines, total) {
  const unique = [...new Set(lines)].filter((line) => line >= 1 && line <= total);
  return unique.sort((a, b) => a - b);
}

/**
 * Expands a `start:end` range into the 1-based line numbers it covers.
 *
 * @param {{ start: number, end: number | null }} range
 * @param {number} total
 * @returns {number[]}
 * @since — v1.30.9
 */
export function expandRange(range, total) {
  const end = range.end === null ? total : Math.min(range.end, total);
  const lines = [];

  for (let line = range.start; line <= end; line += 1) lines.push(line);

  return lines;
}

/**
 * Escapes a string so it can be used inside a `RegExp`.
 *
 * @param {string} value
 * @returns {string}
 * @since — v1.30.9
 */
export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds the matcher used by every command that accepts `--pattern`.
 *
 * A pattern wrapped in `/` is a regular expression (flags are accepted after the
 * last `/`), anything else is a literal string. `literal` disables the regular
 * expression syntax even for `/.../`.
 *
 * @param {string} pattern
 * @param {{ literal?: boolean, flags?: string, global?: boolean }} [options]
 * @returns {RegExp}
 * @since — v1.30.9
 */
export function toRegExp(pattern, options = {}) {
  const { literal = false, global = true } = options;
  const flags = new Set((options.flags ?? '').replace(/[gy]/g, '').split(''));
  if (global) flags.add('g');

  const source = literal ? escapeRegExp(pattern) : pattern;
  return new RegExp(source, [...flags].join(''));
}

/**
 * Parses a `--pattern` that may be written as `/source/flags`.
 *
 * @param {string} value
 * @returns {{ source: string, flags: string, isRegExp: boolean }}
 * @since — v1.30.9
 */
export function parsePattern(value) {
  const match = /^\/(.*)\/([a-z]*)$/s.exec(value);
  if (!match) return { source: value, flags: '', isRegExp: false };

  return { source: match[1], flags: match[2], isRegExp: true };
}

/**
 * Converts a small glob subset (`*`, `**`, `?`) into a `RegExp`.
 *
 * @param {string} glob
 * @returns {RegExp}
 * @since — v1.30.9
 */
export function globToRegExp(glob) {
  const normalized = glob.replace(/\\/g, '/').replace(/^\.\//, '');
  let source = '';

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (char === '*') {
      if (normalized[index + 1] === '*') {
        index += 1;
        if (normalized[index + 1] === '/') {
          index += 1;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
      } else {
        source += '[^/]*';
      }
      continue;
    }

    if (char === '?') {
      source += '[^/]';
      continue;
    }

    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }

  return new RegExp(`^${source}$`);
}

/**
 * `true` when `path` matches at least one of the globs.
 *
 * @param {string} path
 * @param {RegExp[]} globs
 * @returns {boolean}
 * @since — v1.30.9
 */
export function matchesAny(path, globs) {
  return globs.length === 0 || globs.some((glob) => glob.test(path));
}

/**
 * Applies the replacement of a `String#replace` callback, expanding `$1`-style
 * references the same way the native method does.
 *
 * @param {string} replacement
 * @param {string} match
 * @param {string[]} groups
 * @returns {string}
 * @since — v1.30.9
 */
export function expandReplacement(replacement, match, groups) {
  return replacement.replace(/\$(\$|&|\d+)/g, (token, group) => {
    if (group === '$') return '$';
    if (group === '&') return match;

    const index = Number(group);
    return index < groups.length ? (groups[index] ?? '') : token;
  });
}

/**
 * Counts the lines of a source.
 *
 * @param {string} source
 * @returns {number}
 * @since — v1.30.9
 */
export function countLines(source) {
  if (source === '') return 0;
  return source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
}

/**
 * Builds a unified diff between two sources.
 *
 * @param {string} before
 * @param {string} after
 * @param {{ from?: string, to?: string, context?: number }} [options]
 * @returns {string} The diff, or an empty string when both sides are equal.
 * @since — v1.30.9
 */
export function unifiedDiff(before, after, options = {}) {
  const { from = 'a', to = 'b', context = 3 } = options;
  if (before === after) return '';

  const oldLines = splitLines(before);
  const newLines = splitLines(after);
  const ops = diffLines(oldLines, newLines);
  const hunks = buildHunks(ops, context);

  const output = [`--- ${from}`, `+++ ${to}`];

  for (const hunk of hunks) {
    output.push(`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`);
    for (const line of hunk.lines) {
      const prefix = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';
      output.push(`${prefix}${line.text}`);
    }
  }

  return output.join('\n');
}

/**
 * Line based LCS diff, trimmed so the table stays small on big files.
 *
 * @param {string[]} oldLines
 * @param {string[]} newLines
 * @returns {{ type: 'equal'|'add'|'del', text: string }[]}
 * @since — v1.30.9
 */
export function diffLines(oldLines, newLines) {
  let start = 0;
  while (
    start < oldLines.length &&
    start < newLines.length &&
    oldLines[start] === newLines[start]
  ) {
    start += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;

  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  /** @type {{ type: 'equal'|'add'|'del', text: string }[]} */
  const ops = [];

  for (let index = 0; index < start; index += 1) {
    ops.push({ type: 'equal', text: oldLines[index] });
  }

  const middleOld = oldLines.slice(start, oldEnd);
  const middleNew = newLines.slice(start, newEnd);

  if (middleOld.length * middleNew.length > 4_000_000) {
    for (const text of middleOld) ops.push({ type: 'del', text });
    for (const text of middleNew) ops.push({ type: 'add', text });
  } else {
    ops.push(...lcsDiff(middleOld, middleNew));
  }

  for (let index = oldEnd; index < oldLines.length; index += 1) {
    ops.push({ type: 'equal', text: oldLines[index] });
  }

  return ops;
}

/**
 * Classic LCS diff. Only called with the part that actually changed.
 *
 * @param {string[]} oldLines
 * @param {string[]} newLines
 * @returns {{ type: 'equal'|'add'|'del', text: string }[]}
 * @since — v1.30.9
 */
function lcsDiff(oldLines, newLines) {
  const rows = oldLines.length;
  const columns = newLines.length;

  if (rows === 0) return newLines.map((text) => ({ type: 'add', text }));
  if (columns === 0) return oldLines.map((text) => ({ type: 'del', text }));

  const width = columns + 1;
  const table = new Uint32Array((rows + 1) * width);

  for (let row = rows - 1; row >= 0; row -= 1) {
    for (let column = columns - 1; column >= 0; column -= 1) {
      table[row * width + column] =
        oldLines[row] === newLines[column]
          ? table[(row + 1) * width + (column + 1)] + 1
          : Math.max(table[(row + 1) * width + column], table[row * width + (column + 1)]);
    }
  }

  /** @type {{ type: 'equal'|'add'|'del', text: string }[]} */
  const ops = [];
  let row = 0;
  let column = 0;

  while (row < rows && column < columns) {
    if (oldLines[row] === newLines[column]) {
      ops.push({ type: 'equal', text: oldLines[row] });
      row += 1;
      column += 1;
    } else if (table[(row + 1) * width + column] >= table[row * width + (column + 1)]) {
      ops.push({ type: 'del', text: oldLines[row] });
      row += 1;
    } else {
      ops.push({ type: 'add', text: newLines[column] });
      column += 1;
    }
  }

  while (row < rows) ops.push({ type: 'del', text: oldLines[row++] });
  while (column < columns) ops.push({ type: 'add', text: newLines[column++] });

  return ops;
}

/**
 * Groups the edit script into hunks, keeping `context` lines around each change.
 *
 * @param {{ type: 'equal'|'add'|'del', text: string }[]} ops
 * @param {number} context
 * @returns {{ oldStart: number, oldCount: number, newStart: number, newCount: number, lines: { type: 'equal'|'add'|'del', text: string }[] }[]}
 * @since — v1.30.9
 */
function buildHunks(ops, context) {
  let oldLine = 0;
  let newLine = 0;

  const annotated = ops.map((op) => ({
    type: op.type,
    text: op.text,
    oldLine: op.type === 'add' ? 0 : ++oldLine,
    newLine: op.type === 'del' ? 0 : ++newLine,
  }));

  const keep = new Array(annotated.length).fill(false);

  annotated.forEach((entry, index) => {
    if (entry.type === 'equal') return;
    const from = Math.max(0, index - context);
    const to = Math.min(annotated.length - 1, index + context);
    for (let cursor = from; cursor <= to; cursor += 1) keep[cursor] = true;
  });

  /** @type {{ oldStart: number, oldCount: number, newStart: number, newCount: number, lines: any[] }[]} */
  const hunks = [];
  /** @type {any[] | null} */
  let current = null;

  annotated.forEach((entry, index) => {
    if (!keep[index]) {
      current = null;
      return;
    }

    if (!current) {
      current = [];
      hunks.push({ oldStart: 0, oldCount: 0, newStart: 0, newCount: 0, lines: current });
    }

    current.push(entry);
  });

  for (const hunk of hunks) {
    const oldLines = hunk.lines.filter((line) => line.type !== 'add');
    const newLines = hunk.lines.filter((line) => line.type !== 'del');

    hunk.oldCount = oldLines.length;
    hunk.newCount = newLines.length;
    hunk.oldStart = oldLines.length > 0 ? oldLines[0].oldLine : 0;
    hunk.newStart = newLines.length > 0 ? newLines[0].newLine : 0;
  }

  return hunks;
}
