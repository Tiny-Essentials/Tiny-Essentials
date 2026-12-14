#!/usr/bin/env node
/**
 * @fileoverview Moves a description that was written below the first tag back
 * above it.
 *
 * The JSDoc grammar has no way to close a tag: once a `@tag` starts, every
 * following line belongs to it. A block written like this therefore has **no**
 * description as far as every tool is concerned — the sentence is folded into
 * `@template`:
 *
 * ```js
 * /**
 *  * @template {any} T
 *  * In-memory cache manager to prevent duplicate requests.
 *  * @since — v1.29.0
 *  *\/
 * ```
 *
 * The fix is mechanical and safe: a line that looks like prose (it starts with a
 * capital letter and ends with a period) and sits between two tags is moved to
 * the top of the block. Anything ambiguous is left alone, so the command is
 * safe to run on every commit.
 *
 * The rewrite works on the original lines and only ever **moves** them, so the
 * indentation and the line endings of the file are preserved byte for byte.
 *
 * @version 1.0.0
 */

/**
 * Tags whose description is free prose, so a sentence after them is almost
 * always a description that was written in the wrong place.
 *
 * A `@param`/`@returns` is deliberately **not** here: their text is a phrase
 * that completes "returns …", so moving it would change the meaning. `@example`
 * is excluded too, because a line of code can look exactly like a sentence.
 *
 * @type {Set<string>}
 */
const PROSE_TAGS = new Set(['template', 'class', 'extends', 'implements', 'augments', 'mixes']);

/**
 * A line that reads as a sentence: capitalised, at least three words and ending
 * with a period. Deliberately conservative — a false negative costs nothing, a
 * false positive rewrites documentation.
 *
 * @param {string} text - Text for `looksLikeProse`.
 * @returns {boolean} - Whether the line resembles a sentence.
 * @since — v1.30.7
 */
export function looksLikeProse(text) {
  const value = String(text ?? '').trim();
  if (value.length < 12) return false;
  if (!/^[A-Z`'"(]/.test(value)) return false;
  if (!/\.$/.test(value)) return false;
  return value.split(/\s+/).length >= 3;
}

/**
 * Splits a block line into the ` * ` decoration and the text that follows it.
 *
 * The trailing `\r` of a CRLF file is kept on the decoration, so joining the two
 * halves back gives the original line byte for byte.
 *
 * @param {string} line - Line being processed.
 * @returns {{ prefix: string, text: string }} - Components of the input line.
 */
function splitLine(line) {
  const match = line.match(/^(\s*\*[ \t]?)([\s\S]*)$/);
  if (!match) return { prefix: '', text: line };
  return { prefix: match[1], text: match[2].replace(/\r$/, '') };
}

/**
 * Rewrites a single block, moving a misplaced description above the first tag.
 *
 * @param {string} raw Full block, delimiters included.
 * @returns {string} The same block, or a new one when something was moved.
 * @since — v1.30.7
 */
export function fixBlock(raw) {
  const lines = raw.split('\n');
  if (lines.length < 3) return raw;

  // The body is everything between `/**` and `*/`.
  const body = lines.slice(1, -1);
  if (body.length === 0) return raw;

  // Index of the first line that opens a tag.
  const firstTag = body.findIndex((line) => /^\s*\*?\s*@[\w$-]+/.test(line));
  if (firstTag === -1) return raw;

  // A block that already has a description is not the shape we are fixing.
  const leading = body.slice(0, firstTag).filter((line) => splitLine(line).text.trim() !== '');
  if (leading.length > 0) return raw;

  const tagName = body[firstTag].match(/@([\w$-]+)/)[1];
  if (!PROSE_TAGS.has(tagName)) return raw;

  // Walk the tag body: everything up to the next tag is a candidate.
  let end = firstTag + 1;
  while (end < body.length && !/^\s*\*?\s*@[\w$-]+/.test(body[end])) end += 1;

  const region = body.slice(firstTag + 1, end);
  const prose = [];
  const kept = [];
  let seenProse = false;

  for (const line of region) {
    const { text } = splitLine(line);

    if (text.trim() === '') {
      // A blank line before the prose is part of the separator.
      if (!seenProse) kept.push(line);
      continue;
    }

    if (looksLikeProse(text)) {
      seenProse = true;
      prose.push(line);
      continue;
    }

    // A non-prose line after the prose means the block is not the shape we
    // think it is: give up instead of guessing.
    if (seenProse) return raw;
    kept.push(line);
  }

  if (prose.length === 0) return raw;

  // Rebuild: description, blank line, then the tag with the prose removed.
  // The blank line copies the `\r` of the tag it is inserted before, so a CRLF
  // file stays CRLF end to end.
  const tagLine = lines[firstTag + 1];
  const eol = tagLine.endsWith('\r') ? '\r' : '';
  const indent = splitLine(tagLine).prefix.replace(/\*.*$/, '');
  const blank = `${indent}*${eol}`;
  const rebuilt = [
    ...lines.slice(0, 1),
    ...prose,
    blank,
    tagLine,
    ...kept,
    ...body.slice(end),
    ...lines.slice(-1),
  ];

  return rebuilt.join('\n');
}

/**
 * Rewrites every block of a source file.
 *
 * @param {string} source - Source text to inspect.
 * @param {Array<{ start: number, end: number }>} blocks Offsets, in source order.
 * @returns {{ source: string, changed: number }} - Source with resolved release information inserted.
 * @since — v1.30.7
 */
export function fixSource(source, blocks) {
  let output = source;
  let changed = 0;

  // Bottom up, so the offsets of the remaining blocks stay valid.
  for (const block of [...blocks].sort((a, b) => b.start - a.start)) {
    const raw = output.slice(block.start, block.end);
    const next = fixBlock(raw);
    if (next === raw) continue;
    output = output.slice(0, block.start) + next + output.slice(block.end);
    changed += 1;
  }

  return { source: output, changed };
}
