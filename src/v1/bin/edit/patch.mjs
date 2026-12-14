#!/usr/bin/env node
/**
 * Parse patch hunks and match them against the original lines.
 *
 * @fileoverview Applies a unified diff to a source string.
 *
 * The parser understands the format `git diff` and `diff -u` produce, which is
 * also what `tiny-edit diff` prints:
 *
 * ```
 * --- a/file.js
 * +++ b/file.js
 * \@\@ -1,3 +1,3 \@\@
 *  context
 * -old
 * +new
 * ```
 *
 * Hunk positions are hints, not gospel: when the context does not match at the
 * recorded line the hunk is searched for nearby, so a patch still applies after
 * an unrelated edit shifted the file. When it cannot be placed the whole patch
 * fails, so a partial write is never produced.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { detectEol, hasTrailingNewline, joinLines, splitLines } from './text.mjs';

/** How far from the recorded line a hunk may be found. */
const FUZZ = 200;

/**
 * One contiguous change in a unified diff.
 * @typedef {Object} Hunk - Source and target ranges with their prefixed lines.
 * @property {number} oldStart - First line in the original range.
 * @property {number} oldCount - Number of original lines covered.
 * @property {number} newStart - First line in the updated range.
 * @property {number} newCount - Number of updated lines covered.
 * @property {string[]} lines Raw lines, prefix included.
 * @property {boolean} [oldNoNewline] - Original file ends without a newline.
 * @property {boolean} [newNoNewline] - Updated file ends without a newline.
 */

/**
 * Parses a unified diff into hunks, ignoring the file headers.
 *
 * @param {string} diff - Diff used by `parsePatch`.
 * @returns {Hunk[]} - Parsed patch structure.
 * @since — v1.30.8
 */
export function parsePatch(diff) {
  /**
   * Collect parsed changes in patch order.
   * @type {Hunk[]} - Hunks from the current diff.
   */
  const hunks = [];
  /**
   * Track the hunk receiving new lines.
   * @type {Hunk | null} - Open hunk or null before its header.
   */
  let current = null;
  // How many old/new lines the open hunk still expects. The header declares
  // them, so the hunk is over as soon as both reach zero. Without this a
  // deletion of a line that starts with `--` (a SQL comment, a Markdown rule,
  // ...) was mistaken for a `---` file header and silently dropped.
  let oldLeft = 0;
  let newLeft = 0;
  /**
   * Remember which side a newline marker affects.
   * @type {' '|'+'|'-'|null} - Previous line prefix, or null before any lines.
   */
  let lastMarker = null;

  for (const rawLine of diff.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);

    if (header) {
      current = {
        oldStart: Number(header[1]),
        oldCount: header[2] === undefined ? 1 : Number(header[2]),
        newStart: Number(header[3]),
        newCount: header[4] === undefined ? 1 : Number(header[4]),
        lines: [],
        oldNoNewline: false,
        newNoNewline: false,
      };
      oldLeft = current.oldCount;
      newLeft = current.newCount;
      lastMarker = null;
      hunks.push(current);
      continue;
    }

    if (!current) continue;

    // `\ No newline at end of file` belongs to the immediately preceding line,
    // even when both line counters have already reached zero.
    if (line.startsWith('\\')) {
      if (lastMarker === '-') current.oldNoNewline = true;
      else if (lastMarker === '+') current.newNoNewline = true;
      else if (lastMarker === ' ') {
        current.oldNoNewline = true;
        current.newNoNewline = true;
      }
      continue;
    }

    // The declared amount of lines was consumed: the hunk is complete, so a
    // following `---`/`+++` is a file header again, not a change.
    if (oldLeft <= 0 && newLeft <= 0) {
      current = null;
      lastMarker = null;
      continue;
    }

    // A blank line inside an open hunk is a context line whose trailing space
    // was stripped by an editor.
    if (line === '') {
      current.lines.push(' ');
      oldLeft -= 1;
      newLeft -= 1;
      lastMarker = ' ';
      continue;
    }

    const marker = line[0];

    if (marker === ' ') {
      current.lines.push(line);
      oldLeft -= 1;
      newLeft -= 1;
      lastMarker = ' ';
    } else if (marker === '-') {
      current.lines.push(line);
      oldLeft -= 1;
      lastMarker = '-';
    } else if (marker === '+') {
      current.lines.push(line);
      newLeft -= 1;
      lastMarker = '+';
    }
  }

  return hunks;
}

