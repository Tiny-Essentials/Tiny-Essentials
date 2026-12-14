#!/usr/bin/env node
/**
 * Handle line ranges, newline conventions and diff output.
 *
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
 * @param {string} source - Source text to inspect.
 * @returns {'\r\n'|'\n'} - Line ending detected in the input.
 * @since — v1.30.8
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
 * @param {string} source - Source text to inspect.
 * @returns {string[]} - Individual lines of the input.
 * @since — v1.30.8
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
 * @param {string[]} lines - Lines of source text.
 * @param {string} eol - Line ending for `joinLines`.
 * @param {boolean} [trailing=true] - Whether to enable `trailing`.
 * @returns {string} - Lines joined into a single string.
 * @since — v1.30.8
 */
export function joinLines(lines, eol = '\n', trailing = true) {
  if (lines.length === 0) return '';
  return lines.join(eol) + (trailing ? eol : '');
}

/**
 * `true` when the source ends with a newline.
 *
 * @param {string} source - Source text to inspect.
 * @returns {boolean} - `true` when the source ends with a newline.
 * @since — v1.30.8
 */
export function hasTrailingNewline(source) {
  return /\r?\n$/.test(source);
}

/**
 * Parses a 1-based line range (`10`, `10:20`, `10-20`, `:20`, `10:`) into a
 * `{ start, end }` pair. `null` means "open" and is only valid on `end`.
 *
 * @param {string} value - Range expression to parse.
 * @returns {{ start: number, end: number | null }} - Parsed range bounds.
 * @since — v1.30.8
 */
