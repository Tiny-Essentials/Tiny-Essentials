import { all, catalogData } from './_/emoji.mjs';

/**
 * @typedef {keyof typeof all} EmojiStatus
 * @typedef {boolean | 'all' | 'strict' | 'text' | EmojiStatus | readonly EmojiStatus[]} EmojiSelection
 */

/** @type {Map<number, string>} */
const cache = new Map();
const statuses = /** @type {EmojiStatus[]} */ (Object.keys(all));

/**
 * Resolve a shared qualification filter.
 * @param {EmojiSelection} selection Preset or statuses.
 * @returns {number} Selected status bits.
 */
function selectionMask(selection) {
  const selected =
    selection === false || selection === 'all'
      ? statuses
      : selection === true || selection === 'strict'
        ? statuses.slice(0, 1)
        : selection === 'text'
          ? statuses.slice(0, 3)
          : [selection].flat();
  let mask = 0;
  for (const status of selected) {
    const index = statuses.indexOf(status);
    if (index < 0) throw new RangeError('Unknown emoji status: ' + status);
    mask |= 1 << index;
  }
  return mask;
}

/**
 * Merge selected lists longest first so shorter prefixes cannot split a sequence.
 * @param {EmojiSelection} selection Matching preset or Unicode statuses.
 * @returns {string} Unicode regular expression source.
 */
function source(selection) {
  const mask = selectionMask(selection);
  if (!mask) return '(?!)';
  const cached = cache.get(mask);
  if (cached) return cached;
  const branches = statuses.flatMap((status, i) =>
    mask & (1 << i) ? Object.entries(all[status]) : [],
  );
  branches.sort(([a], [b]) => Number(b) - Number(a));
  const pattern = '(?:' + branches.map(([, value]) => value).join('|') + ')';
  cache.set(mask, pattern);
  return pattern;
}

/**
 * Global Unicode Emoji 17.0 search, including variants and components.
 * @since — v1.30.12
 */
export const EMOJI_REGEX = new RegExp(source(false), 'gu');

/**
 * Global Unicode Emoji 17.0 search restricted to fully qualified sequences.
 * @since — v1.30.12
 */
export const FULLY_QUALIFIED_EMOJI_REGEX = new RegExp(source(true), 'gu');

/**
 * Create an independent global search expression.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {RegExp} A fresh Unicode expression.
 * @since — v1.30.12
 */
export function findEmojiRegex(selection = false) {
  return new RegExp(source(selection), 'gu');
}

/**
 * Create a validator for exactly one emoji.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {RegExp} A non-global Unicode expression.
 * @since — v1.30.12
 */
export function emojiRegex(selection = false) {
  return new RegExp('^' + source(selection) + '$', 'u');
}

/**
 * Test whether the entire string is one emoji.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {boolean} Whether the input is a single emoji.
 * @since — v1.30.12
 */
export function isValidEmoji(text, selection = false) {
  return emojiRegex(selection).test(text);
}

/**
 * Extract emoji in source order, preserving repetitions.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {string[]} Matched sequences.
 * @since — v1.30.12
 */
export function extractEmojis(text, selection = false) {
  return text.match(findEmojiRegex(selection)) ?? [];
}

/**
 * Parse emoji with UTF-16 offsets and numeric Unicode code points.
 * @param {string} text Input string.
 * @param {EmojiSelection} [selection=false] Preset, status or list of statuses.
 * @returns {{emoji:string, start:number, end:number, codePoints:number[]}[]} Matches with exclusive ends.
 * @since — v1.30.12
 */
export function parseEmojis(text, selection = false) {
  return Array.from(text.matchAll(findEmojiRegex(selection)), (match) => ({
    emoji: match[0],
    start: match.index,
    end: match.index + match[0].length,
    codePoints: Array.from(match[0], (char) => char.codePointAt(0) ?? 0),
  }));
}

