#!/usr/bin/env node
/**
 * @fileoverview Classifies the declaration that follows a JSDoc block.
 *
 * The `--kind` filter has to answer a single question: "what does this block
 * document?". The answer is not in the block, it is in the code right below it,
 * so this module reads the first meaningful line after the closing `*\/` and
 * reduces it to a small, stable vocabulary:
 *
 * ```text
 * class     class Foo {}
 * function  function foo() {} | const foo = () => {} | export default async function () {}
 * method    foo() {}             (inside a class)
 * get       get foo() {}         (inside a class)
 * set       set foo(value) {}    (inside a class)
 * field     foo = 1;             (inside a class)
 * const     const foo = 1;
 * let       let foo = 1;
 * var       var foo = 1;
 * typedef   the block has @typedef, @callback or @interface
 * unknown   anything else
 * ```
 *
 * A declaration can have more than one kind. `const foo = () => {}` is both a
 * `function` and a `const`, so it is reported as `['function', 'const']`: the
 * semantic kind comes first, the storage keyword second. This is what lets
 * `--kind function` find the arrow functions and `--kind const` find every
 * constant, including the ones that hold a function.
 *
 * The classifier never parses JavaScript: it is a handful of anchored regular
 * expressions over one line, which keeps it fast enough to run on every block
 * of every file and impossible to break with a syntax it does not know.
 *
 * @version 1.0.0
 */

import { MEMBER } from './constants.mjs';

/**
 * Every kind the classifier can return.
 *
 * @type {readonly string[]}
 * @since — v1.30.5
 */
export const DECLARATION_KINDS = Object.freeze([
  'class',
  'function',
  'method',
  'get',
  'set',
  'field',
  'const',
  'let',
  'var',
  'typedef',
  'unknown',
]);

/** Tags that turn a block into a type declaration. */
const TYPE_TAGS = new Set(['typedef', 'callback', 'interface']);

/** `export default async function`, `class`, `const`... at the start of a line. */
const TOP_LEVEL = /^(?:export\s+)?(?:default\s+)?(?:(async)\s+)?(class|function|const|let|var)\b/;

/** `function () {}` and `async function () {}`. */
const FUNCTION_VALUE = /^(?:async\s+)?function\b/;

/** `class {}`. */
const CLASS_VALUE = /^class\b/;

/** `(a, b) =>`, `async a =>` and `() =>`. */
const ARROW_VALUE = /^(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/;

/**
 * Returns the first line after `end` that can start a declaration.
 *
 * Blank lines, `//` comments and decorators are skipped, so the answer is the
 * same whether the block is glued to the declaration or separated by a comment.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {string} The line with its original indentation, or `''` at the end of the file.
 * @since — v1.30.5
 */
export function nextDeclarationLine(source, end) {
  for (const raw of source.slice(end).split('\n')) {
    const line = raw.replace(/\r$/, '');
    const trimmed = line.trim();

    if (trimmed === '') continue;
    if (trimmed.startsWith('//')) continue;
    if (trimmed.startsWith('@')) continue; // decorator
    return line;
  }

  return '';
}

/**
 * Returns the value of an assignment, or an empty string when there is none.
 *
 * @param {string} text Line without indentation.
 * @returns {string}
 */
function assignedValue(text) {
  const index = text.indexOf('=');
  return index === -1 ? '' : text.slice(index + 1).trim();
}

/**
 * Classifies a single line of code.
 *
 * @param {string} line
 * @returns {string[]} One or more of {@link DECLARATION_KINDS}, most specific first.
 * @since — v1.30.5
 */
export function classifyLineKinds(line) {
  const text = line.trim();
  if (!text) return ['unknown'];

  // A member is indented, so it has to be tested before the top level.
  if (/^[ \t]/.test(line)) {
    const member = line.match(MEMBER);
    if (member) {
      const accessor = member[4];
      if (accessor) return [accessor];
      if (member[7] === '(') return ['method'];

      const value = assignedValue(text);
      if (FUNCTION_VALUE.test(value) || ARROW_VALUE.test(value)) return ['function', 'field'];
      if (CLASS_VALUE.test(value)) return ['class', 'field'];
      return ['field'];
    }
  }

  const top = text.match(TOP_LEVEL);
  if (!top) return ['unknown'];

  const keyword = top[2];
  if (keyword === 'class' || keyword === 'function') return [keyword];

  const value = assignedValue(text);
  if (FUNCTION_VALUE.test(value) || ARROW_VALUE.test(value)) return ['function', keyword];
  if (CLASS_VALUE.test(value)) return ['class', keyword];
  return [keyword];
}

/**
 * Classifies a single line of code, keeping the most specific kind.
 *
 * @param {string} line
 * @returns {string} One of {@link DECLARATION_KINDS}.
 * @since — v1.30.5
 */
export function classifyLine(line) {
  return classifyLineKinds(line)[0];
}

/**
 * Classifies the declaration that follows a JSDoc block.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {string[]} One or more of {@link DECLARATION_KINDS}, most specific first.
 * @since — v1.30.5
 */
export function classifyDeclarationKinds(source, end) {
  return classifyLineKinds(nextDeclarationLine(source, end));
}

/**
 * Classifies the declaration that follows a JSDoc block, keeping the most
 * specific kind.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {string} One of {@link DECLARATION_KINDS}.
 * @since — v1.30.5
 */
export function classifyDeclaration(source, end) {
  return classifyDeclarationKinds(source, end)[0];
}

/**
 * Returns the kind implied by the tags of a block, if any.
 *
 * A block that documents a type has no declaration to look at, so the tag wins
 * over whatever comes next in the file.
 *
 * @param {{ tags: Array<{ tag: string }> }} block
 * @returns {string} `typedef` or an empty string.
 * @since — v1.30.5
 */
export function kindFromTags(block) {
  return block.tags.some((tag) => TYPE_TAGS.has(tag.tag.toLowerCase())) ? 'typedef' : '';
}
