import { isValidObj } from '../../basics/objChecker.mjs';

/**
 * @typedef {object} TextFilterSegment
 * @property {string} rawText Original segment including markup.
 * @property {string} text Content used for grouping and counting.
 * @property {number} characters Unicode code points in text.
 * @property {number} tagCharacters Unicode code points outside the capture, even when included.
 * @property {string} filterId Winning category.
 * @property {number} start Inclusive UTF-16 offset.
 * @property {number} end Exclusive UTF-16 offset.
 */

/**
 * @typedef {object} TextFilterResult
 * @property {number} totalCharacters Sum of all category character counts.
 * @property {Record<string, number>} stats Segment counts by category.
 * @property {Record<string, number>} characterStats Unicode code point counts including unmatched text.
 * @property {TextFilterSegment[]} vectorData Classified segments in source order.
 * @property {{id: string, segments: string[]}[]} separatedTexts Segments grouped by category.
 */

/**
 * Classify regular expression matches and measure their coverage.
 * @since — v1.30.10
 */
class TinyProcessTextFilter {
  /** @type {Array<{id: string, pattern: RegExp, includeTags: boolean}>} */
  #filters = [];

  /**
   * Append one or more expressions to a category in registration order.
   * @param {string} id Category name.
   * @param {RegExp|RegExp[]} patterns Expressions to scan across the source.
   * @param {boolean} [includeTags=false] Count and return the entire match as text.
   * @returns {this} This filter for chaining.
   * @since — v1.30.10
   */
  register(id, patterns, includeTags = false) {
    if (typeof includeTags !== 'boolean')
      throw new TypeError('Expected a boolean includeTags flag.');
    if (typeof id !== 'string' || !id.trim() || id === 'unfiltered') {
      throw new TypeError('Expected a non-empty category other than unfiltered.');
    }
    const entries = [patterns].flat().map((pattern) => {
      if (!isValidObj(pattern) || !RegExp.prototype.isPrototypeOf(pattern)) {
        throw new TypeError('Expected a regular expression.');
      }
      const flags = pattern.global ? pattern.flags : pattern.flags + 'g';
      return {
        id,
        includeTags,
        pattern: new RegExp(pattern.source, pattern.hasIndices ? flags : flags + 'd'),
      };
    });
    if (!entries.length) throw new TypeError('Expected at least one expression.');
    this.#filters.push(...entries);
    return this;
  }

  /**
   * Forget all expressions registered under one category.
   * @param {string} id Category name.
   * @returns {boolean} Whether the category existed.
   * @since — v1.30.10
   */
  unregister(id) {
    const size = this.#filters.length;
    this.#filters = this.#filters.filter((entry) => entry.id !== id);
    return size !== this.#filters.length;
  }

  /**
   * Remove all registered categories.
   * @since — v1.30.10
   */
  clear() {
    this.#filters.length = 0;
  }

  /**
   * Match a simple paired HTML element including attributes and content.
   * @param {string} tag Element name without brackets.
   * @returns {RegExp} Case-insensitive element pattern.
   * @since — v1.30.10
   */
  static htmlTag(tag) {
    if (typeof tag !== 'string' || !/^[a-z][a-z0-9-]*$/i.test(tag)) {
      throw new TypeError('Invalid HTML tag name.');
    }
    return new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi');
  }

  /**
   * Build a Markdown pattern from literal delimiters.
   * @param {string} open Literal opening marker.
   * @param {string} [close] Closing marker. Defaults to the opening marker.
   * @returns {RegExp} Pattern for simple, unnested markup.
   * @since — v1.30.10
   */
  static markdown(open, close = open) {
    if (typeof open !== 'string' || !open.trim() || typeof close !== 'string' || !close.trim()) {
      throw new TypeError('Expected non-empty Markdown delimiters.');
    }
    const [left, right] = [open, close].map((marker) =>
      marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    );
    return new RegExp(`${left}((?:(?!${right})[\\s\\S])+)${right}`, 'g');
  }

