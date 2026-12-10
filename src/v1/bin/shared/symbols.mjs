#!/usr/bin/env node
/**
 * @fileoverview Extracts the symbols of a source file for the query engine.
 *
 * `tiny-check-since` and `tiny-remove-since` both need to answer "which symbol
 * starts on this line?" so that a filter can be applied before anything is
 * written. This module answers that question once, with the same vocabulary the
 * rest of `src/v1/bin` uses (`kind`, `name`, `parent`, `depth`, `modifiers`).
 *
 * The scanner is line based on purpose: it never evaluates the file, so it can
 * run on a file that does not parse and it never throws on syntax it does not
 * know.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/** `export default async function name(` and friends. */
const DECLARATION =
  /^(export\s+)?(default\s+)?(async\s+)?(class|function|const|let|var)\s+\*?\s*([A-Za-z_$][\w$]*)/;

/** A class member: `name(`, `get name(`, `static name =`, ... */
const MEMBER =
  /^([ \t]+)(?:(static)\s+)?(?:(async)\s+)?(?:(get|set)\s+)?(\*)?\s*(#?[A-Za-z_$][\w$]*)\s*(\(|=|;)/;

/** Control flow keywords that look like a method call but are not one. */
const KEYWORDS = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'typeof',
  'function',
  'with',
]);

/**
 * @typedef {Object} Symbol
 * @property {string} name Name of the declaration.
 * @property {string} kind `class`, `function`, `const`, `method`, `get`, ...
 * @property {number} line 1-based line of the declaration.
 * @property {string|null} parent Name of the class that owns the member.
 * @property {number} depth Number of enclosing declarations.
 * @property {string[]} modifiers `export`, `default`, `async`, `static`.
 */

/**
 * Lists the declarations of a source file, in source order.
 *
 * @param {string} source
 * @param {{ members?: boolean }} [options]
 * @returns {Symbol[]}
 * @since — v1.30.9
 */
export function collectSymbols(source, options = {}) {
  const { members = true } = options;
  const lines = source.split('\n');
  /** @type {Symbol[]} */
  const symbols = [];

  /** @type {string|null} */
  let currentClass = null;
  let depth = 0;
  let classDepth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed !== '' && !trimmed.startsWith('//') && !trimmed.startsWith('*')) {
      if (!/^\s/.test(line)) {
        const match = line.match(DECLARATION);
        if (match) {
          const kind = match[4];
          const name = match[5];

          symbols.push({
            name,
            kind,
            line: index + 1,
            parent: null,
            depth: 0,
            modifiers: modifiersOf(line, match),
          });

          if (kind === 'class') {
            currentClass = name;
            classDepth = depth;
          }
        }
      } else if (members && currentClass) {
        const match = line.match(MEMBER);
        if (match) {
          const name = match[6];
          const accessor = match[4];
          const terminator = match[7];

          if (
            (terminator === '(' || terminator === '=') &&
            name !== 'constructor' &&
            !KEYWORDS.has(name)
          ) {
            symbols.push({
              name,
              kind: accessor || (terminator === '(' ? 'method' : 'field'),
              line: index + 1,
              parent: currentClass,
              depth: 1,
              modifiers: modifiersOf(line, null),
            });
          }
        }
      }
    }

    depth += (line.match(/{/g) || []).length - (line.match(/}/g) || []).length;
    if (currentClass && depth <= classDepth) currentClass = null;
  }

  return symbols;
}

/**
 * Reads the modifiers of a declaration.
 *
 * @param {string} line
 * @param {RegExpMatchArray|null} match
 * @returns {string[]}
 */
function modifiersOf(line, match) {
  /** @type {string[]} */
  const modifiers = [];

  if (match) {
    if (match[1]) modifiers.push('export');
    if (match[2]) modifiers.push('default');
    if (match[3]) modifiers.push('async');
    return modifiers;
  }

  if (/^\s*export\b/.test(line)) modifiers.push('export');
  if (/\basync\s/.test(line)) modifiers.push('async');
  if (/^\s*static\s/.test(line)) modifiers.push('static');

  return modifiers;
}

/**
 * Maps every `@since` line to the symbol it documents.
 *
 * A tag belongs to the first declaration that comes after it, which is exactly
 * the rule the checker uses to decide whether a symbol is documented.
 *
 * @param {string} source
 * @returns {Array<{ line: number, symbol: Symbol | null }>} 1-based line of the tag.
 * @since — v1.30.9
 */
export function sinceTags(source) {
  const lines = source.split('\n');
  const symbols = collectSymbols(source);
  /** @type {Array<{ line: number, symbol: Symbol | null }>} */
  const tags = [];

  for (let index = 0; index < lines.length; index += 1) {
    if (!/^[ \t]*\*?[ \t]*@since\b/.test(lines[index])) continue;

    const target = symbols.find((symbol) => symbol.line > index + 1) || null;
    tags.push({ line: index + 1, symbol: target });
  }

  return tags;
}
