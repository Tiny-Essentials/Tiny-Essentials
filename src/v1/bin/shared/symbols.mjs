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
 * @property {boolean} hasJsdoc `true` when the declaration has a JSDoc block.
 * @property {string} description Description of the JSDoc block, tags excluded.
 * @property {Array<{ tag: string, description: string }>} tags Tags of the block.
 */

/**
 * Reads the JSDoc block that ends right above `index`.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} index 0-based line of the declaration.
 * @returns {{ hasJsdoc: boolean, description: string, tags: Array<{ tag: string, description: string }> }} - The JSDoc block that ends right above `index`.
 */
function jsdocAbove(lines, index) {
  let cursor = index - 1;

  while (cursor >= 0 && lines[cursor].trim() === '') cursor -= 1;
  if (cursor < 0 || !lines[cursor].trim().endsWith('*/')) {
    return { hasJsdoc: false, description: '', tags: [] };
  }

  let start = cursor;
  while (start >= 0 && !lines[start].includes('/*')) start -= 1;
  if (start < 0) return { hasJsdoc: false, description: '', tags: [] };

  const description = [];
  /** @type {Array<{ tag: string, description: string }>} */
  const tags = [];
  /** @type {{ tag: string, description: string } | null} */
  let current = null;

  for (const raw of lines.slice(start, cursor + 1)) {
    const line = raw
      .replace(/^\s*\/?\*+\/?/, '')
      .replace(/\*\/$/, '')
      .trim();

    if (line.startsWith('@')) {
      const match = line.match(/^@([\w$-]+)\s*([\s\S]*)$/);
      current = {
        tag: match ? match[1] : line.slice(1),
        description: match ? match[2].trim() : '',
      };
      tags.push(current);
      continue;
    }

    if (current) {
      if (line) current.description = `${current.description} ${line}`.trim();
    } else if (line) {
      description.push(line);
    }
  }

  return { hasJsdoc: true, description: description.join(' ').trim(), tags };
}

/**
 * Lists the declarations of a source file, in source order.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ members?: boolean }} [options] - Configuration for `collectSymbols`.
 * @returns {Symbol[]} - Symbols found in the source.
 * @since — v1.30.6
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
            ...jsdocAbove(lines, index),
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
              ...jsdocAbove(lines, index),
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
 * @param {string} line - Line being processed.
 * @param {RegExpMatchArray|null} match - Match used by `modifiersOf`.
 * @returns {string[]} - Declaration modifiers.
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
 * @param {string} source - Source text to inspect.
 * @returns {Array<{ line: number, symbol: Symbol | null }>} 1-based line of the tag.
 * @since — v1.30.6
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
