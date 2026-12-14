#!/usr/bin/env node
/**
 * @fileoverview Minimal JavaScript lexer used by the usage tracer.
 *
 * The tracer never evaluates the files it inspects. It only needs to know where
 * a string, a template literal, a regular expression and a comment start and
 * end, so the rest of the pipeline can treat the source as a flat list of
 * tokens without ever being confused by a `}` that lives inside a string.
 *
 * The tokenizer is a single pass over the source. Comments are dropped, string
 * and template literals become a single token, and every other punctuator is
 * emitted on its own, so a consumer can rely on `{` / `}` being balanced.
 *
 * @version 1.0.0
 */

import {
  computeLineStarts as sharedComputeLineStarts,
  lineOfOffset as sharedLineOfOffset,
} from '../shared/lines.mjs';

/**
 * Multi-character punctuators, longest first so `===` wins over `==`.
 *
 * @type {string[]}
 */
const PUNCTUATORS = [
  '>>>=',
  '...',
  '===',
  '!==',
  '**=',
  '<<=',
  '>>=',
  '>>>',
  '&&=',
  '||=',
  '??=',
  '=>',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '??',
  '?.',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '**',
  '<<',
  '>>',
];

/**
 * @typedef {Object} Token
 * @property {'ident' | 'number' | 'string' | 'template' | 'punct'} type
 * @property {string} value For strings this is the unquoted content, for
 *   templates the raw literal, for everything else the source text.
 * @property {Token[][]} [expressions] Tokenized template substitutions.
 * @property {number} start Absolute offset of the first character.
 * @property {number} end Absolute offset just past the last character.
 */

/**
 * `true` when the `/` at `index` starts a regular expression instead of a
 * division. The heuristic looks at the previous non-space character.
 *
 * @param {string} source - Source text to inspect.
 * @param {number} index - Position of the potential regular expression delimiter.
 * @returns {boolean} - `true` when the `/` at `index` starts a regular expression instead of a division.
 */
function isRegexStart(source, index) {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(source[cursor])) cursor -= 1;
  if (cursor < 0) return true;
  if ('(,=:[!&|?{};+-*%~^<>'.includes(source[cursor])) return true;

  const before = source.slice(Math.max(0, cursor - 10), cursor + 1);
  return /(?:^|[^\w$])(?:return|typeof|instanceof|in|of|new|delete|void|case|do|else|yield|await)$/.test(
    before,
  );
}

/**
 * Returns the index just past the template literal that starts at `start`.
 *
 * `${ ... }` substitutions are scanned recursively, so a template nested in a
 * substitution (`` `a${b ? `c` : ''}d` ``) does not close the outer literal.
 *
 * @param {string} source - Source text to inspect.
 * @param {number} start - Start used by `skipTemplate`.
 * @param {Token[][]} [expressions] Substitutions to collect.
 * @returns {number} - Offset after the template literal.
 */
function skipTemplate(source, start, expressions) {
  const length = source.length;
  let cursor = start + 1;

  while (cursor < length) {
    const char = source[cursor];

    if (char === '\\') {
      cursor += 2;
      continue;
    }

    if (char === '`') return cursor + 1;

    if (char === '$' && source[cursor + 1] === '{') {
      const begin = cursor + 2;
      cursor = skipExpression(source, begin);
      expressions?.push(tokenize(source.slice(begin, cursor - 1)));
      continue;
    }

    cursor += 1;
  }
  return cursor;
}

/**
 * Returns the index just past the `}` that closes a `${ ... }` substitution.
 *
 * @param {string} source - Source text to inspect.
 * @param {number} start - Start used by `skipExpression`.
 * @returns {number} - Offset after the expression.
 */
