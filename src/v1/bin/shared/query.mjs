#!/usr/bin/env node
/**
 * @fileoverview The query language shared by every binary in `src/v1/bin`.
 *
 * A query is a plain object where every field is optional and the fields are
 * combined with `AND`. It is built from the command line by
 * {@link parseQueryArgs} and applied to a {@link QuerySubject} by
 * {@link matchesQuery}:
 *
 * ```js
 * const query = parseQueryArgs(argv);
 * const hits = subjects.filter((subject) => matchesQuery(subject, query));
 * ```
 *
 * The subject is deliberately dumb — a flat description of "a thing that has a
 * name, a kind and a place in the tree". `tiny-jsdoc` builds one per JSDoc
 * block, `tiny-trace-usage` one per declaration, and neither has to know about
 * the other.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/**
 * @typedef {Object} QuerySubject
 * @property {string} [name] Name of the declaration.
 * @property {string} [kind] Most specific kind, e.g. `function`.
 * @property {string[]} [kinds] Every kind that applies, most specific first.
 * @property {string} [file] Absolute path, used by the `file` filter.
 * @property {number} [line] 1-based line of the declaration.
 * @property {string[]} [modifiers] `export`, `async`, `static`, ...
 * @property {string[]} [scope] Names of the enclosing declarations, outermost first.
 * @property {number} [depth] Number of enclosing declarations.
 * @property {string} [text] Raw source, used by `text` and `regex`.
 * @property {boolean} [hasJsdoc] `true` when the declaration has a JSDoc block.
 * @property {string} [description] Description of the JSDoc block, without the tags.
 * @property {Array<{ tag: string, description: string }>} [tags] Tags of the block.
 */

/**
 * @typedef {Object} Query
 * @property {string} [text] Free text, case insensitive.
 * @property {string} [regex] Regular expression over `text`.
 * @property {string} [file] Substring matched against the file path.
 * @property {string[]} [kind] At least one of these kinds.
 * @property {string[]} [allKinds] Every one of these kinds.
 * @property {string[]} [notKind] None of these kinds.
 * @property {string[]} [in] Name of an enclosing declaration.
 * @property {number} [depth] Exact number of enclosing declarations.
 * @property {number} [minDepth] Minimum number of enclosing declarations.
 * @property {number} [maxDepth] Maximum number of enclosing declarations.
 * @property {string[]} [modifier] Every one of these modifiers.
 * @property {string} [name] Substring or `/regex/` matched against the name.
 * @property {boolean} [topLevel] The subject must (or must not) be at the top level.
 * @property {boolean} [nested] The subject must (or must not) be nested.
 * @property {number} [line] Only the subject on this line.
 * @property {boolean} [caseSensitive] Free text is case sensitive.
 * @property {boolean} [hasJsdoc] The declaration must (or must not) have a JSDoc block.
 * @property {boolean} [hasDescription] The block must (or must not) have a description.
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
 * Aliases accepted by `--kind`, so a query can use the name it thinks in.
 * @since — v1.30.6
 */
export const KIND_ALIASES = Object.freeze(
  new Map([
    ['fn', 'function'],
    ['func', 'function'],
    ['funcs', 'function'],
    ['functions', 'function'],
    ['methods', 'method'],
    ['ctor', 'constructor'],
    ['getter', 'get'],
    ['setter', 'set'],
    ['prop', 'field'],
    ['property', 'field'],
    ['properties', 'field'],
    ['fields', 'field'],
    ['staticblock', 'static'],
    ['static-block', 'static'],
    ['constant', 'const'],
    ['constants', 'const'],
    ['types', 'typedef'],
    ['type', 'typedef'],
    ['classes', 'class'],
    ['anys', 'unknown'],
  ]),
);

/**
 * Normalises a user supplied kind, following {@link KIND_ALIASES}.
 *
 * @param {string} kind - Kind used by `normalizeKind`.
 * @returns {string} - Canonical declaration kind.
 * @since — v1.30.6
 */
export function normalizeKind(kind) {
  const value = String(kind ?? '')
    .trim()
    .toLowerCase();
  if (!value) return '';
  return KIND_ALIASES.get(value) ?? value;
}

/**
 * Normalises a list of user supplied kinds, dropping the empty entries.
 *
 * @param {string[]|undefined} kinds - Kinds used by `normalizeKinds`.
 * @returns {string[]} - Canonical declaration kinds.
 * @since — v1.30.6
 */
