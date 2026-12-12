#!/usr/bin/env node
/**
 * @fileoverview Pure editing operations used by `tiny-edit`.
 *
 * Every function takes a source string and returns a new source string. Nothing
 * here touches the file system, which makes the operations composable: the
 * `apply` command runs a whole list of them in memory and only writes once.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import {
  detectEol,
  escapeRegExp,
  expandRange,
  parsePattern,
  parseRange,
  splitLines,
} from './text.mjs';

/**
 * Error thrown when an operation would not change anything.
 *
 * The CLI turns it into a non-zero exit code, so a script can tell a no-op from
 * a real edit without parsing the output.
 */
export class EditError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   */
  constructor(message, code = 'EEDIT') {
    super(message);
    this.name = 'EditError';
    this.code = code;
  }
}

/**
 * Builds the `RegExp` described by a `--pattern`/`--flags` pair.
 *
 * @param {string} pattern
 * @param {{ flags?: string, literal?: boolean, global?: boolean }} [options]
 * @returns {RegExp}
 */
export function buildRegExp(pattern, options = {}) {
  const parsed = parsePattern(pattern);
  // A pattern is a regular expression unless the caller asked for a literal
  // string. `/.../` is still accepted so a pattern can carry its own flags.
  const source = options.literal ? escapeRegExp(pattern) : parsed.source;
  const flags = new Set(`${parsed.flags}${options.flags ?? ''}`.replace(/[gy]/g, '').split(''));

  if (options.global !== false) flags.add('g');

  try {
    return new RegExp(source, [...flags].join(''));
  } catch (error) {
    throw new EditError(`Invalid pattern ${pattern}: ${error.message}`);
  }
}

/**
 * Counts the matches of a global regular expression without consuming it.
 *
 * @param {string} source
 * @param {RegExp} regexp
 * @returns {number}
 */
export function countMatches(source, regexp) {
  const flags = regexp.flags.includes('g') ? regexp.flags : `${regexp.flags}g`;
  const matcher = new RegExp(regexp.source, flags);
  let total = 0;

  for (const _match of source.matchAll(matcher)) {
    total += 1;
    if (total > 1_000_000) break;
  }

  return total;
}

/**
 * Replaces every match of `pattern` with `replacement`.
 *
 * @param {string} source
 * @param {string} pattern
 * @param {string} replacement
 * @param {{ flags?: string, literal?: boolean, count?: number, expect?: number }} [options]
 * @returns {{ source: string, replacements: number }}
 */
export function replace(source, pattern, replacement, options = {}) {
  const regexp = buildRegExp(pattern, options);
  const limit = options.count ?? Infinity;
  let replacements = 0;

  const next = source.replace(regexp, (...args) => {
    if (replacements >= limit) return args[0];
    replacements += 1;
    return expandReplacement(replacement, args);
  });

  // `--expect` turns a silent no-op (or a pattern that matched more than the
  // caller thought) into a hard error, which is what makes a scripted edit safe.
  if (options.expect !== undefined && replacements !== options.expect) {
    throw new EditError(
      `Expected ${options.expect} replacement(s), found ${replacements}.`,
      'EEXPECT',
    );
  }

  return { source: next, replacements };
}

/**
 * Expands `$1`, `$&` and `$$` in a replacement string.
 *
 * @param {string} replacement
 * @param {unknown[]} args Match, groups..., offset, input, groups?
 * @returns {string}
 */
function expandReplacement(replacement, args) {
  const [match, ...rest] = args;
  const groups = rest.filter((value) => typeof value === 'string');

  return replacement.replace(/\$(\$|&|\d+)/g, (token, group) => {
    if (group === '$') return '$';
    if (group === '&') return String(match);

    const index = Number(group) - 1;
    return index >= 0 && index < groups.length ? groups[index] : token;
  });
}

/**
 * Inserts `content` before or after the given 1-based line.
 *
 * @param {string} source
 * @param {{ line: number, content: string, position?: 'before'|'after' }} options
 * @returns {{ source: string, line: number }}
 */
