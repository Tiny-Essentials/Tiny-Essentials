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

import { DECL, MEMBER } from './constants.mjs';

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
 */

/**
 * Returns the 1-based line numbers that are inside a JSDoc block.
 *
 * @param {string[]} lines
 * @returns {Set<number>}
 */
function jsdocLines(lines) {
  const inside = new Set();
  let open = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!open && line.includes('/**')) {
      open = true;
    }
    if (open) inside.add(index + 1);
    if (open && line.includes('*/')) open = false;
  }

  return inside;
}

/**
 * `true` when a JSDoc block ends on the line right above `index` (0-based),
 * skipping blank lines and `//` comments.
 *
 * @param {string[]} lines
 * @param {number} index
 * @returns {boolean}
 */
function hasDocAbove(lines, index) {
  let cursor = index - 1;

  while (cursor >= 0) {
    const trimmed = lines[cursor].trim();
    if (trimmed === '' || trimmed.startsWith('//')) {
      cursor -= 1;
      continue;
    }
    break;
  }

  return cursor >= 0 && lines[cursor].trim().endsWith('*/');
}

/**
 * Lists every declaration of a file and whether it is documented.
 *
 * @param {string} source
 * @param {{ members?: boolean }} [options]
 * @returns {Declaration[]}
 * @since — v1.30.2
 */
export function collectDeclarations(source, options = {}) {
  const { members = true } = options;
  const lines = source.split('\n');
  const inJsdoc = jsdocLines(lines);
  /** @type {Declaration[]} */
  const result = [];

  /** @type {Array<{ name: string, depth: number }>} */
  const stack = [];
  let depth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (inJsdoc.has(index + 1)) {
      depth += count(line, '{') - count(line, '}');
      continue;
    }

    if (trimmed === '' || trimmed.startsWith('//')) continue;

    const topLevel = !/^\s/.test(line);

    if (topLevel) {
      const match = line.match(DECL);
      if (match) {
        result.push({
          name: match[5],
          kind: match[4],
          line: index + 1,
          parent: null,
          documented: hasDocAbove(lines, index),
        });
      }
    } else if (members && stack.length > 0) {
      const match = line.match(MEMBER);
      if (match) {
        const name = match[6];
        const accessor = match[4];
        const terminator = match[7];
        const isConstructor = name === 'constructor';

        if ((terminator === '(' || terminator === '=') && !isConstructor && !KEYWORDS.has(name)) {
          result.push({
            name,
            kind: accessor || (terminator === '(' ? 'method' : 'field'),
            line: index + 1,
            parent: stack[stack.length - 1].name,
            documented: hasDocAbove(lines, index),
          });
        }
      }
    }

    const opens = count(line, '{');
    const closes = count(line, '}');

    if (opens > 0 && /\bclass\s+([A-Za-z_$][\w$]*)/.test(line)) {
      const name = line.match(/\bclass\s+([A-Za-z_$][\w$]*)/)[1];
      stack.push({ name, depth });
    }

    depth += opens - closes;

    while (stack.length > 0 && depth <= stack[stack.length - 1].depth) {
      stack.pop();
    }
  }

  return result;
}

/**
 * @param {string} value
 * @param {string} char
 * @returns {number}
 */
function count(value, char) {
  let total = 0;
  for (const current of value) if (current === char) total += 1;
  return total;
}

/**
 * Summarises a list of declarations.
 *
 * @param {Declaration[]} declarations
 * @returns {{ total: number, documented: number, missing: number, percent: number }}
 * @since — v1.30.2
 */
export function summarize(declarations) {
  const total = declarations.length;
  const documented = declarations.filter((entry) => entry.documented).length;
  const percent = total === 0 ? 100 : Math.round((documented / total) * 1000) / 10;
  return { total, documented, missing: total - documented, percent };
}
