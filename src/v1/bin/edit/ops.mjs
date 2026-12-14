#!/usr/bin/env node
/**
 * Apply individual edits or ordered batches to source text.
 *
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
  hasTrailingNewline,
  joinLines,
  parsePattern,
  parseRange,
  splitLines,
} from './text.mjs';

/**
 * Error thrown when an operation would not change anything.
 *
 * The CLI turns it into a non-zero exit code, so a script can tell a no-op from
 * a real edit without parsing the output.
 * @since — v1.30.8
 */
export class EditError extends Error {
  /**
   * Creates a new `EditError` instance.
   * @param {string} message - Message for `EditError`.
   * @param {string} [code] - Code used by `EditError`.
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
 * @param {string} pattern - Pattern for `buildRegExp`.
 * @param {{ flags?: string, literal?: boolean, global?: boolean }} [options] - Configuration for `buildRegExp`.
 * @returns {RegExp} - Compiled regular expression.
 * @since — v1.30.8
 */
export function buildRegExp(pattern, options = {}) {
  const parsed = options.literal ? null : parsePattern(pattern);
  // A pattern is a regular expression unless the caller asked for a literal
  // string. `/.../` is still accepted so a pattern can carry its own flags.
  const source = options.literal ? escapeRegExp(pattern) : parsed.source;
  const parsedFlags = parsed ? parsed.flags : '';
  const flags = new Set(`${parsedFlags}${options.flags ?? ''}`.replace(/[gy]/g, '').split(''));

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
 * @param {string} source - Source text to inspect.
 * @param {RegExp} regexp - Regexp used by `countMatches`.
 * @returns {number} - Number of matches found.
 * @since — v1.30.8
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
 * @param {string} source - Source text to inspect.
 * @param {string} pattern - Pattern for `replace`.
 * @param {string} replacement - Replacement used by `replace`.
 * @param {{ flags?: string, literal?: boolean, count?: number, expect?: number }} [options] - Configuration for `replace`.
 * @returns {{ source: string, replacements: number }} - Content after substitution.
 * @since — v1.30.8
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
 * @param {string} replacement - Replacement used by `expandReplacement`.
 * @param {unknown[]} args Match, groups..., offset, input, groups?
 * @returns {string} - Replacement text with capture references resolved.
 */
function expandReplacement(replacement, args) {
  const match = args[0];

  // The callback receives `(match, ...groups, offset, input, groups?)`, so the
  // amount of capturing groups is derived from the length instead of guessed:
  // filtering by `typeof` would also keep `input` and turn `$2` into the file.
  const named = typeof args[args.length - 1] === 'object';
  const groups = args.slice(1, args.length - (named ? 3 : 2));

  return replacement.replace(/\$(\$|&|\d+)/g, (token, group) => {
    if (group === '$') return '$';
    if (group === '&') return String(match);

    const index = Number(group) - 1;
    return index >= 0 && index < groups.length ? String(groups[index] ?? '') : token;
  });
}

/**
 * Splits replacement/inserted content into lines, normalizing CRLF and ignoring
 * a single trailing newline so `--content-from` snippets do not add a blank line.
 *
 * @param {string} content - Content used by `splitContentLines`.
 * @returns {string[]} - Individual lines of content.
 */
function splitContentLines(content) {
  if (content === '') return [];
  const normalized = content.replace(/\r\n/g, '\n');
  const trimmed = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return trimmed.split('\n');
}

/**
 * Inserts `content` before or after the given 1-based line.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ line: number, content: string, position?: 'before'|'after' }} options - Configuration for `insert`.
 * @returns {{ source: string, line: number }} - Updated source and insertion line.
 * @since — v1.30.8
 */
export function insert(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const position = options.position ?? 'after';
  const total = lines.length;

  if (!Number.isInteger(options.line) || options.line < 1) {
    throw new EditError(`Invalid line: ${options.line}`);
  }

  // An empty file has no line to anchor to: `--line 1` is the only position
  // that makes sense and it means "the whole content".
  if (total === 0) {
    if (options.line !== 1) {
      throw new EditError(`Line ${options.line} is out of range (file has 0 lines).`);
    }

    return { source: options.content, line: 1 };
  }

  const max = position === 'before' ? total + 1 : total;
  if (options.line > max) {
    throw new EditError(`Line ${options.line} is out of range (file has ${total} lines).`);
  }

  const index = position === 'before' ? options.line - 1 : options.line;
  const block = options.content === '' ? [''] : splitContentLines(options.content);

  lines.splice(index, 0, ...block);

  return {
    source: lines.join(eol) + (source.endsWith('\n') || total === 0 ? eol : ''),
    line: index + 1,
  };
}

/**
 * Removes one or more 1-based lines.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ lines: number[] }} options - Configuration for `removeLines`.
 * @returns {{ source: string, removed: number }} - Content without the selected lines.
 * @since — v1.30.8
 */
export function removeLines(source, options) {
  const eol = detectEol(source);
  const lines = splitLines(source);
  const remove = new Set(options.lines);
  const kept = lines.filter((_line, index) => !remove.has(index + 1));

  return {
    source: joinLines(kept, eol, hasTrailingNewline(source)),
    removed: lines.length - kept.length,
  };
}

/**
 * Replaces a block of lines with new content.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ range: string, content: string }} options - Configuration for `replaceBlock`.
 * @returns {{ source: string, from: number, to: number }} - Source with the selected block replaced.
 * @since — v1.30.8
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
  const block = splitContentLines(options.content);

  lines.splice(start, end - start, ...block);

  return {
    source: joinLines(lines, eol, hasTrailingNewline(source)),
    from: start + 1,
    to: end,
  };
}

/**
 * Removes every line that matches `pattern`.
 *
 * @param {string} source - Source text to inspect.
 * @param {{ pattern: string, flags?: string, literal?: boolean, invert?: boolean }} options - Configuration for `removeMatchingLines`.
 * @returns {{ source: string, removed: number }} - Content without lines matching the pattern.
 * @since — v1.30.8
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
    source: joinLines(kept, eol, hasTrailingNewline(source)),
    removed: lines.length - kept.length,
  };
}

/**
 * Applies a list of operations to a source, in order.
 *
 * Every operation is a plain object with an `op` discriminator, so the exact
 * same list can come from `--op` on the command line or from a JSON file.
 *
 * @param {string} source - Source text to inspect.
 * @param {Array<Record<string, any>>} operations - Operations used by `applyOperations`.
 * @returns {{ source: string, applied: number }} - Content after applying the operations in order.
 * @since — v1.30.8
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
 * @param {string} source - Source text to inspect.
 * @param {Record<string, any>} operation - Operation used by `applyOperation`.
 * @returns {string} - Content after the selected operation.
 * @since — v1.30.8
 */
export function applyOperation(source, operation) {
  const op = operation.op ?? operation.operation;

  switch (op) {
    case 'replace': {
      if (typeof operation.pattern !== 'string' || operation.pattern === '') {
        throw new EditError('replace: missing "pattern".');
      }
      const result = replace(source, operation.pattern, operation.replacement ?? '', operation);
      if (result.replacements === 0 && !operation.optional) {
        throw new EditError(`replace: pattern not found: ${operation.pattern}`);
      }
      return result.source;
    }

    case 'insert': {
      if (operation.line === undefined || operation.line === null) {
        throw new EditError('insert: missing "line".');
      }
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
      if (typeof operation.pattern !== 'string' || operation.pattern === '') {
        throw new EditError('delete-matching: missing "pattern".');
      }
      return removeMatchingLines(source, {
        pattern: operation.pattern,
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
      return `${operation.content ?? ''}${source}`;

    case 'append':
      return source + (operation.content ?? '');

    case 'trim':
      return source.trim() + (source.endsWith('\n') ? '\n' : '');

    default:
      throw new EditError(`Unknown operation: ${op}`);
  }
}