function skipExpression(source, start) {
  const length = source.length;
  let cursor = start;
  let depth = 0;

  while (cursor < length) {
    const char = source[cursor];

    if (char === '\\') {
      cursor += 2;
      continue;
    }

    if (char === '`') {
      cursor = skipTemplate(source, cursor);
      continue;
    }

    if (char === '"' || char === "'") {
      const quote = char;
      cursor += 1;
      while (cursor < length) {
        if (source[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (source[cursor] === quote) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      continue;
    }

    if (char === '/' && source[cursor + 1] === '/') {
      while (cursor < length && source[cursor] !== '\n') cursor += 1;
      continue;
    }

    if (char === '/' && source[cursor + 1] === '*') {
      cursor += 2;
      while (cursor < length && !(source[cursor] === '*' && source[cursor + 1] === '/'))
        cursor += 1;
      cursor += 2;
      continue;
    }

    if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      if (depth === 0) return cursor + 1;
      depth -= 1;
    }

    cursor += 1;
  }

  return cursor;
}

/**
 * Splits `source` into tokens. Comments are dropped, strings and templates are
 * kept as a single token.
 *
 * @param {string} source - Source text to inspect.
 * @returns {Token[]} - Tokens in source order.
 * @since — v1.30.6
 */
export function tokenize(source) {
  /** @type {Token[]} */
  const tokens = [];
  const length = source.length;
  let i = 0;

  /**
   * Checks whether the entry is a ident start.
   * @param {string} char - Character to count.
   */
  const isIdentStart = (char) => /[A-Za-z_$]/.test(char) || char.charCodeAt(0) > 127;
  /**
   * Checks whether the entry is a ident part.
   * @param {string} char - Character to count.
   */
  const isIdentPart = (char) => /[A-Za-z0-9_$]/.test(char) || char.charCodeAt(0) > 127;

  while (i < length) {
    const char = source[i];

    if (/\s/.test(char)) {
      i += 1;
      continue;
    }

    if (char === '/' && source[i + 1] === '/') {
      while (i < length && source[i] !== '\n') i += 1;
      continue;
    }

    if (char === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    if (isIdentStart(char)) {
      const start = i;
      i += 1;
      while (i < length && isIdentPart(source[i])) i += 1;
      tokens.push({ type: 'ident', value: source.slice(start, i), start, end: i });
      continue;
    }

    if (/[0-9]/.test(char)) {
      const start = i;
      i += 1;
      while (i < length && /[0-9a-fA-FxXoObBeE._n]/.test(source[i])) i += 1;
      tokens.push({ type: 'number', value: source.slice(start, i), start, end: i });
      continue;
    }

    if (char === '"' || char === "'") {
      const start = i;
      i += 1;
      while (i < length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === char) {
          i += 1;
          break;
        }
        if (source[i] === '\n') break;
        i += 1;
      }
      tokens.push({ type: 'string', value: source.slice(start + 1, i - 1), start, end: i });
      continue;
    }

    if (char === '`') {
      const start = i;
      const expressions = [];
      i = skipTemplate(source, i, expressions);
      tokens.push({ type: 'template', expressions, value: source.slice(start, i), start, end: i });
      continue;
    }

    if (char === '/' && isRegexStart(source, i)) {
      const start = i;
      i += 1;
      let inClass = false;
      while (i < length) {
        const current = source[i];
        if (current === '\\') {
          i += 2;
          continue;
        }
        if (current === '\n') break;
        if (current === '[') inClass = true;
        else if (current === ']') inClass = false;
        else if (current === '/' && !inClass) {
          i += 1;
          break;
        }
        i += 1;
      }
      tokens.push({ type: 'punct', value: source.slice(start, i), start, end: i });
      continue;
    }

    const punct = PUNCTUATORS.find((candidate) => source.startsWith(candidate, i));
    if (punct) {
      tokens.push({ type: 'punct', value: punct, start: i, end: i + punct.length });
      i += punct.length;
      continue;
    }

    tokens.push({ type: 'punct', value: char, start: i, end: i + 1 });
    i += 1;
  }

  return tokens;
}

/**
 * Offsets where every line of `source` starts.
 *
 * @param {string} source
 * @returns {number[]}
 * @since — v1.30.6
 */
export const computeLineStarts = sharedComputeLineStarts;

/**
 * 0-based line index of an absolute offset.
 *
 * @param {number[]} starts
 * @param {number} offset
 * @returns {number}
 * @since — v1.30.6
 */
export const lineOfOffset = sharedLineOfOffset;