/**
 * The body of a hunk, without the `\ No newline` marker.
 *
 * @param {Hunk} hunk - Hunk used by `body`.
 * @returns {{ type: ' '|'+'|'-', text: string }[]} - Hunk lines with their change markers.
 */
function body(hunk) {
  return hunk.lines
    .filter((line) => line !== '' && !line.startsWith('\\'))
    .map((line) => ({
      type:
        /**
         * Separate the prefix from the line body.
         * @type {' '|'+'|'-'} - Context, addition or removal marker.
         */ (line[0]),
      text: line.slice(1),
    }));
}

/**
 * `true` when the hunk matches `lines` at `offset`.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {{ type: string, text: string }[]} expected - Expected used by `matchesAt`.
 * @param {number} offset - Starting offset in the input.
 * @returns {boolean} - `true` when the hunk matches `lines` at `offset`.
 */
function matchesAt(lines, expected, offset) {
  let cursor = offset;

  for (const entry of expected) {
    if (entry.type === '+') continue;
    if (lines[cursor] !== entry.text) return false;
    cursor += 1;
  }

  return true;
}

/**
 * Applies a unified diff to `source`.
 *
 * @param {string} source - Source text to inspect.
 * @param {string} diff - Diff used by `applyPatch`.
 * @param {{ fuzz?: number }} [options] - Configuration for `applyPatch`.
 * @returns {{ source: string, applied: number }} - Patched content and patch status.
 * @since — v1.30.8
 */
export function applyPatch(source, diff, options = {}) {
  const fuzz = options.fuzz ?? FUZZ;
  const hunks = parsePatch(diff);

  if (hunks.length === 0) {
    throw new Error('The patch does not contain any hunk.');
  }

  const eol = detectEol(source);
  const lines = splitLines(source);
  let trailingNewline = source === '' ? true : hasTrailingNewline(source);
  const output = [];
  let cursor = 0;
  let applied = 0;

  for (const hunk of hunks) {
    const expected = body(hunk);
    // A hunk with no old lines is a pure insertion: `oldStart` is the line the
    // insertion goes *after* (0 at the top of the file), so it is already the
    // 0-based index. Every other hunk starts *at* `oldStart`.
    const wanted = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
    let target = -1;

    // The recorded position wins; then the neighbourhood, which is what makes a
    // patch survive an unrelated edit above it.
    for (let delta = 0; delta <= fuzz && target === -1; delta += 1) {
      for (const candidate of delta === 0 ? [wanted] : [wanted + delta, wanted - delta]) {
        if (candidate < cursor || candidate > lines.length) continue;
        if (matchesAt(lines, expected, candidate)) {
          target = candidate;
          break;
        }
      }
    }

    if (target === -1) {
      throw new Error(`Hunk @@ -${hunk.oldStart},${hunk.oldCount} @@ does not apply.`);
    }

    output.push(...lines.slice(cursor, target));
    cursor = target;

    for (const entry of expected) {
      if (entry.type === '-') {
        cursor += 1;
      } else if (entry.type === '+') {
        output.push(entry.text);
      } else {
        output.push(lines[cursor]);
        cursor += 1;
      }
    }

    if (cursor === lines.length && (hunk.oldNoNewline || hunk.newNoNewline)) {
      trailingNewline = !hunk.newNoNewline;
    }

    applied += 1;
  }

  output.push(...lines.slice(cursor));

  return { source: joinLines(output, eol, trailingNewline), applied };
}
