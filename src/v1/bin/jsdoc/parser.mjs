#!/usr/bin/env node
/**
 * @fileoverview Turns a JavaScript source file into a list of JSDoc blocks.
 *
 * The parser is intentionally line based: it never evaluates the file, it only
 * needs to know where every `/** ... *\/` block starts and ends and what tags it
 * contains. That is enough to search, filter and rewrite documentation without a
 * full JavaScript parser and without ever touching the code around it.
 *
 * Every block keeps the absolute character offsets of its delimiters, so an edit
 * can be applied by slicing the original string. This is what makes the writer
 * safe: it never re-prints code it did not understand.
 *
 * @version 1.0.0
 */

import { NAMED_TAGS } from './constants.mjs';

/**
 * @typedef {Object} JsdocTag
 * @property {string} tag Tag name without the `@`.
 * @property {string} type Type expression, without the braces. Empty when absent.
 * @property {string} name Name of the tag, when the tag takes one.
 * @property {string} description Free text that follows the tag.
 * @property {string} raw Original text of the tag, without the leading `* `.
 * @property {number} line 1-based line of the tag inside the file.
 */

/**
 * @typedef {Object} JsdocBlock
 * @property {number} start Offset of `/**`.
 * @property {number} end Offset just past `*\/`.
 * @property {number} startLine 1-based line of the opening `/**`.
 * @property {number} endLine 1-based line of the closing `*\/`.
 * @property {string} indent Whitespace before the opening `/**`.
 * @property {string} description Free text that appears before the first tag.
 * @property {JsdocTag[]} tags Tags in source order.
 * @property {string} raw Full text of the block, delimiters included.
 */

/**
 * @typedef {Object} ParsedFile
 * @property {string} file Absolute path.
 * @property {string} source Original source.
 * @property {string} eol Detected end of line.
 * @property {string[]} lines Source split by EOL.
 * @property {JsdocBlock[]} blocks Every JSDoc block, in source order.
 */

/**
 * Finds every `/** ... *\/` block in `source`.
 *
 * Strings, template literals, regular expressions and line comments are skipped
 * so a `/**` inside a string is never mistaken for a block.
 *
 * @param {string} source
 * @returns {Array<{ start: number, end: number }>}
  * @since — v1.30.3
 */
export function findBlocks(source) {
  /** @type {Array<{ start: number, end: number }>} */
  const blocks = [];
  const length = source.length;
  let i = 0;

  while (i < length) {
    const char = source[i];
    const next = source[i + 1];

    if (char === '/' && next === '/') {
      while (i < length && source[i] !== '\n') i += 1;
      continue;
    }

    if (char === '/' && next === '*') {
      const isDoc = source[i + 2] === '*' && source[i + 3] !== '/';
      const close = source.indexOf('*/', i + 2);
      const end = close === -1 ? length : close + 2;
      if (isDoc) blocks.push({ start: i, end });
      i = end;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      i += 1;
      while (i < length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    i += 1;
  }

  return blocks;
}

/**
 * Splits the body of a JSDoc block into its logical lines, removing the leading
 * `*` and one optional space.
 *
 * @param {string} raw Full block, delimiters included.
 * @returns {string[]}
 */
function blockLines(raw) {
  const inner = raw.replace(/^\/\*\*/, '').replace(/\*\/$/, '');
  return inner.split('\n').map((line) => line.replace(/^[ \t]*\*?[ \t]?/, '').replace(/\r$/, ''));
}

/**
 * Splits `{ ... }` from the start of `text`, honouring nested braces.
 *
 * @param {string} text
 * @returns {{ type: string, rest: string } | null}
 */
function readType(text) {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('{')) return null;

  let depth = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '{') depth += 1;
    else if (trimmed[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return { type: trimmed.slice(1, i).trim(), rest: trimmed.slice(i + 1).trim() };
      }
    }
  }

  return null;
}

/**
 * Parses a single `@tag ...` line.
 *
 * @param {string} text Line without the leading `* `.
 * @param {number} line 1-based line of the tag.
 * @returns {JsdocTag}
 * @since — v1.30.3
 */
export function parseTag(text, line) {
  const raw = text.trim();
  const match = raw.match(/^@([\w$-]+)\s*([\s\S]*)$/);

  if (!match) {
    return { tag: '', type: '', name: '', description: raw, raw, line };
  }

  const tag = match[1];
  let rest = match[2].trim();
  let type = '';

  const typed = readType(rest);
  if (typed) {
    type = typed.type;
    rest = typed.rest;
  }

  let name = '';
  if (NAMED_TAGS.has(tag) && rest) {
    const nameMatch = rest.match(/^(\[[^\]]*\]|[^\s-]+)\s*([\s\S]*)$/);
    if (nameMatch) {
      name = nameMatch[1];
      rest = nameMatch[2].trim();
    }
  }

  return {
    tag,
    type,
    name,
    description: rest.replace(/^[\u2014\u2013-]\s*/, '').trim(),
    raw,
    line,
  };
}

/**
 * Parses one JSDoc block.
 *
 * @param {string} raw Full block, delimiters included.
 * @param {number} start Offset of `/**`.
 * @param {number} startLine 1-based line of the opening `/**`.
 * @param {string} indent Whitespace before the opening `/**`.
 * @returns {JsdocBlock}
  * @since — v1.30.3
 */
export function parseBlock(raw, start, startLine, indent) {
  const lines = blockLines(raw);
  /** @type {JsdocTag[]} */
  const tags = [];
  const description = [];
  let current = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed.startsWith('@')) {
      if (current) tags.push(current);
      current = parseTag(trimmed, startLine + index);
      continue;
    }

    if (current) {
      current.raw += `\n${line}`;
      current.description =
        `${current.description}${current.description ? '\n' : ''}${trimmed}`.trim();
    } else {
      description.push(line);
    }
  }

  if (current) tags.push(current);

  return {
    start,
    end: start + raw.length,
    startLine,
    endLine: startLine + lines.length - 1,
    indent,
    description: description.join('\n').trim(),
    tags,
    raw,
  };
}

/**
 * Parses a whole file.
 *
 * @param {string} file Absolute path.
 * @param {string} source File contents.
 * @returns {ParsedFile}
 * @since — v1.30.3
 */
export function parseFile(file, source) {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(eol);
  const blocks = findBlocks(source).map(({ start, end }) => {
    const raw = source.slice(start, end);
    const startLine = source.slice(0, start).split('\n').length;
    const lineStart = source.lastIndexOf('\n', start) + 1;
    const indent = source.slice(lineStart, start).match(/^[ \t]*/)[0];
    return parseBlock(raw, start, startLine, indent);
  });

  return { file, source, eol, lines, blocks };
}

/**
 * Returns the tags of a block that match `name` (case insensitive).
 *
 * @param {JsdocBlock} block
 * @param {string} name
 * @returns {JsdocTag[]}
 * @since — v1.30.3
 */
export function tagsOf(block, name) {
  const wanted = name.toLowerCase();
  return block.tags.filter((tag) => tag.tag.toLowerCase() === wanted);
}

/**
 * Returns the first value of `name`, or an empty string.
 *
 * @param {JsdocBlock} block
 * @param {string} name
 * @returns {string}
 * @since — v1.30.3
 */
export function tagValue(block, name) {
  const [tag] = tagsOf(block, name);
  return tag ? tag.description : '';
}
