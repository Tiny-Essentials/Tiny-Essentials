#!/usr/bin/env node
/**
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

/** How far from the recorded line a hunk may be found. */
const FUZZ = 200;

/**
 * @typedef {Object} Hunk
 * @property {number} oldStart
 * @property {number} oldCount
 * @property {number} newStart
 * @property {number} newCount
 * @property {string[]} lines Raw lines, prefix included.
 */

/**
 * Parses a unified diff into hunks, ignoring the file headers.
 *
 * @param {string} diff
 * @returns {Hunk[]}
 * @since — v1.30.9
 */
export function parsePatch(diff) {
  /** @type {Hunk[]} */
  const hunks = [];
  /** @type {Hunk | null} */
  let current = null;

  for (const line of diff.split('\n')) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);

    if (header) {
      current = {
        oldStart: Number(header[1]),
        oldCount: header[2] === undefined ? 1 : Number(header[2]),
        newStart: Number(header[3]),
        newCount: header[4] === undefined ? 1 : Number(header[4]),
        lines: [],
      };
      hunks.push(current);
      continue;
    }

    if (!current) continue;
    if (line.startsWith('---') || line.startsWith('+++')) continue;
    if (line === '' && current.lines.length === 0) continue;
    if (!/^[ +\-\\]/.test(line) && line !== '') continue;

    current.lines.push(line);
  }

  return hunks;
}

/**
 * The body of a hunk, without the `\ No newline` marker.
 *
 * @param {Hunk} hunk
 * @returns {{ type: ' '|'+'|'-', text: string }[]}
 */
function body(hunk) {
  return hunk.lines
    .filter((line) => line !== '' && !line.startsWith('\\'))
    .map((line) => ({ type: /** @type {' '|'+'|'-'} */ (line[0]), text: line.slice(1) }));
}

/**
 * `true` when the hunk matches `lines` at `offset`.
 *
 * @param {string[]} lines
 * @param {{ type: string, text: string }[]} expected
 * @param {number} offset
 * @returns {boolean}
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
 * @param {string} source
 * @param {string} diff
 * @param {{ fuzz?: number }} [options]
 * @returns {{ source: string, applied: number }}
 * @since — v1.30.9
 */
export function applyPatch(source, diff, options = {}) {
  const fuzz = options.fuzz ?? FUZZ;
  const hunks = parsePatch(diff);

  if (hunks.length === 0) {
    throw new Error('The patch does not contain any hunk.');
  }

  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
  const output = [];
  let cursor = 0;
  let applied = 0;

  for (const hunk of hunks) {
    const expected = body(hunk);
    const wanted = hunk.oldStart - 1;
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

    applied += 1;
  }

  output.push(...lines.slice(cursor));

  return { source: output.join(eol), applied };
}
