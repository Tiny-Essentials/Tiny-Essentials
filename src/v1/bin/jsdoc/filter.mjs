#!/usr/bin/env node
/**
 * @fileoverview Query engine for the JSDoc manager.
 *
 * A query is a small object built from the command line. Every field is optional
 * and the fields are combined with `AND`:
 *
 * ```js
 * {
 *   text: 'cache',             // free text, anywhere in the block
 *   tag: ['param', 'returns'], // block has every one of these tags
 *   missingTag: ['since'],     // block has none of these tags
 *   noTags: true,              // block has no tags at all
 *   since: '>=1.2.0 <2.0.0',  // version range for @since
 *   tagValue: ['author=Jane'], // tag contains this value
 *   regex: 'foo.*bar',         // regular expression over the raw block
 *   file: 'libs/',             // path filter
 *   kind: ['function'],        // declaration the block documents
 *   empty: true,               // block has no description and no tags
 *   hasDescription: false,     // block has no description
 *   line: 42,                  // block that contains this 1-based line
 * }
 *
 * `matches` is pure: it never touches the file system, which makes it trivial to
 * unit test and to reuse from the `search` command.
 *
 * @version 1.0.0
 */

import { classifyDeclarationKinds, kindFromTags } from './declaration.mjs';
import { tagValue, tagsOf } from './parser.mjs';
import { satisfies } from './version.mjs';

/**
 * @typedef {Object} Query
 * @property {string} [text] Free text, case insensitive.
 * @property {string[]} [tag] Every tag must be present.
 * @property {string[]} [anyTag] At least one of these tags must be present.
 * @property {string[]} [missingTag] None of these tags may be present.
 * @property {boolean} [noTags] The block must have no tags.
 * @property {boolean} [empty] The block must be empty (no description, no tags).
 * @property {boolean} [hasDescription] The block must (or must not) have a description.
 * @property {string} [since] Version range applied to `@since`.
 * @property {string[]} [tagValue] `tag=value` pairs; the value is a substring.
 * @property {string} [regex] Regular expression over the raw block.
 * @property {string} [file] Substring matched against the file path.
 * @property {string[]} [kind] Declaration the block documents (see `declaration.mjs`).
 * @property {number} [line] Only the block that contains this 1-based line.
 * @property {boolean} [caseSensitive] Free text is case sensitive.
 */

/**
 * `true` when the query has no constraint at all.
 *
 * @param {Query} query
 * @returns {boolean}
 * @since — v1.30.3
 */
export function isEmptyQuery(query) {
  return Object.values(query).every(
    (value) => value === undefined || (Array.isArray(value) && value.length === 0),
  );
}

/**
 * Returns every kind that applies to the declaration a block documents.
 *
 * A declaration can have more than one kind: `const foo = () => {}` is both a
 * `function` and a `const`, so both are returned. The semantic kind comes
 * first, the storage keyword second.
 *
 * A block that documents a type (`@typedef`, `@callback`, `@interface`) has no
 * declaration to inspect, so the tag wins. Every other block is classified by
 * the first meaningful line after it, which requires the source of the file.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} [source] Full source of the file the block belongs to.
 * @returns {string[]}
 * @since — v1.30.5
 */
export function kindsOf(block, source) {
  const fromTags = kindFromTags(block);
  if (fromTags) return [fromTags];
  if (!source) return ['unknown'];
  return classifyDeclarationKinds(source, block.end);
}

/**
 * Returns the most specific kind of the declaration a block documents.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {string} [source] Full source of the file the block belongs to.
 * @returns {string}
 * @since — v1.30.5
 */
export function kindOf(block, source) {
  return kindsOf(block, source)[0];
}

/**
 * Parses `--tag name=value` and `--tag name` into a list of pairs.
 *
 * @param {string[]} values
 * @returns {Array<{ tag: string, value: string | null }>}
 * @since — v1.30.3
 */
export function parseTagFilters(values) {
  return values.map((entry) => {
    const index = entry.indexOf('=');
    if (index === -1) return { tag: entry.trim().toLowerCase(), value: null };
    return {
      tag: entry.slice(0, index).trim().toLowerCase(),
      value: entry.slice(index + 1).trim(),
    };
  });
}

/**
 * Tests a block against a query.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {Query} query
 * @param {{ file?: string, source?: string }} [context]
 * @returns {boolean}
 * @since — v1.30.3
 */
export function matches(block, query, context = {}) {
  const file = context.file || '';

  if (query.file && !file.toLowerCase().includes(query.file.toLowerCase())) return false;

  // `--line` targets a single block: the one whose range contains the line.
  if (query.line !== undefined && query.line !== null) {
    if (query.line < block.startLine || query.line > block.endLine) return false;
  }

  if (query.kind && query.kind.length > 0) {
    const kinds = kindsOf(block, context.source).map((entry) => entry.toLowerCase());
    if (!query.kind.some((entry) => kinds.includes(entry.toLowerCase()))) return false;
  }

  if (query.noTags && block.tags.length > 0) return false;

  if (query.empty && (block.tags.length > 0 || block.description)) return false;

  if (query.hasDescription === true && !block.description) return false;
  if (query.hasDescription === false && block.description) return false;

  if (query.tag) {
    for (const name of query.tag) {
      if (tagsOf(block, name).length === 0) return false;
    }
  }

  if (query.anyTag && query.anyTag.length > 0) {
    const found = query.anyTag.some((name) => tagsOf(block, name).length > 0);
    if (!found) return false;
  }

  if (query.missingTag) {
    for (const name of query.missingTag) {
      if (tagsOf(block, name).length > 0) return false;
    }
  }

  if (query.since) {
    const version = tagValue(block, 'since');
    if (!version || !satisfies(version, query.since)) return false;
  }

  if (query.tagValue) {
    for (const entry of parseTagFilters(query.tagValue)) {
      const tags = tagsOf(block, entry.tag);
      if (tags.length === 0) return false;
      if (entry.value === null) continue;

      const needle = entry.value.toLowerCase();
      const hit = tags.some(
        (tag) =>
          tag.description.toLowerCase().includes(needle) ||
          tag.name.toLowerCase().includes(needle) ||
          tag.type.toLowerCase().includes(needle),
      );
      if (!hit) return false;
    }
  }

  if (query.regex) {
    let regex;
    try {
      regex = new RegExp(query.regex, query.caseSensitive ? '' : 'i');
    } catch {
      return false;
    }
    if (!regex.test(block.raw)) return false;
  }

  if (query.text) {
    const haystack = query.caseSensitive ? block.raw : block.raw.toLowerCase();
    const needle = query.caseSensitive ? query.text : query.text.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }

  return true;
}

/**
 * Filters a list of parsed files, keeping only the blocks that match.
 *
 * @param {import('./parser.mjs').ParsedFile[]} files
 * @param {Query} query
 * @returns {Array<{ file: import('./parser.mjs').ParsedFile, block: import('./parser.mjs').JsdocBlock }>}
 * @since — v1.30.3
 */
export function filterFiles(files, query) {
  /** @type {Array<{ file: import('./parser.mjs').ParsedFile, block: import('./parser.mjs').JsdocBlock }>} */
  const result = [];

  for (const file of files) {
    for (const block of file.blocks) {
      if (matches(block, query, { file: file.file, source: file.source })) {
        result.push({ file, block });
      }
    }
  }

  return result;
}
