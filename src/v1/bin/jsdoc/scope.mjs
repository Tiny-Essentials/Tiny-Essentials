#!/usr/bin/env node
/**
 * @fileoverview Lexical scope index for the JSDoc manager.
 *
 * The `--kind` filter answers *what* a block documents. This module answers the
 * other half of the question: *where* the block lives. Given a source string it
 * builds a stack of every `{ ... }` pair and classifies the header that opened
 * it, so a block can be resolved to a chain of owners:
 *
 * ```js
 * const index = getScopeIndex(source);
 * index.chain(offset); // [{ type: 'class', name: 'Widget' }, { type: 'method', name: 'render' }]
 * ```
 *
 * The scanner never parses JavaScript. It walks the source once, skipping
 * strings, template literals, comments and regular expressions, and records the
 * text between the previous statement boundary and every `{`. That text is all
 * that is needed to tell a class from a method from a plain block.
 *
 * @version 1.0.0
 */

/**
 * @typedef {Object} ScopeFrame
 * @property {string} type `class`, `function`, `method`, `object` or `block`.
 * @property {string} name Declared name, or an empty string.
 * @property {number} start Offset of the opening `{`.
 * @property {number} end Offset of the closing `}`, or the source length.
 * @property {number} depth Nesting depth, `0` at the top level.
 * @property {string} parent Name of the enclosing frame, or an empty string.
 * @property {string} parentType Type of the enclosing frame.
 */

/** Frames that carry meaning for a documentation query. */
const NAMED = new Set(['class', 'function', 'method', 'object']);

/** Header of a `class` declaration. */
const CLASS_HEADER = /(?:^|[^\w$.])class(?:\s+([A-Za-z_$][\w$]*))?/;

/** Header of a `function` declaration or expression. */
const FUNCTION_HEADER = /(?:^|[^\w$.])function\b/;

/** Name of a `function` declaration. */
const FUNCTION_NAME = /function\s*\*?\s*([A-Za-z_$][\w$]*)/;

/** `const foo = function` / `foo: function`. */
const FUNCTION_ASSIGN = /([A-Za-z_$][\w$]*)\s*[=:]\s*(?:async\s+)?function/;

