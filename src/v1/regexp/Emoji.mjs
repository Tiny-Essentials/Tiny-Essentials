import { isJsonObject } from '../basics/objChecker.mjs';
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
 * @property {string | readonly string[]} [selectedGroup] Exact menu selection, independent of typed filters.
 * @property {string | readonly string[]} [selectedSubgroup] Exact submenu selection.
 * @property {string | readonly string[]} [group] Typed group names.
 * @property {string | readonly string[]} [subgroup] Typed subgroup names.
 * @property {EmojiSelection} [selection='all'] Qualification filter.
 * @property {string | readonly string[]} [name] Complete emoji names or aliases.
 * @property {string} [query] Name fragment, exact category, literal emoji or hexadecimal sequence.
 * @property {number | readonly number[]} [codePoints] Exact Unicode scalar or complete sequence.
 * @property {boolean} [allowUnderscores=false] Treat underscores as spaces in text searches.
 * @property {boolean} [allowNameUnderscores=allowUnderscores] Name filters.
 * @property {boolean} [allowQueryUnderscores=allowUnderscores] Name fragments in query.
 * @property {boolean} [allowGroupUnderscores=allowUnderscores] Group labels and typed group queries.
 * @property {boolean} [allowSubgroupUnderscores=allowUnderscores] Subgroup labels and typed subgroup queries.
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
 * @property {string} name Primary display name.
 * @property {string[]} aliases Derived labels and additional names supplied by plugins.
 * @property {string} version Emoji version without the E prefix.
 * @property {EmojiStatus} status Qualification.
 * @property {string} group Unicode group.
 * @property {string} subgroup Unicode subgroup.
 * @property {number[]} codePoints Unicode scalar values in sequence order.
 */

/** @typedef {Record<string, Record<string, EmojiRow[]>>} EmojiCatalog */
/** @type {EmojiCatalog | undefined} */
let catalog;

/**
 * Extract explicit parts of an emoji-test label once, without duplicating
 * strings in the generated payload or changing the official display name.
 * @param {string} name Full Unicode label.
 * @returns {string[]} Unique alternative labels in source order.
 */
function defaultAliases(name) {
  const aliases = new Set();
  const [base, details] = name.split(': ');
  if (details) {
    aliases.add(base);
    aliases.add(details);
    for (const part of details.split(', ')) aliases.add(part);
  }
  const parenthesis = /^(.+) \(([^)]+)\)$/.exec(name);
  if (parenthesis) {
    aliases.add(parenthesis[1]);
    aliases.add(parenthesis[2]);
  }
  for (const match of name.matchAll(/“([^”]+)”/g)) aliases.add(match[1]);
  return [...aliases];
}

