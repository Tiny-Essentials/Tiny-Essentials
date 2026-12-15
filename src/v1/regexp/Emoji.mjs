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
 * Search Unicode Emoji 17.0 in CLDR order. Filters intersect across fields.
 * @param {EmojiSearchOptions} [options] Category, query, qualification and pagination filters.
 * @returns {{items: EmojiRecord[], total:number, page:number, pageSize:number, totalPages:number}} Matches and page counts.
 * @throws {RangeError} For invalid pagination or qualification.
 * @since — v1.30.14
 */
export function searchEmojis(options = {}) {
  const { page = 1, pageSize, selection = 'all' } = options;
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
  const target = exact === undefined ? hit : lookupEmoji(exact);
  const candidates = target
    ? { [target.group]: { [target.subgroup]: [target.row] } }
    : exact !== undefined || (hex && /\d/.test(query))
      ? {}
      : getCatalog();
  const start = (page - 1) * (pageSize ?? 0);
  /** @type {EmojiRecord[]} */
  const items = [];
  let total = 0;
  for (const [group, children] of Object.entries(candidates)) {
    if (groups && !groups.has(group.toLowerCase())) continue;
    for (const [subgroup, rows] of Object.entries(children)) {
      if (subgroups && !subgroups.has(subgroup.toLowerCase())) continue;
      const categoryMatch = query === group.toLowerCase() || query === subgroup.toLowerCase();
      for (const [emoji, name, version, index] of rows) {
        if (!(mask & (1 << index))) continue;
        if (names && !names.has(name.toLowerCase())) continue;
        if (hit && emoji !== literal) continue;
        if (query && !hit && !categoryMatch && !name.toLowerCase().includes(query)) continue;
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
