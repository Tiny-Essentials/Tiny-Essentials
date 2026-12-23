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
 * @param {Partial<import('./parser.mjs').JsdocTag>} tag - JSDoc tag to process.
 * @returns {string} - Serialized JSDoc tag.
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
 * @param {Object} options - Configuration for `renderBlock`.
 * @param {string} [options.indent] - Indent used by `renderBlock`.
 * @param {string} [options.description] - Description used by `renderBlock`.
 * @param {Array<Partial<import('./parser.mjs').JsdocTag>>} [options.tags] - Tags used by `renderBlock`.
 * @returns {string} - Formatted JSDoc block.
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} description - Description used by `renderAt`.
 * @param {Array<Partial<import('./parser.mjs').JsdocTag>>} tags - JSDoc tags in source order.
 * @returns {string} - Replacement block formatted with the original indentation.
 */
function renderAt(block, description, tags) {
  const text = renderBlock({ indent: block.indent, description, tags });
  const indented = block.indent ? text.slice(block.indent.length) : text;

  // `renderBlock` always joins with `\n`; a CRLF block must stay CRLF.
  return block.raw.includes('\r\n') ? indented.replace(/\n/g, '\r\n') : indented;
}

/**
 * Zero-based positions in the original block. A move targets the final index.
 * @typedef {Object} IndexOrder
 * @property {'swap'|'move'|'permutation'} op
 * @property {number[]} indexes Two positions, or every position exactly once for a permutation.
 */

/**
 * @typedef {Object} EditOptions
 * @property {boolean} [sort] Use the canonical order.
 * @property {string[]|IndexOrder} [order] Priority names or an index operation.
 * @property {string} [description] Replacement prose.
 * @property {string} [prefix] Separator before tag descriptions.
 */

/**
 * Sorts tags using the canonical order, keeping unknown tags at the end in the
 * order they were declared.
 *
 * @param {import('./parser.mjs').JsdocTag[]} tags - JSDoc tags in source order.
 * @param {string[]|IndexOrder} [order] Priority names or an explicit index operation.
 * @returns {import('./parser.mjs').JsdocTag[]} - Tags in the requested order.
 * @since — v1.30.3
 */
export function sortTags(tags, order = DEFAULT_TAG_ORDER) {
  if ('op' in order) {
    const { op, indexes } = order;
    const expected = op === 'permutation' ? tags.length : 2;
    if (
      indexes.length !== expected ||
      indexes.some((i) => !Number.isSafeInteger(i) || i < 0 || i >= tags.length)
    ) {
      throw new RangeError(`${op} requires ${expected} valid indexes for ${tags.length} tags.`);
    }
    if (op === 'permutation') {
      if (new Set(indexes).size !== tags.length)
        throw new RangeError('Each index must occur exactly once.');
      return indexes.map((i) => tags[i]);
    }
    const result = [...tags];
    const [from, to] = indexes;
    if (op === 'swap') [result[from], result[to]] = [result[to], result[from]];
    else if (op === 'move') result.splice(to, 0, ...result.splice(from, 1));
    else throw new RangeError('Unknown tag order operation.');
    return result;
  }
  const rank = new Map(order.map((name, index) => [name.toLowerCase(), index]));
  return [...tags].sort(
    (a, b) =>
      (rank.get(a.tag.toLowerCase()) ?? order.length) -
      (rank.get(b.tag.toLowerCase()) ?? order.length),
  );
}

/**
 * Removes a block from the source, together with the blank line that follows it.
 *
 * @param {string} source - Source text to inspect.
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @returns {string} - Source with the selected block removed.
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
 * @param {string} source - Source text to inspect.
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} text - Text for `replaceBlock`.
 * @returns {string} - Source with the selected block replaced.
 * @since — v1.30.3
 */
export function replaceBlock(source, block, text) {
  return source.slice(0, block.start) + text + source.slice(block.end);
}

