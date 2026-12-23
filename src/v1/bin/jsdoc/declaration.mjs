#!/usr/bin/env node
/**
 * @fileoverview Classifies the declaration that follows a JSDoc block.
 *
 * The `--kind` filter has to answer a single question: "what does this block
 * document?". The answer is not in the block, it is in the code right below it,
 * so this module reads the declaration after the closing `*\/` and reduces it to
 * a small, stable vocabulary:
 *
 * ```text
 * class        class Foo {}
 * function     function foo() {} | const foo = () => {} | export default async function ()
 * method       foo() {}             (inside a class or object literal)
 * constructor  constructor() {}     (inside a class)
 * get          get foo() {}         (inside a class or object literal)
 * set          set foo(value) {}    (inside a class or object literal)
 * field        foo = 1;             (inside a class)
 * static       static { ... }       (class initialisation block)
 * const        const foo = 1;
 * let          let foo = 1;
 * var          var foo = 1;
 * typedef      the block has @typedef, @callback or @interface
 * unknown      anything else
 * ```
 *
 * A declaration can have more than one kind. `const foo = () => {}` is both a
 * `function` and a `const`, so it is reported as `['function', 'const']`: the
 * semantic kind comes first, the storage keyword second. This is what lets
 * `--kind function` find the arrow functions and `--kind const` find every
 * constant, including the ones that hold a function.
 *
 * The classifier never parses JavaScript: it is a handful of anchored regular
 * expressions over the declaration, which keeps it fast enough to run on every
 * block of every file and impossible to break with a syntax it does not know.
 *
 * @version 2.0.0
 */

import { MEMBER } from './constants.mjs';
import { getScopeIndex } from './scope.mjs';

/**
 * Every kind the classifier can return.
 *
 * @type {readonly string[]}
 * @since — v1.30.6
 */
export const DECLARATION_KINDS = Object.freeze([
  'class',
  'function',
  'method',
  'constructor',
  'get',
  'set',
  'field',
  'static',
  'const',
  'let',
  'var',
  'typedef',
  'unknown',
]);

/**
 * Aliases accepted by `--kind`, so a query can use the name it thinks in.
 *
 * @type {Readonly<Record<string, string>>}
 * @since — v1.30.6
 */
export const KIND_ALIASES = Object.freeze({
  fn: 'function',
  func: 'function',
  funcs: 'function',
  functions: 'function',
  method: 'method',
  methods: 'method',
  ctor: 'constructor',
  constructor: 'constructor',
  getter: 'get',
  setter: 'set',
  prop: 'field',
  property: 'field',
  properties: 'field',
  fields: 'field',
  staticblock: 'static',
  'static-block': 'static',
  constant: 'const',
  constants: 'constant',
  types: 'typedef',
  type: 'typedef',
  classes: 'class',
  anys: 'unknown',
});

/** Tags that turn a block into a type declaration. */
const TYPE_TAGS = new Set(['typedef', 'callback', 'interface']);

/** `export default async function`, `class`, `const`... at the start of a line. */
const TOP_LEVEL =
  /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:(async)\s+)?(class|function|const|let|var|interface|type)\b/;

/** `function () {}` and `async function () {}`. */
const FUNCTION_VALUE = /^(?:async\s+)?function\b/;

/** `class {}`. */
const CLASS_VALUE = /^class\b/;

