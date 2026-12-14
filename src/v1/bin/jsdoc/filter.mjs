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
 * @version 2.0.0
 */

import {
  classifyDeclarationKinds,
  classifyLineKinds,
  declarationModifiers,
  declarationName,
  kindFromTags,
  normalizeKind,
  readDeclaration,
} from './declaration.mjs';
import { tagValue, tagsOf } from './parser.mjs';
import {
  matchesName as sharedMatchesName,
  normalizeKinds as sharedNormalizeKinds,
  parseLengthRange,
} from '../shared/query.mjs';
import { getScopeIndex } from './scope.mjs';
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
 * @property {string[]} [allKinds] The block must have every one of these kinds.
 * @property {string[]} [notKind] The block must have none of these kinds.
 * @property {string[]} [in] Name of an enclosing class, function or object.
 * @property {number} [depth] Exact number of enclosing named scopes.
 * @property {number} [minDepth] Minimum number of enclosing named scopes.
 * @property {number} [maxDepth] Maximum number of enclosing named scopes.
 * @property {string[]} [modifier] The declaration must carry every one of these modifiers.
 * @property {string} [name] Substring or `/regex/` matched against the declared name.
 * @property {boolean} [topLevel] The block must (or must not) be at the top level.
 * @property {boolean} [nested] The block must (or must not) be inside another declaration.
 * @property {number} [line] Only the block that contains this 1-based line.
 * @property {boolean} [caseSensitive] Free text is case sensitive.
 * @property {boolean} [hasJsdoc] The declaration must (or must not) have a block.
 * @property {string[]} [tagHasDescription] Every tag must exist and have a description.
 * @property {string[]} [tagNoDescription] Every tag must exist and have no description.
 * @property {string} [descriptionLength] Range over the description length.
 * @property {string[]} [tagDescriptionLength] `tag=range` over a tag description length.
 * @property {number} [minTags] The block must have at least this many tags.
 * @property {number} [maxTags] The block must have at most this many tags.
 * @property {string[]} [hasTag] Every one of these tags must be present.
 * @property {string[]} [lacksTag] None of these tags may be present.
 */

/**
 * `true` when the query has no constraint at all.
 *
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {boolean} - `true` when the query has no constraint at all.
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} [source] Full source of the file the block belongs to.
 * @returns {string[]} - Every kind that applies to the declaration a block documents.
 * @since — v1.30.6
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} [source] Full source of the file the block belongs to.
 * @returns {string} - The most specific kind of the declaration a block documents.
 * @since — v1.30.6
 */
export function kindOf(block, source) {
  return kindsOf(block, source)[0];
}

/**
 * Returns the name of the declaration a block documents.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} [source] - Source text to inspect.
 * @returns {string} - The name of the declaration a block documents.
 * @since — v1.30.6
 */
export function nameOf(block, source) {
  const named = block.tags.find((tag) => /^(typedef|callback)$/i.test(tag.tag) && tag.name);
  if (named) return named.name;
  if (!source) return '';
  return declarationName(readDeclaration(source, block.end).text);
}

/**
 * Returns the chain of declarations that enclose a block.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {string} [source] - Source text to inspect.
 * @returns {Array<{ type: string, name: string }>} - The chain of declarations that enclose a block.
 * @since — v1.30.6
 */
export function scopeOf(block, source) {
  if (!source) return [];
  return getScopeIndex(source)
    .named(block.start)
    .map((frame) => ({ type: frame.type, name: frame.name }));
}

/**
 * Parses `--tag name=value` and `--tag name` into a list of pairs.
 *
 * @param {string[]} values - Values used by `parseTagFilters`.
 * @returns {Array<{ tag: string, value: string | null }>} - Selection rules for JSDoc tags.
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
 * Normalises a list of user supplied kinds, dropping the empty entries.
 *
 * @param {string[]|undefined} kinds - Kinds used by `normalizeKinds`.
 * @returns {string[]} - Canonical declaration kinds.
 * @since — v1.30.6
 */
export function normalizeKinds(kinds) {
  return sharedNormalizeKinds(kinds);
}

/**
 * Tests a name against a `--name` pattern.
 *
 * A value wrapped in slashes is a regular expression, anything else is a case
 * insensitive substring.
 *
 * @param {string} name - Declaration name to match against the filter.
 * @param {string} pattern - Pattern for `matchesName`.
 * @returns {boolean} - Whether the name matches the supplied pattern.
 */
function matchesName(name, pattern) {
  return sharedMatchesName(name, pattern);
}

/**
 * Tests a block against a query.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {Query} query - Selection criteria for matching declarations.
 * @param {{ file?: string, source?: string }} [context] - Source location used to evaluate file filters.
 * @returns {boolean} - Whether the supplied criteria match.
 * @since — v1.30.3
 */
