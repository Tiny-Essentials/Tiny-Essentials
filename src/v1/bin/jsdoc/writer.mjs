#!/usr/bin/env node
/**
 * @fileoverview Safe rewriting of JSDoc blocks.
 *
 * Every function here receives the original source and returns a new source. No
 * function mutates its input and none of them re-print the code around a block:
 * an edit is always a `slice` of the original string, which keeps formatting,
 * comments and line endings untouched.
 *
 * @version 1.0.0
 */

import { DEFAULT_TAG_ORDER } from './constants.mjs';

/**
 * A single tag operation accepted by {@link applyTagOperations}.
 *
 * @typedef {Object} TagOperation
 * @property {string} [op] `set`, `add` or `remove`.
 * @property {string} [tag] Tag name, without the `@`.
 * @property {string} [type] Type expression, without the braces.
 * @property {string} [name] Name of the tag, when the tag takes one.
 * @property {string} [description] Free text that follows the tag.
 */

/**
 * Renders a tag object back into a `@tag {type} name - description` line.
 *
 * @param {Partial<import('./parser.mjs').JsdocTag>} tag
 * @returns {string}
 * @since — v1.30.3
 */
export function renderTag(tag) {
  let line = `@${tag.tag}`;
  if (tag.type) line += ` {${tag.type}}`;
  if (tag.name) line += ` ${tag.name}`;
  if (tag.description) line += ` ${tag.description}`;
  return line;
}

/**
 * Renders a block from a description and a list of tags.
 *
 * @param {Object} options
 * @param {string} [options.indent]
 * @param {string} [options.description]
 * @param {Array<Partial<import('./parser.mjs').JsdocTag>>} [options.tags]
 * @returns {string}
 * @since — v1.30.3
 */
export function renderBlock({ indent = '', description = '', tags = [] } = {}) {
  const lines = [`${indent}/**`];

  if (description) {
    for (const line of description.split('\n')) lines.push(`${indent} * ${line}`.trimEnd());
    if (tags.length > 0) lines.push(`${indent} *`);
  }

  for (const tag of tags) {
    for (const line of renderTag(tag).split('\n')) lines.push(`${indent} * ${line}`.trimEnd());
  }

  lines.push(`${indent} */`);
  return lines.join('\n');
}

/**
 * Renders a block that replaces an existing one.
 *
 * `block.start` points at the `/` of the opening delimiter, so the indentation
 * of the original line is not part of the replaced range. Rendering it again
 * would double it, so the first line is emitted without it while every other
 * line keeps the indentation of the block.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} description
 * @param {Array<Partial<import('./parser.mjs').JsdocTag>>} tags
 * @returns {string}
 */
function renderAt(block, description, tags) {
  const text = renderBlock({ indent: block.indent, description, tags });
  const indented = block.indent ? text.slice(block.indent.length) : text;

  // `renderBlock` always joins with `\n`; a CRLF block must stay CRLF.
  return block.raw.includes('\r\n') ? indented.replace(/\n/g, '\r\n') : indented;
}

/**
 * Sorts tags using the canonical order, keeping unknown tags at the end in the
 * order they were declared.
 *
 * @param {import('./parser.mjs').JsdocTag[]} tags
 * @param {string[]} [order]
 * @returns {import('./parser.mjs').JsdocTag[]}
 * @since — v1.30.3
 */
export function sortTags(tags, order = DEFAULT_TAG_ORDER) {
  const rank = new Map(order.map((name, index) => [name, index]));
  return [...tags].sort((a, b) => {
    const left = rank.has(a.tag) ? rank.get(a.tag) : order.length;
    const right = rank.has(b.tag) ? rank.get(b.tag) : order.length;
    return left - right;
  });
}

/**
 * Removes a block from the source, together with the blank line that follows it.
 *
 * @param {string} source
 * @param {import('./parser.mjs').JsdocBlock} block
 * @returns {string}
 * @since — v1.30.3
 */