/**
 * @typedef {object} EmojiSearchOptions
 * @property {string | readonly string[]} [group] Exact Unicode group names, ignoring case.
 * @property {string | readonly string[]} [subgroup] Exact subgroup names, ignoring case.
 * @property {EmojiSelection} [selection='all'] Qualification filter.
 * @property {string | readonly string[]} [name] Exact English emoji names, ignoring case.
 * @property {string} [query] Name fragment, exact category, literal emoji or hexadecimal sequence.
 * @property {number | readonly number[]} [codePoints] Exact Unicode scalar or complete sequence.
 * @property {number} [maxTypos=0] Maximum edits per name or text query. Zero disables fuzzy matching.
 * @property {number} [maxNameTypos=maxTypos] Edits per complete name.
 * @property {number} [maxQueryTypos=maxTypos] Edits in a name fragment.
 * @property {number} [maxGroupTypos=0] Edits per group name in group or query.
 * @property {number} [maxSubgroupTypos=0] Edits per subgroup name in subgroup or query.
 * @property {number} [maxEmojiTypos=0] Unicode scalar edits in literal emoji queries.
 * @property {number} [maxHexTypos=0] Hex digit edits in hexadecimal queries.
 * @property {number} [maxCodePointTypos=0] Hex digit edits for numeric codePoints.
 * @property {number} [page=1] One-based page. Pages after the first require pageSize.
 * @property {number} [pageSize] Positive number of entries per page. Omit for all matches.
 */

/**
 * @typedef {object} EmojiRecord
 * @property {string} emoji Literal sequence.
 * @property {string} name English Unicode name.
 * @property {string} version Emoji version without the E prefix.
 * @property {EmojiStatus} status Qualification.
 * @property {string} group Unicode group.
 * @property {string} subgroup Unicode subgroup.
 * @property {number[]} codePoints Unicode scalar values in sequence order.
 */

/** @type {Record<string, Record<string, EmojiRow[]>> | undefined} */
let catalog;

/** @returns {NonNullable<typeof catalog>} Lazily decoded Unicode data. */
function getCatalog() {
  return (catalog ??= JSON.parse(catalogData));
}

/**
 * List Unicode groups with their subgroups in display order.
 * @returns {{group:string, subgroups:string[]}[]} Fresh category names for menus and filters.
 * @since — v1.30.14
 */
export function listEmojiGroups() {
  return Object.entries(getCatalog()).map(([group, children]) => ({
    group,
    subgroups: Object.keys(children),
  }));
}

/**
 * @param {string | readonly string[] | undefined} values Name or category filter.
 * @returns {Set<string> | undefined} Normalized names.
 */
function normalizedNames(values) {
  return values === undefined
    ? undefined
    : new Set([values].flat().map((value) => value.trim().toLowerCase()));
}

/**
 * @typedef {[string, string, string, number]} EmojiRow
 * @typedef {{group:string, subgroup:string, row:EmojiRow}} CatalogHit
 */

/** @type {Map<string, CatalogHit> | undefined} */
let lookup;

/**
 * Index complete sequences only when an exact lookup is requested.
 * @param {string} emoji Literal sequence.
 * @returns {CatalogHit | undefined} Matching catalog row and category path.
 */
function lookupEmoji(emoji) {
  if (!lookup) {
    lookup = new Map();
    for (const [group, children] of Object.entries(getCatalog())) {
      for (const [subgroup, rows] of Object.entries(children)) {
        for (const row of rows) lookup.set(row[0], { group, subgroup, row });
      }
    }
  }
  return lookup.get(emoji);
}

/**
 * @param {readonly number[]} points Complete Unicode sequence.
 * @returns {string} Literal sequence or an empty string for invalid input.
 */
function decodePoints(points) {
  if (
    !points.every(
      (cp) => Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff),
    )
  )
    return '';
  return points.map((cp) => String.fromCodePoint(cp)).join('');
}