export function parseRange(value) {
  const text = String(value).trim();
  const match = /^(\d*)\s*(?:(-{1,2}|\.\.|\+|:)\s*(\d*))?$/.exec(text);

  if (!match) {
    throw new Error(`Invalid line range: ${value}`);
  }

  const [, rawStart, separator, rawEnd] = match;

  // A bare number is a single line: `10` means `10:10`, not `10:`.
  if (separator === undefined) {
    const line = Number(rawStart);

    if (!Number.isInteger(line) || line < 1) {
      throw new Error(`Invalid line range: ${value}`);
    }

    return { start: line, end: line };
  }

  // `10:` is open ended, `:10` starts at the first line.
  const start = rawStart === '' ? 1 : Number(rawStart);
  const end = rawEnd === '' ? null : Number(rawEnd);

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
 * @param {number[]} lines - Lines of source text.
 * @param {number} total - Total used by `normalizeLineList`.
 * @returns {number[]} - Normalized list of source lines.
 * @since — v1.30.8
 */
export function normalizeLineList(lines, total) {
  const unique = [...new Set(lines)].filter((line) => line >= 1 && line <= total);
  return unique.sort((a, b) => a - b);
}

/**
 * Expands a `start:end` range into the 1-based line numbers it covers.
 *
 * @param {{ start: number, end: number | null }} range - Range used by `expandRange`.
 * @param {number} total - Total used by `expandRange`.
 * @returns {number[]} - Individual positions covered by the range.
 * @since — v1.30.8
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
 * @param {string} value - Literal text to escape.
 * @returns {string} - Text escaped for literal use in a regular expression.
 * @since — v1.30.8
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
 * @param {string} pattern - Pattern for `toRegExp`.
 * @param {{ literal?: boolean, flags?: string, global?: boolean }} [options] - Configuration for `toRegExp`.
 * @returns {RegExp} - Compiled regular expression.
 * @since — v1.30.8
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
 * @param {string} value - Pattern supplied by the caller.
 * @returns {{ source: string, flags: string, isRegExp: boolean }} - Pattern used for matching.
 * @since — v1.30.8
 */
export function parsePattern(value) {
  const match = /^\/(.*)\/([dgimsuvy]*)$/s.exec(value);
  if (!match) return { source: value, flags: '', isRegExp: false };

  return { source: match[1], flags: match[2], isRegExp: true };
}

/**
 * Converts a small glob subset (`*`, `**`, `?`) into a `RegExp`.
 *
 * @param {string} glob - Glob pattern to match.
 * @returns {RegExp} - Compiled regular expression.
 * @since — v1.30.8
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
 * @param {string} path - Path for `matchesAny`.
 * @param {RegExp[]} globs - Globs used by `matchesAny`.
 * @returns {boolean} - `true` when `path` matches at least one of the globs.
 * @since — v1.30.8
 */
export function matchesAny(path, globs) {
  return globs.length === 0 || globs.some((glob) => glob.test(path));
}

/**
 * Applies the replacement of a `String#replace` callback, expanding `$1`-style
 * references the same way the native method does.
 *
 * @param {string} replacement - Replacement used by `expandReplacement`.
 * @param {string} match - Match used by `expandReplacement`.
 * @param {string[]} groups - Groups used by `expandReplacement`.
 * @returns {string} - Replacement text with capture references resolved.
 * @since — v1.30.8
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
 * @param {string} source - Source text to inspect.
 * @returns {number} - Number of lines in the input.
 * @since — v1.30.8
 */
export function countLines(source) {
  if (source === '') return 0;
  return source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
}

/**
 * Builds a unified diff between two sources.
 *
 * @param {string} before - Before used by `unifiedDiff`.
 * @param {string} after - After used by `unifiedDiff`.
 * @param {{ from?: string, to?: string, context?: number }} [options] - Configuration for `unifiedDiff`.
 * @returns {string} The diff, or an empty string when both sides are equal.
 * @since — v1.30.8
 */
export function unifiedDiff(before, after, options = {}) {
  const { from = 'a', to = 'b', context = 3 } = options;
  if (before === after) return '';

  let oldLines = splitLines(before);
  let newLines = splitLines(after);
  let ops = diffLines(oldLines, newLines);
  let hunks = buildHunks(ops, context);

  // When line endings (`\r\n` vs `\n`) are the only difference, `splitLines`
  // strips `\r` and yields no hunks. Re-diff while preserving `\r` so the
  // output shows the real EOL mismatch instead of a fake trailing-newline hunk.
  if (hunks.length === 0 && (before.includes('\r') || after.includes('\r'))) {
    const splitRaw = (value) => {
      if (value === '') return [];
      const raw = value.split('\n');
      if (raw[raw.length - 1] === '') raw.pop();
      return raw;
    };
    oldLines = splitRaw(before);
    newLines = splitRaw(after);
    ops = diffLines(oldLines, newLines);
    hunks = buildHunks(ops, context);
  }

  const output = [`--- ${from}`, `+++ ${to}`];

  // The two sides differ only in the trailing newline, which `splitLines`
  // normalizes away. An empty hunk would hide the change, so the last line is
  // spelled out with the usual marker instead.
  if (hunks.length === 0) {
    const line = oldLines.length > 0 ? oldLines[oldLines.length - 1] : '';
    const start = Math.max(1, oldLines.length);

    output.push(`@@ -${start},1 +${start},1 @@`);
    output.push(`-${line}`);
    if (!before.endsWith('\n')) output.push('\\ No newline at end of file');
    output.push(`+${line}`);
    if (!after.endsWith('\n')) output.push('\\ No newline at end of file');

    return output.join('\n');
  }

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
 * @param {string[]} oldLines - Lines before the change.
 * @param {string[]} newLines - Lines after the change.
 * @returns {{ type: 'equal'|'add'|'del', text: string }[]} - Line edits between the two inputs.
 * @since — v1.30.8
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

  /**
   * Combine unchanged edges with the middle diff.
   * @type {{ type: 'equal'|'add'|'del', text: string }[]} - Line operations for the complete input.
   */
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
 * @param {string[]} oldLines - Lines before the change.
 * @param {string[]} newLines - Lines after the change.
 * @returns {{ type: 'equal'|'add'|'del', text: string }[]} - Sequence of edits computed from the longest common subsequence.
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

  /**
   * Trace the common subsequence through the table.
   * @type {{ type: 'equal'|'add'|'del', text: string }[]} - Ordered edits between the two line arrays.
   */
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
 * @param {{ type: 'equal'|'add'|'del', text: string }[]} ops - Operations for `buildHunks`.
 * @param {number} context - Context for `buildHunks`.
 * @returns {{ oldStart: number, oldCount: number, newStart: number, newCount: number, lines: { type: 'equal'|'add'|'del', text: string }[] }[]} - Changes grouped into diff hunks.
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

  /**
   * Group adjacent changes and their context.
   * @type {{ lines: any[], oldBefore: number, newBefore: number }[]} - Diff hunks with original and target offsets.
   */
  const hunks = [];
  /**
   * Accumulate lines until the next gap in context.
   * @type {{ lines: any[], oldBefore: number, newBefore: number } | null} - Open hunk or null between groups.
   */
  let current = null;
  // How many old/new lines were emitted before the current position. A hunk
  // with no old lines (a pure insertion) records the line *before* the
  // insertion point, which is exactly this counter.
  let oldBefore = 0;
  let newBefore = 0;

  annotated.forEach((entry, index) => {
    if (!keep[index]) {
      current = null;
    } else {
      if (!current) {
        current = { lines: [], oldBefore, newBefore };
        hunks.push(current);
      }

      current.lines.push(entry);
    }

    if (entry.type !== 'add') oldBefore += 1;
    if (entry.type !== 'del') newBefore += 1;
  });

  return hunks.map((hunk) => {
    const oldLines = hunk.lines.filter((line) => line.type !== 'add');
    const newLines = hunk.lines.filter((line) => line.type !== 'del');

    // A hunk with no old lines is a pure insertion: the header points at the
    // line before the insertion point (0 at the top of the file). The same
    // rule applies to `newStart` for a pure deletion. Emitting 0 for both
    // produced a header that `patch` and `git apply` reject, so the running
    // counters are used instead.
    return {
      oldStart: oldLines.length > 0 ? oldLines[0].oldLine : hunk.oldBefore,
      oldCount: oldLines.length,
      newStart: newLines.length > 0 ? newLines[0].newLine : hunk.newBefore,
      newCount: newLines.length,
      lines: hunk.lines,
    };
  });
}