/**
 * Inserts a block right above `line` (1-based), using the indentation of that
 * line.
 *
 * @param {string} source - Source text to inspect.
 * @param {number} line - Line being processed.
 * @param {string} text - Text for `insertBefore`.
 * @returns {string} - Source with the new block above the requested line.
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} description New description. An empty string removes it.
 * @returns {string} - Block with the new description.
 * @since — v1.30.8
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
  const firstTag = block.tags.length ? block.tags[0].line - block.startLine : -1;
  // A tag on the opening line moves below the new description with its continuations.
  if (firstTag === 0) lines[0] = `${indent} * ${lines[0].slice(3).trimStart()}`;
  const bodyEnd = firstTag === -1 ? lines.length - 1 : firstTag;

  const descriptionLines = description
    ? description.split('\n').map((line) => `${indent} * ${line}`.trimEnd())
    : [];

  // A blank ` *` separates the description from the tags.
  if (descriptionLines.length > 0 && firstTag !== -1) descriptionLines.push(`${indent} *`);

  const next = ['/**', ...descriptionLines, ...lines.slice(bodyEnd)];
  return next.join(eol);
}

/**
 * Move the original text from each @ through its continuation lines. Keep
 * delimiters, indentation, blank separators and the description in place.
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {import('./parser.mjs').JsdocTag[]} ordered - Ordered used by `reorderBlock`.
 * @returns {string} - Block with tags in the requested order.
 */
function reorderBlock(block, ordered) {
  const { raw, tags } = block;
  if (ordered.every((tag, i) => tag === tags[i])) return raw;
  const lines = raw.split('\n');
  const offsets = [0];
  for (const line of lines) offsets.push(offsets.at(-1) + line.length + 1);
  const spans = tags.map((tag, i) => {
    const first = tag.line - block.startLine;
    let last = i + 1 < tags.length ? tags[i + 1].line - block.startLine - 1 : lines.length - 1;
    while (last > first && /^\s*(?:\*\/?\s*)?$/.test(lines[last])) last -= 1;
    const start = offsets[first] + lines[first].indexOf('@');
    const end = offsets[last] + lines[last].replace(/\*\/$/, '').trimEnd().length;
    return { start, end };
  });
  const text = new Map(tags.map((tag, i) => [tag, raw.slice(spans[i].start, spans[i].end)]));
  let cursor = 0;
  const parts = [];
  for (const [i, span] of spans.entries()) {
    parts.push(raw.slice(cursor, span.start), text.get(ordered[i]));
    cursor = span.end;
  }
  return parts.join('') + raw.slice(cursor);
}

/**
 * Applies a set of tag operations to a block and returns the new block text.
 *
 * Supported operations:
 *
 * - `{ op: 'set', tag, type?, name?, description? }` — update one matching entry, keeping omitted fields, or append it.
 * - `{ op: 'add', tag, type?, name?, description? }` — always append.
 * - `{ op: 'remove', tag }` — remove every tag with this name.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {TagOperation[]} operations - Operations used by `applyTagOperations`.
 * @param {EditOptions} [options] - Configuration for `applyTagOperations`.
 * @returns {string} - Block text after the requested tag edits.
 * @since — v1.30.3
 */