/** `if (...)`, `for (...)`, `switch (...)`, ... */
const CONTROL_HEADER = /(?:^|[^\w$.])(?:if|for|while|switch|catch|with)\s*\(/;

/** `else`, `try`, `finally`, `do`. */
const BARE_CONTROL = /(?:^|[^\w$.])(?:else|try|finally|do)\s*$/;

/** `static { ... }` class initialisation block. */
const STATIC_BLOCK = /^static\s*$/;

/** `() =>` at the end of a header. */
const ARROW_HEADER = /=>\s*\(?\s*$/;

/** `name(...)`, `'name'(...)`, `[expr](...)`, with an optional TS return type. */
const METHOD_HEADER =
  /([A-Za-z_$#][\w$]*|'[^']*'|"[^"]*"|\[[^\]]*\])\s*\([^()]*\)\s*(?::\s*[^{]+)?$/;

/** `name =` at the end of a header. */
const ASSIGN_HEADER = /([A-Za-z_$][\w$]*)\s*[=:]\s*$/;

/**
 * `true` when a `/` in this position starts a regular expression.
 *
 * @param {string} previous Last significant character.
 * @returns {boolean}
 * @since — v1.30.6
 */
function isRegexStart(previous) {
  return previous === '' || !/[\w$)\]]/.test(previous);
}

/**
 * Classifies the text between the previous statement boundary and a `{`.
 *
 * @param {string} header
 * @returns<{ type: string, name: string }>
 * @since — v1.30.6
 */
export function classifyHeader(header) {
  const text = String(header || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return { type: 'block', name: '' };

  const classMatch = text.match(CLASS_HEADER);
  if (classMatch) return { type: 'class', name: classMatch[1] || '' };

  if (FUNCTION_HEADER.test(text)) {
    const named = text.match(FUNCTION_NAME);
    if (named) return { type: 'function', name: named[1] };
    const assigned = text.match(FUNCTION_ASSIGN);
    return { type: 'function', name: assigned ? assigned[1] : '' };
  }

  if (CONTROL_HEADER.test(text) || BARE_CONTROL.test(text)) {
    return { type: 'block', name: '' };
  }

  if (STATIC_BLOCK.test(text)) return { type: 'static', name: '' };
  if (ARROW_HEADER.test(text)) return { type: 'function', name: '' };

  const method = text.match(METHOD_HEADER);
  if (method) {
    const raw = method[1];
    const name = raw.startsWith('[') ? raw.slice(1, -1).trim() : raw.replace(/^['"]|['"]$/g, '');
    return { type: 'method', name };
  }

  const assign = text.match(ASSIGN_HEADER);
  if (assign) return { type: 'object', name: assign[1] };

  return { type: 'object', name: '' };
}

/**
 * The scope of a single file, ready to be queried by offset.
 * @since — v1.30.5
 */
export class ScopeIndex {
  /**
   * @param {ScopeFrame[]} frames Every frame, in source order.
   */
  constructor(frames) {
    /** @type {ScopeFrame[]} */
    this.frames = frames;
  }

  /**
   * Every frame that contains `offset`, outermost first.
   *
   * @param {number} offset
   * @returns {ScopeFrame[]}
   * @since — v1.30.6
   */
  chain(offset) {
    return this.frames.filter((frame) => frame.start < offset && offset < frame.end);
  }

  /**
   * The innermost frame that contains `offset`.
   *
   * @param {number} offset
   * @returns {ScopeFrame|null}
   * @since — v1.30.6
   */
  at(offset) {
    const chain = this.chain(offset);
    return chain.length > 0 ? chain[chain.length - 1] : null;
  }

  /**
   * The nearest enclosing frame that is not a plain block.
   *
   * @param {number} offset
   * @returns {ScopeFrame|null}
   * @since — v1.30.6
   */
  owner(offset) {
    const chain = this.chain(offset);
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      if (NAMED.has(chain[index].type)) return chain[index];
    }
    return null;
  }

  /**
   * Every named frame that contains `offset`, outermost first.
   *
   * @param {number} offset
   * @returns<ScopeFrame[]>
   * @since — v1.30.6
   */
  named(offset) {
    return this.chain(offset).filter((frame) => NAMED.has(frame.type));
  }
}

/**
 * Builds the scope index of a source string.
 *
 * @param {string} source
 * @returns {ScopeIndex}
 * @since — v1.30.6
 */
export function buildScopeIndex(source) {
  /** @type {ScopeFrame[]} */
  const frames = [];
  /** @type {ScopeFrame[]} */
  const stack = [];

  const length = source.length;
  let index = 0;
  let statementStart = 0;
  let previous = '';

  while (index < length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '/' && next === '/') {
      while (index < length && source[index] !== '\n') index += 1;
      continue;
    }

    if (char === '/' && next === '*') {
      const close = source.indexOf('*/', index + 2);
      index = close === -1 ? length : close + 2;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      index += 1;
      while (index < length) {
        if (source[index] === '\\') {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      previous = quote;
      continue;
    }

    if (char === '/' && isRegexStart(previous)) {
      let cursor = index + 1;
      let inClass = false;
      let closed = false;

      while (cursor < length) {
        const current = source[cursor];
        if (current === '\\') {
          cursor += 2;
          continue;
        }
        if (current === '\n') break;
        if (current === '[') inClass = true;
        else if (current === ']') inClass = false;
        else if (current === '/' && !inClass) {
          cursor += 1;
          closed = true;
          break;
        }
        cursor += 1;
      }

      if (closed) {
        index = cursor;
        previous = '/';
        continue;
      }
    }

    if (char === '{') {
      const info = classifyHeader(source.slice(statementStart, index));
      const parent = stack[stack.length - 1];

      /** @type {ScopeFrame} */
      const frame = {
        type: info.type,
        name: info.name,
        start: index,
        end: length,
        depth: parent ? parent.depth + 1 : 0,
        parent: parent ? parent.name : '',
        parentType: parent ? parent.type : '',
      };

      stack.push(frame);
      frames.push(frame);
      statementStart = index + 1;
      previous = '{';
      index += 1;
      continue;
    }

    if (char === '}') {
      const frame = stack.pop();
      if (frame) frame.end = index;
      statementStart = index + 1;
      previous = '}';
      index += 1;
      continue;
    }

    if (char === ';') {
      statementStart = index + 1;
      previous = ';';
      index += 1;
      continue;
    }

    if (!/\s/.test(char)) previous = char;
    index += 1;
  }

  return new ScopeIndex(frames);
}

/** @type {Map<string, ScopeIndex>} */
const CACHE = new Map();

/** How many files the cache keeps before evicting the oldest one. */
const CACHE_LIMIT = 32;

/**
 * Returns the cached scope index of `source`.
 *
 * The index is built once per file and reused by every block of that file, so a
 * query over a large tree still walks each file a single time.
 *
 * @param {string} source
 * @returns {ScopeIndex}
 * @since — v1.30.6
 */
export function getScopeIndex(source) {
  if (typeof source !== 'string' || source === '') return new ScopeIndex([]);

  const cached = CACHE.get(source);
  if (cached) return cached;

  const index = buildScopeIndex(source);

  if (CACHE.size >= CACHE_LIMIT) {
    const oldest = CACHE.keys().next();
    if (!oldest.done) CACHE.delete(oldest.value);
  }

  CACHE.set(source, index);
  return index;
}

/**
 * Forgets every cached index. Only useful in tests.
 *
 * @returns {void}
 * @since — v1.30.6
 */
export function clearScopeCache() {
  CACHE.clear();
}