  /**
   * Analyze a string without modifying it.
   * @param {string} text Source text.
   * @returns {TextFilterResult} Counts, ranges and groups.
   * @since — v1.30.10
   */
  process(text) {
    if (typeof text !== 'string') throw new TypeError('Expected a string.');
    /** @type {Map<string, string[]>} */
    const groups = new Map([['unfiltered', []]]);
    const matches = [];
    for (const { id, pattern, includeTags } of this.#filters) {
      if (!groups.has(id)) groups.set(id, []);
      for (const match of text.matchAll(pattern)) {
        if (!match[0].length) continue;
        const start = match.index;
        const end = start + match[0].length;
        // Ignore captures outside the match from lookbehind or lookahead.
        const indices = match.indices;
        const range = indices?.groups?.text ?? indices?.slice(1).find((pair) => pair !== undefined);
        const captured =
          range && range[0] >= start && range[1] <= end ? text.slice(range[0], range[1]) : match[0];
        matches.push({ start, end, id, captured, includeTags });
      }
    }
    // Stable sorting preserves registration order for equal start positions.
    matches.sort((a, b) => a.start - b.start);
    const stats = Object.fromEntries([...groups.keys()].map((id) => [id, 0]));
    const characterStats = { ...stats };
    /** @type {TextFilterSegment[]} */
    const vectorData = [];
    let totalCharacters = 0;
    let offset = 0;
    /**
     * Record the next contiguous segment.
     * @param {string} filterId Winning category.
     * @param {number} end Exclusive end offset.
     * @param {string} [captured] Inner content of a match.
     * @param {boolean} [includeTags] Include the delimiters in text.
     */
    function append(filterId, end, captured, includeTags = false) {
      const rawText = text.slice(offset, end);
      const content = captured ?? rawText;
      const value = includeTags ? rawText : content;
      const contentLength = [...content].length;
      const tagCharacters = content === rawText ? 0 : [...rawText].length - contentLength;
      const characters = contentLength + (includeTags ? tagCharacters : 0);
      totalCharacters += characters;
      stats[filterId]++;
      characterStats[filterId] += characters;
      groups.get(filterId)?.push(value);
      vectorData.push({
        rawText,
        text: value,
        characters,
        tagCharacters,
        filterId,
        start: offset,
        end,
      });
      offset = end;
    }
    for (const { start, end, id, captured, includeTags } of matches) {
      if (start < offset) continue;
      if (start > offset) append('unfiltered', start);
      append(id, end, captured, includeTags);
    }
    if (offset < text.length) append('unfiltered', text.length);
    const separatedTexts = Array.from(groups, ([id, segments]) => ({ id, segments }));
    return { totalCharacters, stats, characterStats, vectorData, separatedTexts };
  }

  /**
   * Process independent strings in input order without adding separators.
   * @param {readonly string[]} texts Source strings.
   * @returns {TextFilterResult & {totalSegments: number, totalTagCharacters: number, results: TextFilterResult[]}}
   * Combined counts and groups, offsets relative to the joined source, and individual results.
   * @since — v1.30.10
   */
  processMany(texts) {
    if (!Array.isArray(texts)) throw new TypeError('Expected an array of strings.');
    const results = [];
    const vectorData = [];
    const ids = new Set(['unfiltered', ...this.#filters.map(({ id }) => id)]);
    const stats = Object.fromEntries(Array.from(ids, (id) => [id, 0]));
    const characterStats = { ...stats };
    /** @type {Map<string, string[]>} */
    const groups = new Map(Array.from(ids, (id) => [id, []]));
    let totalCharacters = 0;
    let totalTagCharacters = 0;
    let offset = 0;
    for (const text of texts) {
      const result = this.process(text);
      results.push(result);
      totalCharacters += result.totalCharacters;
      for (const segment of result.vectorData) {
        const { filterId, start, end } = segment;
        stats[filterId]++;
        characterStats[filterId] += segment.characters;
        totalTagCharacters += segment.tagCharacters;
        groups.get(filterId)?.push(segment.text);
        vectorData.push({ ...segment, start: offset + start, end: offset + end });
      }
      // Source offsets are UTF-16 positions and include markup.
      offset += text.length;
    }
    const separatedTexts = Array.from(groups, ([id, segments]) => ({ id, segments }));
    return {
      totalCharacters,
      totalSegments: vectorData.length,
      totalTagCharacters,
      stats,
      characterStats,
      vectorData,
      separatedTexts,
      results,
    };
  }

  /**
   * Join the ordered segments of a processed result without running filters again.
   * @param {TextFilterResult} result Output of process().
   * @param {'rawText'|'text'} [field='rawText'] Original source or counted content.
   * @returns {string} Reconstructed string.
   * @since — v1.30.10
   */
  unprocess(result, field = 'rawText') {
    if (field !== 'rawText' && field !== 'text') {
      throw new RangeError('Expected rawText or text.');
    }
    return result.vectorData.map((segment) => segment[field]).join('');
  }
}

export default TinyProcessTextFilter;