export function removeBlock(source, block) {
  let { start, end } = block;

  // Only consume a whole line when the comment is the only content on it.
  const lineStart = source.lastIndexOf('\n', start - 1) + 1;
  const trailing = source.slice(end).match(/^[ \t]*(?:\r?\n|$)/);
  if (trailing && /^[ \t]*$/.test(source.slice(lineStart, start))) {
    start = lineStart;
    end += trailing[0].length;
  } else if (block.raw.includes('\n') && !/^[ \t]*\r?\n/.test(source.slice(end))) {
    // A multiline comment can trigger automatic semicolon insertion.
    const eol = block.raw.includes('\r\n') ? '\r\n' : '\n';
    return source.slice(0, start) + eol + source.slice(end);
  } else if (start && end < source.length && !/\s/.test(source[start - 1] + source[end])) {
    // A comment may be the only separator between two tokens.
    return source.slice(0, start) + ' ' + source.slice(end);
  }

  return source.slice(0, start) + source.slice(end);
}

/**
 * Replaces a block with new text, preserving the indentation of the original.
 *
 * @param {string} source
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} text
 * @returns {string}
 * @since — v1.30.3
 */
export function replaceBlock(source, block, text) {
  return source.slice(0, block.start) + text + source.slice(block.end);
}

/**
 * Inserts a block right above `line` (1-based), using the indentation of that
 * line.
 *
 * @param {string} source
 * @param {number} line
 * @param {string} text
 * @returns {string}
 * @since — v1.30.3
 */
export function insertBefore(source, line, text) {
  const lines = source.split('\n');
  const index = Math.max(0, Math.min(line - 1, lines.length));
  lines.splice(index, 0, text);
  return lines.join('\n');
}

/**
 * Replaces the description of a block, leaving the tags byte for byte intact.
 *
 * Re-rendering the whole block would normalise the tags (a `- ` after `@param`
 * or a `— ` after `@since` would disappear), so a description-only edit is
 * done by splicing the lines above the first tag and copying everything else.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} description New description. An empty string removes it.
 * @returns {string}
 * @since — v1.30.9
 */
export function setDescription(block, description) {
  const eol = block.raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = block.raw.split(/\r?\n/);
  const indent = block.indent;

  if (lines.length === 1) {
    const body = block.raw.slice(3, -2).trim();
    const tags = body.startsWith('@') ? [{ tag: body.slice(1) }] : [];
    return renderAt(block, description, tags);
  }

  // The description ends where the first tag starts, or right before the `*/`.
  const firstTag = lines.findIndex((line) => /^\s*\*\s*@/.test(line));
  const bodyEnd = firstTag === -1 ? lines.length - 1 : firstTag;

  const descriptionLines = description
    ? description.split('\n').map((line) => `${indent} * ${line}`.trimEnd())
    : [];

  // A blank ` *` separates the description from the tags.
  if (descriptionLines.length > 0 && firstTag !== -1) descriptionLines.push(`${indent} *`);

  const next = [...lines.slice(0, 1), ...descriptionLines, ...lines.slice(bodyEnd)];
  return next.join(eol);
}

/**
 * Applies a set of tag operations to a block and returns the new block text.
 *
 * Supported operations:
 *
 * - `{ op: 'set', tag, type?, name?, description? }` — replace every tag with the
 *   same name, or append it when it does not exist.
 * - `{ op: 'add', tag, type?, name?, description? }` — always append.
 * - `{ op: 'remove', tag }` — remove every tag with this name.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {TagOperation[]} operations
 * @param {{ sort?: boolean, description?: string }} [options]
 * @returns {string}
 * @since — v1.30.3
 */