/**
 * Compare a complete name or a substring using optimal string alignment distance.
 * A free prefix and the best final column allow partial queries to start anywhere.
 * @param {string | string[]} name Catalog text or Unicode scalars.
 * @param {string | string[]} term Normalized text or Unicode scalars.
 * @param {number} limit Maximum insertions, deletions, replacements or adjacent swaps.
 * @param {boolean} partial Whether to match a fragment.
 * @returns {boolean} Whether the edit distance is within the limit.
 */
function matchesWithTypos(name, term, limit, partial) {
  if (
    !term.length ||
    !limit ||
    term.length > name.length + limit ||
    (!partial && name.length > term.length + limit)
  )
    return false;
  const width = name.length + 1;
  let older = new Array(width);
  let previous = Array.from({ length: width }, (_, j) => (partial ? 0 : j));
  let current = new Array(width);
  for (let i = 1; i <= term.length; i++) {
    current[0] = i;
    let best = i;
    for (let j = 1; j < width; j++) {
      let edits = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + Number(term[i - 1] !== name[j - 1]),
      );
      if (i > 1 && j > 1 && term[i - 1] === name[j - 2] && term[i - 2] === name[j - 1])
        edits = Math.min(edits, older[j - 2] + 1);
      current[j] = edits;
      best = Math.min(best, edits);
    }
    if (best > limit) return false;
    [older, previous, current] = [previous, current, older];
  }
  return partial || previous[name.length] <= limit;
}

/**
 * @param {Set<string> | undefined} terms Normalized filter values.
 * @param {string} value Catalog label.
 * @param {number} limit Allowed edits.
 * @returns {boolean} Whether any selected label matches.
 */
function matchesLabel(terms, value, limit) {
  if (!terms) return true;
  const label = value.toLowerCase();
  if (terms.has(label)) return true;
  if (limit)
    for (const term of terms) {
      if (matchesWithTypos(label, term, limit, false)) return true;
    }
  return false;
}

/**
 * @param {string} sequence Decoded Unicode sequence.
 * @returns {string} Canonical space-separated hexadecimal values.
 */
function hexSequence(sequence) {
  return Array.from(sequence, (char) =>
    (char.codePointAt(0) ?? 0).toString(16).padStart(4, '0'),
  ).join(' ');
}

/**
 * Search Unicode Emoji 17.0 in CLDR order. Filters intersect across fields.
 * @param {EmojiSearchOptions} [options] Category, query, qualification and pagination filters.
 * @returns {{items: EmojiRecord[], total:number, page:number, pageSize:number, totalPages:number}} Matches and page counts.
 * @throws {RangeError} For invalid pagination, qualification or typo tolerance.
 * @since — v1.30.14
 */