export function insert(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const position = options.position ?? 'after';
  const total = lines.length;

  if (!Number.isInteger(options.line) || options.line < 0) {
    throw new EditError(`Invalid line: ${options.line}`);
  }

  const max = position === 'before' ? total + 1 : total;
  if (options.line > max) {
    throw new EditError(`Line ${options.line} is out of range (file has ${total} lines).`);
  }

  const index = position === 'before' ? options.line - 1 : options.line;
  const block = options.content.split('\n');

  lines.splice(index, 0, ...block);

  return {
    source: lines.join(eol) + (source.endsWith('\n') || total === 0 ? eol : ''),
    line: index + 1,
  };
}

/**
 * Removes one or more 1-based lines.
 *
 * @param {string} source
 * @param {{ lines: number[] }} options
 * @returns {{ source: string, removed: number }}
 */
export function removeLines(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const remove = new Set(options.lines);
  const kept = lines.filter((_line, index) => !remove.has(index + 1));

  return {
    source: kept.length > 0 ? kept.join(eol) + eol : '',
    removed: lines.length - kept.length,
  };
}

/**
 * Replaces a block of lines with new content.
 *
 * @param {string} source
 * @param {{ range: string, content: string }} options
 * @returns {{ source: string, from: number, to: number }}
 */
export function replaceBlock(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const range = parseRange(options.range);
  const targets = expandRange(range, lines.length);

  if (targets.length === 0) {
    throw new EditError(`Range ${options.range} does not match any line.`);
  }

  const start = targets[0] - 1;
  const end = targets[targets.length - 1];
  const block = options.content === '' ? [] : options.content.split('\n');

  lines.splice(start, end - start, ...block);

  return { source: lines.length > 0 ? lines.join(eol) + eol : '', from: start + 1, to: end };
}

/**
 * Removes every line that matches `pattern`.
 *
 * @param {string} source
 * @param {{ pattern: string, flags?: string, literal?: boolean, invert?: boolean }} options
 * @returns {{ source: string, removed: number }}
 */
export function removeMatchingLines(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const regexp = buildRegExp(options.pattern, { ...options, global: false });
  const kept = lines.filter((line) => {
    const matched = new RegExp(regexp.source, regexp.flags).test(line);
    return options.invert ? matched : !matched;
  });

  return {
    source: kept.length > 0 ? kept.join(eol) + eol : '',
    removed: lines.length - kept.length,
  };
}

/**
 * Applies a list of operations to a source, in order.
 *
 * Every operation is a plain object with an `op` discriminator, so the exact
 * same list can come from `--op` on the command line or from a JSON file.
 *
 * @param {string} source
 * @param {Array<Record<string, any>>} operations
 * @returns {{ source: string, applied: number }}
 */
export function applyOperations(source, operations) {
  let current = source;
  let applied = 0;

  for (const operation of operations) {
    current = applyOperation(current, operation);
    applied += 1;
  }

  return { source: current, applied };
}

/**
 * Applies a single operation.
 *
 * @param {string} source
 * @param {Record<string, any>} operation
 * @returns {string}
 */
export function applyOperation(source, operation) {
  const op = operation.op ?? operation.operation;

  switch (op) {
    case 'replace': {
      const result = replace(source, operation.pattern, operation.replacement ?? '', operation);
      if (result.replacements === 0 && !operation.optional) {
        throw new EditError(`replace: pattern not found: ${operation.pattern}`);
      }
      return result.source;
    }

    case 'insert': {
      return insert(source, {
        line: Number(operation.line),
        content: operation.content ?? '',
        position: operation.position,
      }).source;
    }

    case 'delete-lines':
    case 'delete': {
      const lines = Array.isArray(operation.lines)
        ? operation.lines.map(Number)
        : expandRange(
            parseRange(operation.range ?? String(operation.line)),
            splitLines(source).length,
          );

      return removeLines(source, { lines }).source;
    }

    case 'delete-matching': {
      return removeMatchingLines(source, {
        pattern: String(operation.pattern),
        flags: operation.flags,
        literal: operation.literal,
        invert: operation.invert,
      }).source;
    }

    case 'replace-block': {
      return replaceBlock(source, {
        range: operation.range ?? String(operation.line),
        content: operation.content ?? '',
      }).source;
    }

    case 'prepend':
      return operation.content + source;

    case 'append':
      return source + (operation.content ?? '');

    case 'trim':
      return source.trim() + (source.endsWith('\n') ? '\n' : '');

    default:
      throw new EditError(`Unknown operation: ${op}`);
  }
}