export function applyTagOperations(block, operations, options = {}) {
  const sorting = options.sort || options.order !== undefined;
  if (
    options.prefix === undefined &&
    sorting &&
    operations.length === 0 &&
    options.description === undefined
  ) {
    return reorderBlock(block, sortTags(block.tags, options.order));
  }
  // A description-only edit is surgical: the tags are copied byte for byte, so
  // a `- ` after `@param` or a `— ` after `@since` survives untouched.
  if (
    options.prefix === undefined &&
    options.description !== undefined &&
    operations.length === 0 &&
    !sorting
  ) {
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

    const keyed = /^(param|arg|argument|prop|property|template|typedef|callback)$/.test(name);
    const index = tags.findIndex(
      (tag) =>
        tag.tag.toLowerCase() === name &&
        (!keyed ||
          tag.name === next.name ||
          (name !== 'template' &&
            tag.name.startsWith('[') &&
            tag.name.slice(1).split(/[=\]]/)[0] === next.name)),
    );
    if (index === -1) {
      tags.push(next);
    } else {
      const previous = tags[index];
      next.type ||= previous.type;
      next.name = previous.name || next.name;
      next.description ||= previous.description;
      if (next.type === previous.type && next.description === previous.description) continue;
      const before = previous.raw.trimEnd();
      const separator =
        previous.description && before.endsWith(previous.description)
          ? before.slice(0, -previous.description.length).match(/\s([—–-])\s*$/)
          : null;
      if (separator && !/^[—–-]\s/.test(next.description))
        next.description = separator[1] + ' ' + next.description;
      tags[index] = next;
    }
  }

  if (sorting) tags = sortTags(tags, options.order);

  const description = options.description === undefined ? block.description : options.description;

  const rendered = tags.map((tag) => {
    if (
      options.prefix !== undefined &&
      tag.description &&
      (tag.type || tag.name) &&
      !/^(template|typedef|callback)$/i.test(tag.tag)
    ) {
      const prefix = options.prefix.trim() + ' ';
      const prose = tag.description.replace(/^[—–-]\s+/, '');
      return { ...tag, description: prose.startsWith(prefix) ? prose : prefix + prose };
    }
    // Preserve untouched examples, separators, and continuation indentation.
    return tag.raw ? { tag: tag.raw.slice(1).trimEnd() } : tag;
  });
  return renderAt(block, description, rendered);
}

/**
 * Renames every `@template` reference in `text` using `renames`.
 *
 * A rename is only applied to a whole word, so renaming `T` does not touch
 * `Type` or `TValue`.
 *
 * @param {string} text - Text for `renameTemplates`.
 * @param {Map<string, string>} renames - Renames used by `renameTemplates`.
 * @returns {string} - Documentation with the template references renamed.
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
 * @param {string} value - Literal text to escape.
 * @returns {string} - Text escaped for literal use in a regular expression.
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @returns {string[]} - The names declared by the `@template` tags of a block.
 * @since — v1.30.3
 */
export function templateNames(block) {
  /** @type {string[]} */
  const names = [];

  for (const tag of block.tags) {
    if (tag.tag.toLowerCase() !== 'template') continue;
    // Commas in prose and generic defaults do not declare extra parameters.
    const source = `${tag.name} ${tag.description}`
      .trim()
      .split(/\s+[—–-]\s/)[0]
      .replace(/\[[^\]]+\]/g, (value) => value.split('=')[0] + ']');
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @returns {string[]} - Every type expression used by a block, so a `@template` can be checked against the types that reference it.
 * @since — v1.30.3
 */
export function typeExpressions(block) {
  return block.tags.filter((tag) => tag.type).map((tag) => tag.type);
}

/**
 * `true` when `name` is used by a type expression of the block.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} name - Type parameter name in the JSDoc block.
 * @returns {boolean} - `true` when `name` is used by a type expression of the block.
 * @since — v1.30.3
 */
export function isTemplateUsed(block, name) {
  const regex = new RegExp(`\\b${escapeRegExp(name)}\\b`);
  return typeExpressions(block).some((type) => regex.test(type));
}

/**
 * `true` when the block declares `@template name`.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} name - Type parameter name in the JSDoc block.
 * @returns {boolean} - `true` when the block declares `@template name`.
 * @since — v1.30.3
 */

export function hasTemplate(block, name) {
  return templateNames(block).includes(name);
}

/**
 * Adds a `@template` tag when it is missing.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} name - Type parameter name in the JSDoc block.
 * @returns {string} - Block text with the template declaration added.
 * @since — v1.30.3
 */
export function addTemplate(block, name) {
  if (hasTemplate(block, name)) return block.raw;
  return applyTagOperations(block, [{ op: 'add', tag: 'template', name }]);
}

/**
 * Removes a `@template` tag.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} name - Type parameter name in the JSDoc block.
 * @returns {string} - Documentation without the selected template declaration.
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