export function searchEmojis(options = {}) {
  const {
    page = 1,
    pageSize,
    selection = 'all',
    maxTypos = 0,
    maxNameTypos = maxTypos,
    maxQueryTypos = maxTypos,
    maxGroupTypos = 0,
    maxSubgroupTypos = 0,
    maxEmojiTypos = 0,
    maxHexTypos = 0,
    maxCodePointTypos = 0,
  } = options;
  for (const [key, limit] of Object.entries({
    maxTypos,
    maxNameTypos,
    maxQueryTypos,
    maxGroupTypos,
    maxSubgroupTypos,
    maxEmojiTypos,
    maxHexTypos,
    maxCodePointTypos,
  })) {
    if (!Number.isSafeInteger(limit) || limit < 0)
      throw new RangeError(key + ' must be a non-negative safe integer.');
  }
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    (pageSize === undefined ? page !== 1 : !Number.isSafeInteger(pageSize) || pageSize < 1)
  )
    throw new RangeError(
      'Use positive integer page and pageSize values. Pages after 1 require pageSize.',
    );
  const names = normalizedNames(options.name);
  const groups = normalizedNames(options.group);
  const subgroups = normalizedNames(options.subgroup);
  const mask = selectionMask(selection);
  const input = options.query?.trim() ?? '';
  const query = input.toLowerCase();
  const exact =
    options.codePoints === undefined ? undefined : decodePoints([options.codePoints].flat());
  const hex = /^(?:u\+|0x)?[a-f\d]{4,6}(?:\s+(?:u\+|0x)?[a-f\d]{4,6})*$/.test(query);
  const literal = hex
    ? decodePoints(
        query.split(/\s+/).map((value) => parseInt(value.replace(/^(?:u\+|0x)/, ''), 16)),
      )
    : input;
  // A word such as "face" can be hexadecimal without identifying an emoji.
  const hit = literal ? lookupEmoji(literal) : undefined;
  const hexQuery = hex && (hit || /\d/.test(query));
  const emojiQuery =
    !hexQuery &&
    (hit ||
      (maxEmojiTypos &&
        /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u20e3]/u.test(input)));
  const textQuery = query && !hexQuery && !emojiQuery;
  const queryLimit = hexQuery ? maxHexTypos : maxEmojiTypos;
  const exactQuery = (hexQuery || emojiQuery) && !queryLimit;
  const exactPoints = exact !== undefined && !maxCodePointTypos;
  const target = exactPoints ? lookupEmoji(exact) : exactQuery ? hit : undefined;
  const candidates = target
    ? { [target.group]: { [target.subgroup]: [target.row] } }
    : exactPoints || exactQuery || exact === '' || (hexQuery && !literal)
      ? {}
      : getCatalog();
  const pointTerm = exact && maxCodePointTypos ? hexSequence(exact) : '';
  const hexTerm = hexQuery && maxHexTypos ? hexSequence(literal) : '';
  const emojiTerm = emojiQuery && maxEmojiTypos ? Array.from(input) : [];
  const start = (page - 1) * (pageSize ?? 0);
  /** @type {EmojiRecord[]} */
  const items = [];
  let total = 0;
  for (const [group, children] of Object.entries(candidates)) {
    if (!matchesLabel(groups, group, maxGroupTypos)) continue;
    const groupMatch =
      textQuery &&
      (query === group.toLowerCase() ||
        matchesWithTypos(group.toLowerCase(), query, maxGroupTypos, false));
    for (const [subgroup, rows] of Object.entries(children)) {
      if (!matchesLabel(subgroups, subgroup, maxSubgroupTypos)) continue;
      const categoryMatch =
        groupMatch ||
        (textQuery &&
          (query === subgroup.toLowerCase() ||
            matchesWithTypos(subgroup.toLowerCase(), query, maxSubgroupTypos, false)));
      for (const [emoji, name, version, index] of rows) {
        if (!(mask & (1 << index))) continue;
        if (!matchesLabel(names, name, maxNameTypos)) continue;
        if (
          exact !== undefined &&
          emoji !== exact &&
          !(pointTerm && matchesWithTypos(hexSequence(emoji), pointTerm, maxCodePointTypos, false))
        )
          continue;
        if (
          hexQuery &&
          emoji !== literal &&
          !(hexTerm && matchesWithTypos(hexSequence(emoji), hexTerm, maxHexTypos, false))
        )
          continue;
        if (
          emojiQuery &&
          emoji !== input &&
          !(maxEmojiTypos && matchesWithTypos(Array.from(emoji), emojiTerm, maxEmojiTypos, false))
        )
          continue;
        if (
          textQuery &&
          !categoryMatch &&
          !name.toLowerCase().includes(query) &&
          !(
            maxQueryTypos &&
            /\p{L}/u.test(query) &&
            matchesWithTypos(name.toLowerCase(), query, maxQueryTypos, true)
          )
        )
          continue;
        total++;
        if (total <= start || (pageSize !== undefined && items.length >= pageSize)) continue;
        items.push({
          emoji,
          name,
          version,
          status: statuses[index],
          group,
          subgroup,
          codePoints: Array.from(emoji, (char) => char.codePointAt(0) ?? 0),
        });
      }
    }
  }
  return {
    items,
    total,
    page,
    pageSize: pageSize ?? total,
    totalPages: total ? Math.ceil(total / (pageSize ?? total)) : 0,
  };
}