/** @returns {EmojiCatalog} Lazily decoded Unicode data. */
function getCatalog() {
  if (catalog) return catalog;
  /** @type {EmojiCatalog} */
  const data = JSON.parse(catalogData);
  for (const children of Object.values(data)) {
    for (const rows of Object.values(children)) {
      for (const row of rows) row[4] = defaultAliases(row[1]);
    }
  }
  return (catalog = data);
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
 * @param {string} value Label or input.
 * @param {boolean} underscores Whether underscores stand for spaces.
 * @returns {string} Comparable text.
 */
function normalizeLabel(value, underscores) {
  const lower = value.trim().toLowerCase();
  return underscores ? lower.replaceAll('_', ' ') : lower;
}

/**
 * @param {string | readonly string[] | undefined} values Name or category filter.
 * @param {boolean} underscores Enable space equivalence.
 * @returns {Set<string> | undefined} Normalized names.
 */
function normalizedNames(values, underscores) {
  return values === undefined
    ? undefined
    : new Set([values].flat().map((value) => normalizeLabel(value, underscores)));
}

/**
 * @typedef {[string, string, string, number, string[]?]} EmojiRow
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
 * @typedef {object} EmojiPlugin
 * @property {Record<string,string>} [groups] Current group label to replacement label.
 * @property {Record<string,string>} [subgroups] Current subgroup label to replacement label.
 * @property {Record<string,string | readonly string[]>} [names] Replace all names by literal sequence. First name is primary.
 * @property {Record<string,string | readonly string[]>} [aliases] Append searchable names by literal sequence.
 * @property {Record<string,{group:string,subgroup:string,name:string}>} [additions] New sequences in existing category paths.
 */

/**
 * @typedef {object} EmojiPluginOptions
 * @property {boolean} [allowNewEmojis=false] Permit new catalog sequences for this installation.
 */

/**
 * @param {string} value Plugin label.
 * @returns {string} Trimmed nonempty label.
 */
function pluginLabel(value) {
  if (value !== String(value) || !value.trim())
    throw new TypeError('Expected a nonempty emoji label.');
  return value.trim();
}

/**
 * @param {string | readonly string[]} values Replacement names or aliases.
 * @returns {string[]} Validated names detached from the plugin.
 */
function pluginNames(values) {
  const result = [values].flat().map(pluginLabel);
  if (!result.length) throw new TypeError('At least one emoji name is required.');
  return result;
}

/**
 * Install a catalog overlay atomically. Uninstall in reverse installation order.
 * Unicode regexes remain tied to the official data.
 * @param {EmojiPlugin} plugin Translations, aliases and optional additions.
 * @param {EmojiPluginOptions} [options] Permissions granted by the caller.
 * @returns {() => void} Restore the preceding catalog.
 * @since — v1.30.14
 */
export function installEmojiPlugin(plugin, options = {}) {
  const allowed = new Set(['groups', 'subgroups', 'names', 'aliases', 'additions']);
  if (!isJsonObject(plugin)) throw new TypeError('Expected an emoji plugin object.');
  for (const [key, value] of Object.entries(plugin)) {
    if (!allowed.has(key) || !isJsonObject(value))
      throw new TypeError('Invalid emoji plugin field: ' + key);
  }
  const previous = getCatalog();
  const groups = new Map(Object.entries(plugin.groups ?? {}));
  const subgroups = new Map(Object.entries(plugin.subgroups ?? {}));
  const names = new Map(Object.entries(plugin.names ?? {}));
  const aliases = new Map(Object.entries(plugin.aliases ?? {}));
  const additions = Object.entries(plugin.additions ?? {});
  if (
    additions.length &&
    (!Object.hasOwn(options, 'allowNewEmojis') || options.allowNewEmojis !== true)
  )
    throw new Error('New emojis require allowNewEmojis.');
  const groupLabels = new Set();
  const subgroupLabels = new Set();
  /** @type {EmojiCatalog} */
  const next = Object.create(null);
  for (const [group, children] of Object.entries(previous)) {
    const label = groups.has(group) ? pluginLabel(groups.get(group) ?? '') : group;
    groups.delete(group);
    if (groupLabels.has(label.toLowerCase())) throw new Error('Duplicate group: ' + label);
    groupLabels.add(label.toLowerCase());
    const target = (next[label] = Object.create(null));
    for (const [subgroup, rows] of Object.entries(children)) {
      const child = subgroups.has(subgroup) ? pluginLabel(subgroups.get(subgroup) ?? '') : subgroup;
      subgroups.delete(subgroup);
      if (subgroupLabels.has(child.toLowerCase())) throw new Error('Duplicate subgroup: ' + child);
      subgroupLabels.add(child.toLowerCase());
      target[child] = rows.map((row) => {
        const [emoji, name, version, index, extra = []] = row;
        if (!names.has(emoji) && !aliases.has(emoji)) return row;
        const replacements = names.has(emoji)
          ? pluginNames(names.get(emoji) ?? '')
          : [name, ...extra];
        if (aliases.has(emoji)) replacements.push(...pluginNames(aliases.get(emoji) ?? ''));
        names.delete(emoji);
        aliases.delete(emoji);
        const [primary, ...rest] = new Set(replacements);
        return [emoji, primary, version, index, rest];
      });
    }
  }
  for (const [emoji, entry] of additions) {
    if (!emoji || emoji.trim() !== emoji || /[\uD800-\uDFFF]/u.test(emoji) || lookupEmoji(emoji))
      throw new Error('Invalid or duplicate emoji: ' + emoji);
    if (
      !isJsonObject(entry) ||
      Object.keys(entry).some((key) => !['name', 'group', 'subgroup'].includes(key))
    )
      throw new TypeError('Invalid new emoji record.');
    const rows = next[pluginLabel(entry.group)]?.[pluginLabel(entry.subgroup)];
    if (!rows) throw new Error('Unknown category for new emoji: ' + emoji);
    const extra = aliases.has(emoji) ? pluginNames(aliases.get(emoji) ?? '') : [];
    aliases.delete(emoji);
    rows.push([
      emoji,
      pluginLabel(entry.name),
      'custom',
      statuses.indexOf('fully-qualified'),
      extra,
    ]);
  }
  for (const pending of [groups, subgroups, names, aliases]) {
    if (pending.size) throw new Error('Unknown emoji or category: ' + pending.keys().next().value);
  }
  catalog = next;
  lookup = undefined;
  return () => {
    if (catalog !== next) throw new Error('Uninstall emoji plugins in reverse order.');
    catalog = previous;
    lookup = undefined;
  };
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
 * @param {string} value Normalized catalog label.
 * @param {number} limit Allowed edits.
 * @returns {boolean} Whether any selected label matches.
 */
function matchesLabel(terms, value, limit) {
  if (!terms) return true;
  if (terms.has(value)) return true;
  if (limit)
    for (const term of terms) {
      if (matchesWithTypos(value, term, limit, false)) return true;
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
    allowUnderscores = false,
    allowNameUnderscores = allowUnderscores,
    allowQueryUnderscores = allowUnderscores,
    allowGroupUnderscores = allowUnderscores,
    allowSubgroupUnderscores = allowUnderscores,
    maxTypos = 0,
    maxNameTypos = maxTypos,
    maxQueryTypos = maxTypos,
    maxGroupTypos = 0,
    maxSubgroupTypos = 0,
    maxEmojiTypos = 0,
    maxHexTypos = 0,
    maxCodePointTypos = 0,
  } = options;
  for (const [key, flag] of Object.entries({
    allowUnderscores,
    allowNameUnderscores,
    allowQueryUnderscores,
    allowGroupUnderscores,
    allowSubgroupUnderscores,
  })) {
    if (flag !== true && flag !== false) throw new TypeError(key + ' must be a boolean.');
  }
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
  const selectedGroups =
    options.selectedGroup === undefined ? undefined : new Set([options.selectedGroup].flat());
  const selectedSubgroups =
    options.selectedSubgroup === undefined ? undefined : new Set([options.selectedSubgroup].flat());
  const names = normalizedNames(options.name, allowNameUnderscores);
  const groups = normalizedNames(options.group, allowGroupUnderscores);
  const subgroups = normalizedNames(options.subgroup, allowSubgroupUnderscores);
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
  const nameTerm = normalizeLabel(input, allowQueryUnderscores);
  const groupTerm = normalizeLabel(input, allowGroupUnderscores);
  const subgroupTerm = normalizeLabel(input, allowSubgroupUnderscores);
  const fuzzyText = maxQueryTypos > 0 && /\p{L}/u.test(nameTerm);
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
    if (selectedGroups && !selectedGroups.has(group)) continue;
    const groupLabel = normalizeLabel(group, allowGroupUnderscores);
    if (!matchesLabel(groups, groupLabel, maxGroupTypos)) continue;
    const groupMatch =
      textQuery &&
      (groupTerm === groupLabel || matchesWithTypos(groupLabel, groupTerm, maxGroupTypos, false));
    for (const [subgroup, rows] of Object.entries(children)) {
      if (selectedSubgroups && !selectedSubgroups.has(subgroup)) continue;
      const subgroupLabel = normalizeLabel(subgroup, allowSubgroupUnderscores);
      if (!matchesLabel(subgroups, subgroupLabel, maxSubgroupTypos)) continue;
      const categoryMatch =
        groupMatch ||
        (textQuery &&
          (subgroupTerm === subgroupLabel ||
            matchesWithTypos(subgroupLabel, subgroupTerm, maxSubgroupTypos, false)));
      for (const [emoji, name, version, index, aliases] of rows) {
        if (!(mask & (1 << index))) continue;
        const labels = aliases?.length ? [name, ...aliases] : [name];
        if (
          names &&
          !labels.some((label) =>
            matchesLabel(names, normalizeLabel(label, allowNameUnderscores), maxNameTypos),
          )
        )
          continue;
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
          !labels.some((label) => {
            const text = normalizeLabel(label, allowQueryUnderscores);
            return (
              text.includes(nameTerm) ||
              (fuzzyText && matchesWithTypos(text, nameTerm, maxQueryTypos, true))
            );
          })
        )
          continue;
        total++;
        if (total <= start || (pageSize !== undefined && items.length >= pageSize)) continue;
        items.push({
          emoji,
          name,
          aliases: aliases?.slice() ?? [],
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