/** `(a, b) =>`, `async a =>` and `() =>`. */
const ARROW_VALUE = /^(?:async\s+)?(?:<[^>]+>\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/;

/** `constructor(` with an optional TS visibility modifier. */
const CONSTRUCTOR = /^(?:(?:public|private|protected|readonly)\s+)*constructor\s*\(/;

/** `static {` — a class initialisation block. */
const STATIC_BLOCK = /^static\s*\{/;

/** `name =` and `name:`, used to read the name of a field. */
const FIELD_NAME = /^(?:static\s+)?(?:#?[A-Za-z_$][\w$]*|'[^']*'|"[^"]*"|\[[^\]]*\])\s*[=:;]/;

/**
 * Normalises a user supplied kind, following {@link KIND_ALIASES}.
 *
 * @param {string} kind - Kind used by `normalizeKind`.
 * @returns {string} - Canonical declaration kind.
 * @since — v1.30.6
 */
export function normalizeKind(kind) {
  const value = String(kind || '')
    .trim()
    .toLowerCase();
  if (!value) return '';
  return KIND_ALIASES[value] || value;
}

/**
 * Returns the first line after `end` that can start a declaration.
 *
 * Blank lines, `//` comments and decorators are skipped, so the answer is the
 * same whether the block is glued to the declaration or separated by a comment.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {string} The line with its original indentation, or `''` at the end of the file.
 * @since — v1.30.6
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
 * `true` when the text already contains a whole declaration header.
 *
 * A declaration that ends with an operator is continued on the next line, so the
 * reader has to keep going. Everything else is complete enough to classify.
 *
 * @param {string} text - Text for `isComplete`.
 * @returns {boolean} - `true` when the text already contains a whole declaration header.
 */
function isComplete(text) {
  const trimmed = text.trimEnd();
  if (!trimmed) return false;
  if (/(?:[=,(|&?:]|=>|\+|-|\*|\/|%|&&|\|\|)\s*$/.test(trimmed)) return false;

  let depth = 0;
  for (const char of trimmed) {
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
  }

  return depth <= 0;
}

/**
 * Reads the declaration that follows a block, joining continuation lines.
 *
 * A declaration can span several lines:
 *
 * ```js
 * export const handler =
 *   () => {};
 * ```
 *
 * so a single line is not always enough to tell a `const` from a `function`.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @param {number} [maxLines] How many lines to join at most.
 * @returns {{ text: string, line: string, offset: number }} - The declaration that follows a block, joining continuation lines.
 * @since — v1.30.6
 */
export function readDeclaration(source, end, maxLines = 12) {
  const lines = source.slice(end).split('\n');
  const collected = [];
  let started = false;
  let offset = end;

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index].replace(/\r$/, '');
    const trimmed = raw.trim();

    if (!started) {
      if (trimmed === '' || trimmed.startsWith('//') || trimmed.startsWith('@')) {
        offset += raw.length + 1;
        continue;
      }
      started = true;
    }

    collected.push(raw);
    if (collected.length >= maxLines) break;
    if (isComplete(collected.join('\n'))) break;
  }

  return {
    text: collected.join('\n'),
    line: collected.length > 0 ? collected[0] : '',
    offset,
  };
}

/**
 * Returns the value of an assignment, or an empty string when there is none.
 *
 * @param {string} text Line without indentation.
 * @returns {string} - The value of an assignment, or an empty string when there is none.
 */
function assignedValue(text) {
  const index = text.indexOf('=');
  return index === -1 ? '' : text.slice(index + 1).trim();
}

/**
 * Reads the name a declaration binds, when it has one.
 *
 * @param {string} text Declaration, without the leading indentation.
 * @returns {string} - The name a declaration binds, when it has one.
 * @since — v1.30.6
 */
export function declarationName(text) {
  const value = String(text || '').trim();
  if (!value) return '';

  const named = value.match(
    /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:class|function|const|let|var|interface|type)\s+\*?\s*([A-Za-z_$][\w$]*)/,
  );
  if (named) return named[1];

  const assigned = value.match(/^(?:static\s+)?#?([A-Za-z_$][\w$]*)\s*[=:]/);
  if (assigned) return assigned[1];

  const method = value.match(
    /^(?:(?:public|private|protected|abstract|override|static)\s+)*(?:async\s+)?(?:get\s+|set\s+)?\*?\s*#?([A-Za-z_$][\w$]*)\s*(?:<[^>]+>\s*)?\(/,
  );
  if (method) return method[1];

  const quoted = value.match(/^(?:static\s+)?(['"])(.*?)\1\s*\(/);
  if (quoted) return quoted[2];

  return '';
}

/**
 * Lists the modifiers that apply to a declaration.
 *
 * @param {string} text Declaration, without the leading indentation.
 * @returns {string[]} - Modifiers attached to the declaration.
 * @since — v1.30.6
 */
export function declarationModifiers(text) {
  const value = String(text || '').trim();
  /** @type {string[]} */
  const modifiers = [];

  if (/^export\b/.test(value)) modifiers.push('export');
  if (/^export\s+default\b/.test(value) || /^default\b/.test(value)) modifiers.push('default');
  if (/\basync\b/.test(value)) modifiers.push('async');
  if (/^\s*(?:static|export\s+static)\s/.test(value) || /\bstatic\s+[\w#*]/.test(value)) {
    modifiers.push('static');
  }
  if (/\b(?:get)\s+[\w$]/.test(value)) modifiers.push('get');
  if (/\b(?:set)\s+[\w$]/.test(value)) modifiers.push('set');
  if (/\bfunction\s*\*/.test(value) || /^\s*\*\s*[A-Za-z_$[]/.test(value))
    modifiers.push('generator');
  if (/^\s*(?:(?:static|async|get|set)\s+)*\*?\s*#[A-Za-z_$][\w$]*/.test(value)) {
    modifiers.push('private');
  }
  if (/\breadonly\b/.test(value)) modifiers.push('readonly');
  if (/\babstract\b/.test(value)) modifiers.push('abstract');
  if (/\boverride\b/.test(value)) modifiers.push('override');

  return modifiers;
}

/**
 * Classifies a single line of code.
 *
 * @param {string} line - Line being processed.
 * @returns {string[]} One or more of {@link DECLARATION_KINDS}, most specific first.
 * @since — v1.30.6
 */
export function classifyLineKinds(line) {
  const text = String(line || '').trim();
  if (!text) return ['unknown'];

  // A member is indented, so it has to be tested before the top level.
  if (/^[ \t]/.test(line) || /^(?:static|async|get|set|\*|#)/.test(text)) {
    if (STATIC_BLOCK.test(text)) return ['static'];
    if (CONSTRUCTOR.test(text)) return ['constructor'];

    // `MEMBER` is anchored on the indentation, so it needs the raw line.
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

    if (FIELD_NAME.test(text)) {
      const value = assignedValue(text);
      if (FUNCTION_VALUE.test(value) || ARROW_VALUE.test(value)) return ['function', 'field'];
      if (CLASS_VALUE.test(value)) return ['class', 'field'];
      return ['field'];
    }
  }

  const top = text.match(TOP_LEVEL);
  if (!top) return ['unknown'];

  const keyword = top[2];
  if (keyword === 'type' || keyword === 'interface') return ['typedef'];
  if (keyword === 'class' || keyword === 'function') return [keyword];

  const value = assignedValue(text);
  if (FUNCTION_VALUE.test(value) || ARROW_VALUE.test(value)) return ['function', keyword];
  if (CLASS_VALUE.test(value)) return ['class', keyword];
  return [keyword];
}

/**
 * Classifies a single line of code, keeping the most specific kind.
 *
 * @param {string} line - Line being processed.
 * @returns {string} One of {@link DECLARATION_KINDS}.
 * @since — v1.30.6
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
 * @since — v1.30.6
 */
export function classifyDeclarationKinds(source, end) {
  return classifyLineKinds(readDeclaration(source, end).text);
}

/**
 * Classifies the declaration that follows a JSDoc block, keeping the most
 * specific kind.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {string} One of {@link DECLARATION_KINDS}.
 * @since — v1.30.6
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
 * @param {{ tags: Array<{ tag: string }> }} block - JSDoc block to process.
 * @returns {string} `typedef` or an empty string.
 * @since — v1.30.6
 */
export function kindFromTags(block) {
  return block.tags.some((tag) => TYPE_TAGS.has(tag.tag.toLowerCase())) ? 'typedef' : '';
}

/**
 * Describes the declaration that follows a block, with everything a query needs.
 *
 * @param {string} source Full source of the file.
 * @param {number} end Offset just past the closing `*\/`.
 * @returns {{
 *   kinds: string[],
 *   kind: string,
 *   name: string,
 *   modifiers: string[],
 *   scope: Array<{ type: string, name: string }>,
 *   depth: number,
 *   text: string,
 * }}
 * @since — v1.30.6
 */
export function describeDeclaration(source, end) {
  const { text } = readDeclaration(source, end);
  const kinds = classifyLineKinds(text);
  const scope = getScopeIndex(source)
    .named(end)
    .map((frame) => ({ type: frame.type, name: frame.name }));

  return {
    kinds,
    kind: kinds[0],
    name: declarationName(text),
    modifiers: declarationModifiers(text),
    scope,
    depth: scope.length,
    text,
  };
}