export function matches(block, query, context = {}) {
  const file = context.file || '';

  if (query.file && !file.toLowerCase().includes(query.file.toLowerCase())) return false;

  // `--line` targets a single block: the one whose range contains the line.
  if (query.line !== undefined && query.line !== null) {
    if (query.line < block.startLine || query.line > block.endLine) return false;
  }

  const wantsKind =
    (query.kind && query.kind.length > 0) ||
    (query.allKinds && query.allKinds.length > 0) ||
    (query.notKind && query.notKind.length > 0);
  const wantsScope =
    (query.in && query.in.length > 0) ||
    query.depth !== undefined ||
    query.minDepth !== undefined ||
    query.maxDepth !== undefined ||
    query.topLevel !== undefined ||
    query.nested !== undefined;
  const wantsName = Boolean(query.name);
  const wantsModifier = Boolean(query.modifier && query.modifier.length > 0);

  // The declaration is only read once, and only when a filter needs it.
  let kinds = null;
  const getKinds = () => {
    if (kinds === null) kinds = kindsOf(block, context.source).map((entry) => entry.toLowerCase());
    return kinds;
  };

  if (query.kind && query.kind.length > 0) {
    const wanted = normalizeKinds(query.kind);
    const actual = getKinds();
    if (!wanted.some((entry) => actual.includes(entry))) return false;
  }

  if (query.allKinds && query.allKinds.length > 0) {
    const wanted = normalizeKinds(query.allKinds);
    const actual = getKinds();
    if (!wanted.every((entry) => actual.includes(entry))) return false;
  }

  if (query.notKind && query.notKind.length > 0) {
    const unwanted = normalizeKinds(query.notKind);
    const actual = getKinds();
    if (unwanted.some((entry) => actual.includes(entry))) return false;
  }

  if (wantsScope || wantsName || wantsModifier) {
    if (!context.source) return false;
    const scope = scopeOf(block, context.source);
    const depth = scope.length;

    if (query.in && query.in.length > 0) {
      const names = scope.map((frame) => frame.name.toLowerCase());
      const hit = query.in.some((entry) => {
        const needle = entry.toLowerCase();
        return names.some((name) => name === needle || name.includes(needle));
      });
      if (!hit) return false;
    }

    if (query.depth !== undefined && depth !== query.depth) return false;
    if (query.minDepth !== undefined && depth < query.minDepth) return false;
    if (query.maxDepth !== undefined && depth > query.maxDepth) return false;
    if (query.topLevel === true && depth !== 0) return false;
    if (query.topLevel === false && depth === 0) return false;
    if (query.nested === true && depth === 0) return false;
    if (query.nested === false && depth > 0) return false;

    if (wantsName || wantsModifier) {
      const { text } = readDeclaration(context.source, block.end);
      if (wantsName && !matchesName(nameOf(block, context.source), query.name)) return false;

      if (wantsModifier) {
        const modifiers = declarationModifiers(text);
        const wanted = query.modifier.map((entry) => entry.toLowerCase());
        if (!wanted.every((entry) => modifiers.includes(entry))) return false;
      }
    }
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

  // -- Tag count and tag presence -----------------------------------------
  if (query.minTags !== undefined && block.tags.length < query.minTags) return false;
  if (query.maxTags !== undefined && block.tags.length > query.maxTags) return false;

  if (query.hasTag && query.hasTag.length > 0) {
    const present = new Set(block.tags.map((tag) => tag.tag.toLowerCase()));
    if (!query.hasTag.every((name) => present.has(name.toLowerCase()))) return false;
  }

  if (query.lacksTag && query.lacksTag.length > 0) {
    const present = new Set(block.tags.map((tag) => tag.tag.toLowerCase()));
    if (query.lacksTag.some((name) => present.has(name.toLowerCase()))) return false;
  }

  // -- JSDoc presence and description -------------------------------------
  //
  // A block always exists here (this is the JSDoc manager), so `--no-jsdoc`
  // never matches and `--has-jsdoc` is a no-op. Both are still honoured so the
  // same command line can drive every binary.
  if (query.hasJsdoc === false) return false;

  const description = block.description ?? '';

  if (query.hasDescription === true && !description.trim()) return false;
  if (query.hasDescription === false && description.trim()) return false;

  if (query.descriptionLength) {
    const range = parseLengthRange(query.descriptionLength);
    if (!range || !range(description.trim().length)) return false;
  }

  // -- Per-tag description ------------------------------------------------
  if (query.tagHasDescription && query.tagHasDescription.length > 0) {
    for (const name of query.tagHasDescription) {
      const tags = tagsOf(block, name);
      if (!tags.some((tag) => String(tag.description ?? '').trim() !== '')) return false;
    }
  }

  if (query.tagNoDescription && query.tagNoDescription.length > 0) {
    for (const name of query.tagNoDescription) {
      const tags = tagsOf(block, name);
      if (!tags.some((tag) => String(tag.description ?? '').trim() === '')) return false;
    }
  }

  if (query.tagDescriptionLength && query.tagDescriptionLength.length > 0) {
    for (const entry of query.tagDescriptionLength) {
      const index = entry.indexOf('=');
      if (index === -1) return false;

      const name = entry.slice(0, index).trim();
      const range = parseLengthRange(entry.slice(index + 1));
      if (!range) return false;

      const tags = tagsOf(block, name);
      if (!tags.some((tag) => range(String(tag.description ?? '').trim().length))) return false;
    }
  }

  return true;
}

/**
 * Tests a bare declaration (not a JSDoc block) against a query.
 *
 * `coverage` and `templates` work on declarations, not on blocks, so they need
 * the same vocabulary without a `JsdocBlock` to read from. Every filter that
 * only makes sense for a block (`--tag`, `--since`, `--text`, ...) is ignored,
 * which lets the same command line drive every command.
 *
 * @param {import('./coverage.mjs').Declaration} declaration - Declaration used by `matchesDeclaration`.
 * @param {Query} query - Selection criteria for matching declarations.
 * @param {{ file?: string }} [context] - Source location used to evaluate file filters.
 * @returns {boolean} - Whether the declaration satisfies the filters.
 * @since — v1.30.6
 */
export function matchesDeclaration(declaration, query, context = {}) {
  const file = context.file || '';

  if (query.file && !file.toLowerCase().includes(query.file.toLowerCase())) return false;

  if (query.line !== undefined && query.line !== null) {
    if (query.line !== declaration.line) return false;
  }

  if (query.hasJsdoc !== undefined && query.hasJsdoc !== declaration.documented) return false;
  const kinds = [String(declaration.kind || 'unknown').toLowerCase()];

  if (declaration.text && ['const', 'let', 'var'].includes(declaration.kind)) {
    kinds.push(...classifyLineKinds(declaration.text));
  }
  if (query.kind && query.kind.length > 0) {
    const wanted = normalizeKinds(query.kind);
    if (!wanted.some((entry) => kinds.includes(entry))) return false;
  }

  if (query.allKinds && query.allKinds.length > 0) {
    const wanted = normalizeKinds(query.allKinds);
    if (!wanted.every((entry) => kinds.includes(entry))) return false;
  }

  if (query.notKind && query.notKind.length > 0) {
    const unwanted = normalizeKinds(query.notKind);
    if (unwanted.some((entry) => kinds.includes(entry))) return false;
  }

  if (query.name && !matchesName(declaration.name || '', query.name)) return false;

  if (query.in && query.in.length > 0) {
    const owner = String(declaration.parent || '').toLowerCase();
    const hit = query.in.some((entry) => {
      const needle = entry.toLowerCase();
      return owner !== '' && (owner === needle || owner.includes(needle));
    });
    if (!hit) return false;
  }

  if (query.modifier && query.modifier.length > 0) {
    const modifiers = (declaration.modifiers || []).map((entry) => entry.toLowerCase());
    const wanted = query.modifier.map((entry) => entry.toLowerCase());
    if (!wanted.every((entry) => modifiers.includes(entry))) return false;
  }

  const depth = declaration.depth || 0;
  if (query.depth !== undefined && depth !== query.depth) return false;
  if (query.minDepth !== undefined && depth < query.minDepth) return false;
  if (query.maxDepth !== undefined && depth > query.maxDepth) return false;
  if (query.topLevel === true && depth !== 0) return false;
  if (query.topLevel === false && depth === 0) return false;
  if (query.nested === true && depth === 0) return false;
  if (query.nested === false && depth > 0) return false;

  return true;
}

/**
 * Filters a list of declarations, keeping only the ones that match.
 *
 * @param {Array<{ file: string, declaration: import('./coverage.mjs').Declaration }>} entries - Entries used by `filterDeclarations`.
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {Array<{ file: string, declaration: import('./coverage.mjs').Declaration }>} - Declarations matching the selection criteria.
 * @since — v1.30.6
 */
export function filterDeclarations(entries, query) {
  return entries.filter((entry) =>
    matchesDeclaration(entry.declaration, query, { file: entry.file }),
  );
}

/**
 * Filters a list of parsed files, keeping only the blocks that match.
 *
 * @param {import('./parser.mjs').ParsedFile[]} files - Files used by `filterFiles`.
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {Array<{ file: import('./parser.mjs').ParsedFile, block: import('./parser.mjs').JsdocBlock }>} - Files remaining after applying the filters.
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