export function normalizeKinds(kinds) {
  if (!kinds) return [];
  return kinds.map((kind) => normalizeKind(kind)).filter(Boolean);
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
 * @since — v1.30.6
 */
export function matchesName(name, pattern) {
  if (!pattern) return true;

  const regex = String(pattern).match(/^\/(.*)\/([a-z]*)$/);
  if (regex) {
    try {
      return new RegExp(regex[1], regex[2] || 'i').test(name);
    } catch {
      return false;
    }
  }

  return String(name).toLowerCase().includes(String(pattern).toLowerCase());
}

/**
 * Parses a numeric range used by the length filters.
 *
 * The syntax is the one people already type in a search box:
 *
 * ```text
 * 10        exactly 10
 * 10..20    between 10 and 20, inclusive
 * >=10      at least 10
 * >10       more than 10
 * <=20      at most 20
 * <20       less than 20
 * 10..      10 or more
 * ..20      20 or less
 * ```
 *
 * @param {string} value - Length constraint to parse.
 * @returns {((length: number) => boolean) | null} `null` when the range is invalid.
 * @since — v1.30.7
 */
export function parseLengthRange(value) {
  const text = String(value ?? '')
    .trim()
    .replace(/\s+/g, '');
  if (!text) return null;

  const comparison = text.match(/^(>=|<=|>|<|=)?(\d+)$/);
  if (comparison) {
    const [, operator = '=', raw] = comparison;
    const limit = Number(raw);
    if (operator === '>=') return (length) => length >= limit;
    if (operator === '<=') return (length) => length <= limit;
    if (operator === '>') return (length) => length > limit;
    if (operator === '<') return (length) => length < limit;
    return (length) => length === limit;
  }

  const between = text.match(/^(\d*)\.\.(\d*)$/);
  if (between) {
    const min = between[1] === '' ? null : Number(between[1]);
    const max = between[2] === '' ? null : Number(between[2]);
    if (min === null && max === null) return null;
    return (length) => (min === null || length >= min) && (max === null || length <= max);
  }

  return null;
}

/**
 * `true` when the query has no constraint at all.
 *
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {boolean} - `true` when the query has no constraint at all.
 * @since — v1.30.6
 */
export function isEmptyQuery(query) {
  return Object.values(query).every(
    (value) => value === undefined || (Array.isArray(value) && value.length === 0),
  );
}

/**
 * Tests a subject against a query.
 *
 * Every field is optional and the fields are combined with `AND`. A field the
 * subject cannot answer (for example `text` on a subject without source) is
 * skipped instead of failing, so the same query can drive commands that expose
 * different amounts of information.
 *
 * @param {QuerySubject} subject - Subject used by `matchesQuery`.
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {boolean} - Whether the subject matches the query.
 * @since — v1.30.6
 */
export function matchesQuery(subject, query) {
  const kinds = (subject.kinds ?? [subject.kind ?? 'unknown']).map((kind) =>
    String(kind).toLowerCase(),
  );

  if (query.file) {
    if (
      !String(subject.file ?? '')
        .toLowerCase()
        .includes(query.file.toLowerCase())
    )
      return false;
  }

  if (query.line !== undefined && query.line !== null) {
    if (subject.line !== query.line) return false;
  }

  if (query.kind && query.kind.length > 0) {
    const wanted = normalizeKinds(query.kind);
    if (!wanted.some((kind) => kinds.includes(kind))) return false;
  }

  if (query.allKinds && query.allKinds.length > 0) {
    const wanted = normalizeKinds(query.allKinds);
    if (!wanted.every((kind) => kinds.includes(kind))) return false;
  }

  if (query.notKind && query.notKind.length > 0) {
    const unwanted = normalizeKinds(query.notKind);
    if (unwanted.some((kind) => kinds.includes(kind))) return false;
  }

  if (query.name && !matchesName(subject.name ?? '', query.name)) return false;

  if (query.modifier && query.modifier.length > 0) {
    const modifiers = (subject.modifiers ?? []).map((entry) => entry.toLowerCase());
    const wanted = query.modifier.map((entry) => entry.toLowerCase());
    if (!wanted.every((entry) => modifiers.includes(entry))) return false;
  }

  if (query.in && query.in.length > 0) {
    const scope = (subject.scope ?? []).map((entry) => entry.toLowerCase());
    const hit = query.in.some((entry) => {
      const needle = entry.toLowerCase();
      return scope.some((name) => name === needle || name.includes(needle));
    });
    if (!hit) return false;
  }

  const depth = subject.depth ?? (subject.scope ? subject.scope.length : 0);

  if (query.depth !== undefined && depth !== query.depth) return false;
  if (query.minDepth !== undefined && depth < query.minDepth) return false;
  if (query.maxDepth !== undefined && depth > query.maxDepth) return false;
  if (query.topLevel === true && depth !== 0) return false;
  if (query.topLevel === false && depth === 0) return false;
  if (query.nested === true && depth === 0) return false;
  if (query.nested === false && depth > 0) return false;

  if (query.regex) {
    if (subject.text === undefined) return false;
    try {
      if (!new RegExp(query.regex, query.caseSensitive ? '' : 'i').test(subject.text)) return false;
    } catch {
      return false;
    }
  }

  if (query.text) {
    if (subject.text === undefined) return false;
    const haystack = query.caseSensitive ? subject.text : subject.text.toLowerCase();
    const needle = query.caseSensitive ? query.text : query.text.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }

  // -- Tag count and tag presence -----------------------------------------
  //
  // `tags` is optional so a subject that has no JSDoc concept at all (a
  // command that only knows about declarations) is never filtered out by a
  // tag constraint it cannot answer.
  if (query.minTags !== undefined || query.maxTags !== undefined) {
    const count = (subject.tags ?? []).length;
    if (query.minTags !== undefined && count < query.minTags) return false;
    if (query.maxTags !== undefined && count > query.maxTags) return false;
  }

  if (query.hasTag && query.hasTag.length > 0) {
    const present = new Set((subject.tags ?? []).map((tag) => String(tag.tag).toLowerCase()));
    for (const name of query.hasTag) {
      if (!present.has(name.toLowerCase())) return false;
    }
  }

  if (query.lacksTag && query.lacksTag.length > 0) {
    const present = new Set((subject.tags ?? []).map((tag) => String(tag.tag).toLowerCase()));
    for (const name of query.lacksTag) {
      if (present.has(name.toLowerCase())) return false;
    }
  }

  // -- JSDoc presence and description -------------------------------------
  //
  // `hasJsdoc` and `hasDescription` are tri-state on purpose: `undefined` means
  // "do not care", `true`/`false` is the answer the subject must give. A
  // subject that does not expose the field at all (a command that has no JSDoc
  // concept) is never filtered out by these flags.
  if (query.hasJsdoc !== undefined && subject.hasJsdoc !== undefined) {
    if (subject.hasJsdoc !== query.hasJsdoc) return false;
  }

  const description = subject.description ?? '';

  // A subject without a JSDoc block has no description either, so
  // `--has-description` drops it and `--no-description` keeps it.
  if (query.hasDescription !== undefined) {
    if (Boolean(description.trim()) !== query.hasDescription) return false;
  }

  if (query.descriptionLength) {
    const range = parseLengthRange(query.descriptionLength);
    if (!range || !range(description.trim().length)) return false;
  }

  // -- Per-tag description ------------------------------------------------
  //
  // `--tag-has-description since` keeps the blocks where `@since` exists *and*
  // carries a description; `--tag-no-description` is the opposite. A tag that is
  // not present never matches either of them, so the two flags can be combined
  // with `--tag` to say "has the tag, and it is documented".
  if (query.tagHasDescription && query.tagHasDescription.length > 0) {
    const tags = subject.tags ?? [];
    for (const name of query.tagHasDescription) {
      const wanted = name.toLowerCase();
      const hit = tags.some(
        (tag) => tag.tag.toLowerCase() === wanted && String(tag.description ?? '').trim() !== '',
      );
      if (!hit) return false;
    }
  }

  if (query.tagNoDescription && query.tagNoDescription.length > 0) {
    const tags = subject.tags ?? [];
    for (const name of query.tagNoDescription) {
      const wanted = name.toLowerCase();
      const hit = tags.some(
        (tag) => tag.tag.toLowerCase() === wanted && String(tag.description ?? '').trim() === '',
      );
      if (!hit) return false;
    }
  }

  if (query.tagDescriptionLength && query.tagDescriptionLength.length > 0) {
    const tags = subject.tags ?? [];
    for (const entry of query.tagDescriptionLength) {
      const index = entry.indexOf('=');
      if (index === -1) return false;

      const wanted = entry.slice(0, index).trim().toLowerCase();
      const range = parseLengthRange(entry.slice(index + 1));
      if (!range) return false;

      const hit = tags.some(
        (tag) =>
          tag.tag.toLowerCase() === wanted && range(String(tag.description ?? '').trim().length),
      );
      if (!hit) return false;
    }
  }

  return true;
}

/**
 * Filters a list of subjects, keeping only the ones that match.
 *
 * @template {QuerySubject} T - Generic value type accepted by `filterQuery`.
 * @param {T[]} subjects - Subjects used by `filterQuery`.
 * @param {Query} query - Selection criteria for matching declarations.
 * @returns {T[]} - Selection criteria derived from the arguments.
 * @since — v1.30.6
 */
export function filterQuery(subjects, query) {
  return subjects.filter((subject) => matchesQuery(subject, query));
}