export function applyTagOperations(block, operations, options = {}) {
  // A description-only edit is surgical: the tags are copied byte for byte, so
  // a `- ` after `@param` or a `— ` after `@since` survives untouched.
  if (options.description !== undefined && operations.length === 0 && !options.sort) {
    return setDescription(block, options.description);
  }

  /** @type {import('./parser.mjs').JsdocTag[]} */
  let tags = block.tags.map((tag) => ({ ...tag }));

  for (const operation of operations) {
    const name = String(operation.tag || '').toLowerCase();
    if (!name) continue;

    if (operation.op === 'remove') {
      tags = tags.filter((tag) => tag.tag.toLowerCase() !== name);
      continue;
    }

    const next = {
      tag: name,
      type: operation.type || '',
      name: operation.name || '',
      description: operation.description || '',
      raw: '',
      line: 0,
    };

    if (operation.op === 'add') {
      tags.push(next);
      continue;
    }

    const index = tags.findIndex((tag) => tag.tag.toLowerCase() === name);
    if (index === -1) {
      tags.push(next);
    } else {
      tags = tags.filter((tag, position) => position === index || tag.tag.toLowerCase() !== name);
      tags[index] = next;
    }
  }

  if (options.sort) tags = sortTags(tags);

  const description = options.description === undefined ? block.description : options.description;

  return renderAt(block, description, tags);
}

/**
 * Renames every `@template` reference in `text` using `renames`.
 *
 * A rename is only applied to a whole word, so renaming `T` does not touch
 * `Type` or `TValue`.
 *
 * @param {string} text
 * @param {Map<string, string>} renames
 * @returns {string}
 * @since — v1.30.3
 */
export function renameTemplates(text, renames) {
  let result = text;
  for (const [from, to] of renames) {
    if (from === to) continue;
    result = result.replace(new RegExp(`\\b${escapeRegExp(from)}\\b`, 'g'), to);
  }
  return result;
}

/**
 * Escapes every character that is special in a regular expression.
 *
 * @param {string} value
 * @returns {string}
 * @since — v1.30.3
 */
export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns the names declared by the `@template` tags of a block.
 *
 * Supports `@template T`, `@template {string} T` and `@template T, U`.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @returns {string[]}
 * @since — v1.30.3
 */
export function templateNames(block) {
  /** @type {string[]} */
  const names = [];

  for (const tag of block.tags) {
    if (tag.tag.toLowerCase() !== 'template') continue;
    const source = `${tag.name} ${tag.description}`.trim();
    for (const part of source.split(',')) {
      const name = part.trim().split(/\s+/)[0];
      if (name) names.push(name.match(/^\[([\w$]+)(?:=|\])/)?.[1] ?? name);
    }
  }

  return names;
}

/**
 * Collects every type expression used by a block, so a `@template` can be checked
 * against the types that reference it.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @returns {string[]}
 * @since — v1.30.3
 */
export function typeExpressions(block) {
  return block.tags.filter((tag) => tag.type).map((tag) => tag.type);
}

/**
 * `true` when `name` is used by a type expression of the block.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} name
 * @returns {boolean}
 * @since — v1.30.3
 */
export function isTemplateUsed(block, name) {
  const regex = new RegExp(`\\b${escapeRegExp(name)}\\b`);
  return typeExpressions(block).some((type) => regex.test(type));
}

/**
 * `true` when the block declares `@template name`.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} name
 * @returns {boolean}
 * @since — v1.30.3
 */

export function hasTemplate(block, name) {
  return templateNames(block).includes(name);
}

/**
 * Adds a `@template` tag when it is missing.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} name
 * @returns {string}
 * @since — v1.30.3
 */
export function addTemplate(block, name) {
  if (hasTemplate(block, name)) return block.raw;
  return applyTagOperations(block, [{ op: 'add', tag: 'template', name }]);
}

/**
 * Removes a `@template` tag.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} name
 * @returns {string}
 * @since — v1.30.3
 */
export function removeTemplate(block, name) {
  if (!hasTemplate(block, name)) return block.raw;
  const kept = block.tags.flatMap((tag) => {
    if (tag.tag.toLowerCase() !== 'template') return [tag];
    const parts = (tag.name + ' ' + tag.description)
      .trim()
      .split(',')
      .map((part) => part.trim());
    const remaining = parts.filter((part) => part.split(/\s+/)[0] !== name);
    if (remaining.length === parts.length) return [tag];
    if (!remaining.length) return [];
    return [{ ...tag, name: remaining.join(', '), description: '' }];
  });
  return renderAt(block, block.description, kept);
}
