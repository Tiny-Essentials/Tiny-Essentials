#!/usr/bin/env node
/**
 * @fileoverview Finds declarations that are not documented yet.
 *
 * The detector is deliberately conservative: it only reports a declaration when
 * it is certain that the JSDoc block above it is missing. A declaration is
 * considered documented when a `/** ... *\/` block ends on the line right above
 * it (blank lines and `//` comments are allowed in between).
 *
 * @version 1.0.0
 */

import { findBlocks } from './parser.mjs';
import { DECL, MEMBER } from './constants.mjs';
import { declarationModifiers } from './declaration.mjs';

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
 * @typedef {Object} Declaration
 * @property {string} name
 * @property {string} kind `class`, `function`, `const`, `method`, `get`, `set`...
 * @property {number} line 1-based line of the declaration.
 * @property {string|null} parent Name of the class that owns the member.
 * @property {boolean} documented
 * @property {string} [text] Source of the declaration, when known.
 * @property {string[]} [modifiers] `export`, `async`, `static`, ...
 * @property {number} [depth] Number of enclosing declarations.
 * @property {string} [parentKind] Kind of the enclosing declaration.
 */

/**
 * Lists every declaration of a file and whether it is documented.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ members?: boolean }} [options] - Configuration for `collectDeclarations`.
 * @returns {Declaration[]} - Declarations discovered in the source.
 * @since — v1.30.3
 */
export function collectDeclarations(source, options = {}) {
  const { members = true } = options;
  // Keep offsets and line breaks intact while hiding non-code from the declaration matcher.
  const chunks = [];
  let cursor = 0;
  const docs = findBlocks(source, (start, end) => {
    chunks.push(source.slice(cursor, start), source.slice(start, end).replace(/[^\r\n]/g, ' '));
    cursor = end;
  });
  chunks.push(source.slice(cursor));
  const lines = chunks.join('').split('\n');
  const original = source.split('\n');
  let offset = 0;
  let doc = 0;
  let lastCode = 0;
  const result = [];

  /** @type {Array<{ name: string, depth: number, kind: string }>} */
  const stack = [];
  let depth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const column = line.search(/\S/);
    const start = offset + column;
    offset += line.length + 1;
    if (column < 0) continue;
    while (doc < docs.length && docs[doc].end <= start) doc += 1;
    const documented = doc > 0 && docs[doc - 1].start >= lastCode;
    lastCode = offset - 1;
    const trimmed = original[index].slice(column).trim();
    if (depth === 0) {
      const match = line.trimStart().match(DECL);
      if (match) {
        result.push({
          name: match[5],
          kind: ['interface', 'type'].includes(match[4]) ? 'typedef' : match[4],
          line: index + 1,
          parent: null,
          documented,
          text: trimmed,
          modifiers: declarationModifiers(trimmed),
          depth: 0,
          parentKind: '',
        });
      }
    } else if (members && stack.length > 0 && depth === stack[stack.length - 1].depth + 1) {
      const match = line.match(MEMBER);
      if (match) {
        const name = match[6];
        const accessor = match[4];
        const terminator = match[7];
        const isConstructor = name === 'constructor';

        if ((terminator === '(' || terminator === '=') && !isConstructor && !KEYWORDS.has(name)) {
          const owner = stack[stack.length - 1];
          result.push({
            name,
            kind: accessor || (terminator === '(' ? 'method' : 'field'),
            line: index + 1,
            parent: owner.name,
            documented,
            text: trimmed,
            modifiers: declarationModifiers(trimmed),
            depth: 1,
            parentKind: owner.kind,
          });
        }
      }
    }

    const opens = count(line, '{');
    const closes = count(line, '}');

    if (opens > 0 && /\bclass\s+([A-Za-z_$][\w$]*)/.test(line)) {
      const name = line.match(/\bclass\s+([A-Za-z_$][\w$]*)/)[1];
      stack.push({ name, depth, kind: 'class' });
    }

    depth += opens - closes;

    while (stack.length > 0 && depth <= stack[stack.length - 1].depth) {
      stack.pop();
    }
  }

  return result;
}

/**
 * Counts occurrences of a character in the input.
 * @param {string} value - Text to search for the character.
 * @param {string} char - Character to count.
 * @returns {number} - Number of matching characters.
 */
function count(value, char) {
  let total = 0;
  for (const current of value) if (current === char) total += 1;
  return total;
}

/**
 * Summarises a list of declarations.
 *
 * @param {Declaration[]} declarations - Declarations used by `summarize`.
 * @returns {{ total: number, documented: number, missing: number, percent: number }} - Aggregated report statistics.
 * @since — v1.30.3
 */
export function summarize(declarations) {
  const total = declarations.length;
  const documented = declarations.filter((entry) => entry.documented).length;
  const percent = total === 0 ? 100 : Math.round((documented / total) * 1000) / 10;
  return { total, documented, missing: total - documented, percent };
}
