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
 * @typedef {object} TemplateRange
 * @property {number} start
 * @property {number} end
 * @property {number} from Start of counted content.
 * @property {number} to End of counted content.
 */

/**
 * @typedef {object} MarkdownOptions
 * @property {string|false} [escape] Escape character, defaulting to a backslash.
 * @property {boolean} [exact=true] Match repeated punctuation only at the requested width.
 * @property {boolean} [lineStart=false] Require the opening marker at the start of a line.
 * @property {boolean} [lineEnd=false] Capture to the line ending instead of a closing marker.
 * @property {boolean} [ignoreCode=true] Skip inline and fenced code when scanning other markers.
 * @property {[string,string]} [suffix] Required balanced pair after the closing marker, e.g. parentheses around a link destination.
 */

/**
 * @typedef {object} RegistrationOptions
 * @property {number} [priority=0] Higher values win when matches start together.
 * @property {boolean} [nested] Allow contained matches. Defaults to true for templates and false for regular expressions.
 */

/** @typedef {{tag: string, standalone: boolean} | {open: string, close: string, options: MarkdownOptions}} Template */
/**
 * @typedef {object} RegisteredRule
 * @property {string} id
 * @property {RegExp} pattern
 * @property {boolean} includeTags
 * @property {Template|undefined} template
 * @property {number} priority
 * @property {boolean} nested
 */

/** @typedef {TemplateRange & {rule: RegisteredRule}} Hit */

/** @type {WeakMap<RegExp, Template>} */
const templates = new WeakMap();

const voidElements = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
);
const paragraphBreaks = new Set(
  'address article aside blockquote details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table ul'.split(
    ' ',
  ),
);

/** @type {Map<string, string[]>} */
const optionalEnds = new Map([
  ['li', ['li']],
  ['dt', ['dt', 'dd']],
  ['dd', ['dt', 'dd']],
  ['rt', ['rt', 'rp']],
  ['rp', ['rt', 'rp']],
  ['option', ['option', 'optgroup']],
  ['optgroup', ['optgroup']],
  ['tr', ['tr', 'tbody', 'tfoot']],
  ['th', ['td', 'th', 'tr']],
  ['td', ['td', 'th', 'tr']],
  ['thead', ['tbody', 'tfoot']],
  ['tbody', ['tbody', 'tfoot']],
]);

/** @typedef {{start:number,end:number,name:string,closing:boolean,standalone:boolean}} HtmlToken */

/**
 * Skip quoted attribute values, comments and raw element bodies before pairing tags.
 * @param {string} text Original source.
 * @param {{start:number,end:number}[]} code Protected code ranges in mixed documents.
 */
function tokenizeHtml(text, code) {
  let codeIndex = 0;
  /** @type {HtmlToken[]} */
  const tokens = [];
  const tag = /<\/?([a-z][^\s/<>"']*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/iy;
  const starts = /<!--|<!\[CDATA\[|<\/?[a-z]/gi;
  let match;
  while ((match = starts.exec(text))) {
    const start = match.index;
    while (code[codeIndex]?.end <= start) codeIndex++;
    if (code[codeIndex]?.start <= start) {
      starts.lastIndex = code[codeIndex].end;
      continue;
    }
    if (match[0].startsWith('<!')) {
      const stop = match[0] === '<!--' ? '-->' : ']]>';
      const last = text.indexOf(stop, starts.lastIndex);
      starts.lastIndex = last < 0 ? text.length : last + stop.length;
      tokens.push({ start, end: starts.lastIndex, name: '', closing: false, standalone: true });
      continue;
    }
    tag.lastIndex = start;
    const token = tag.exec(text);
    if (!token) continue;
    const name = token[1].toLowerCase();
    const closing = token[0].startsWith('</');
    const standalone = voidElements.has(name) || token[0].endsWith('/>');
    tokens.push({ start, end: tag.lastIndex, name, closing, standalone });
    starts.lastIndex = tag.lastIndex;
    if (
      !closing &&
      !standalone &&
      /^(script|style|textarea|title|xmp|iframe|noembed|noframes)$/.test(name)
    ) {
      const endTag = new RegExp('</' + name + '\\s*>', 'ig');
      endTag.lastIndex = starts.lastIndex;
      const end = endTag.exec(text);
      const to = end?.index ?? text.length;
      tokens.push({ start: starts.lastIndex, end: to, name: '', closing: false, standalone: true });
      starts.lastIndex = to;
    }
  }
  return tokens;
}

/**
 * Pair matching names with a stack. Optional HTML end tags close at a sibling or parent boundary.
 * @param {HtmlToken[]} tokens Source tokens.
 * @param {number} length Source length.
 * @param {string} name Requested element.
 * @param {boolean} standalone Treat opening tags alone as matches.
 */
function htmlRanges(tokens, length, name, standalone) {
  /** @type {TemplateRange[]} */
  const ranges = [];
  /** @type {Array<{token: HtmlToken, depth: number}>} */
  const stack = [];
  const optional = name === 'p' || optionalEnds.has(name);
  let depth = 0;
  /**
   * @param {number} to Content end.
   * @param {number} end Match end.
   */
  function finish(to, end) {
    const entry = stack.pop();
    if (entry) ranges.push({ start: entry.token.start, from: entry.token.end, to, end });
  }
  for (const token of tokens) {
    if (!token.name) continue;
    if (token.closing) {
      if (token.name === name) finish(token.start, token.end);
      else if (optional && stack.length && depth <= stack[stack.length - 1].depth) {
        finish(token.start, token.start);
        depth--;
      }
      depth = Math.max(0, depth - 1);
      continue;
    }
    const top = stack[stack.length - 1];
    if (
      top &&
      (name === 'p'
        ? paragraphBreaks.has(token.name)
        : depth <= top.depth && optionalEnds.get(name)?.includes(token.name))
    ) {
      finish(token.start, token.start);
      depth = top.depth - 1;
    }
    if (!token.standalone) depth++;
    if (token.name !== name) continue;
    if (standalone || token.standalone)
      ranges.push({ start: token.start, from: token.end, to: token.end, end: token.end });
    else stack.push({ token, depth });
  }
  if (optional) while (stack.length) finish(length, length);
  return ranges;
}

/**
 * @param {string} text Source.
 * @param {number} pos Marker offset.
 * @param {string|false} escape Escape character.
 */
function escaped(text, pos, escape) {
  if (!escape) return false;
  let count = 0;
  while (text[--pos] === escape) count++;
  return count % 2 === 1;
}

/**
 * Find code spans and fenced blocks once per input.
 * @param {string} text Source.
 */
function codeRanges(text) {
  const ranges = [];
  const runs = /`+|~{3,}/g;
  let match;
  while ((match = runs.exec(text))) {
    if (escaped(text, match.index, '\\')) continue;
    const marker = match[0];
    const fenced =
      marker.length >= 3 &&
      /^ {0,3}$/.test(text.slice(text.lastIndexOf('\n', match.index - 1) + 1, match.index));
    if (!fenced && marker[0] !== '`') continue;
    const close = fenced
      ? new RegExp('^ {0,3}' + marker + '+[ \\t]*$', 'gm')
      : new RegExp('(?<!`)' + marker + '(?!`)', 'g');
    close.lastIndex = runs.lastIndex;
    const end = close.exec(text);
    if (!end && !fenced) continue;
    runs.lastIndex = end ? close.lastIndex : text.length;
    ranges.push({ start: match.index, end: runs.lastIndex, marker });
  }
  return ranges;
}

/**
 * @param {string} text Source.
 * @param {Extract<Template,{open:string}>} spec Literal markers.
 * @param {HtmlToken[]} tokens HTML syntax to skip.
 * @param {{start:number,end:number,marker:string}[]} code Code spans.
 */
function markdownRanges(text, spec, tokens, code) {
  const { open, close, options } = spec;
  const { escape = '\\', exact = true, lineStart = false, lineEnd = false, suffix } = options;
  /** @type {TemplateRange[]} */
  const ranges = [];
  /** @type {number[]} */
  const stack = [];
  const exactRun = exact && open === close && /^([^\p{L}\p{N}\s])\1*$/u.test(open);
  let escapedOpening = false;
  let tokenIndex = 0;
  let codeIndex = 0;
  /**
   * @param {number} pos Offset.
   * @param {string} marker Literal marker.
   */
  function at(pos, marker) {
    if (!text.startsWith(marker, pos)) return false;
    if (!exactRun) return true;
    return text[pos - 1] !== marker[0] && text[pos + marker.length] !== marker[0];
  }
  for (let i = 0; i < text.length;) {
    while (tokens[tokenIndex]?.end <= i) tokenIndex++;
    while (code[codeIndex]?.end <= i) codeIndex++;
    const token = tokens[tokenIndex];
    const block = code[codeIndex];
    if (token && token.start <= i && !open.startsWith('<')) {
      i = token.end;
      continue;
    }
    if (block && block.start <= i && options.ignoreCode !== false && block.marker !== open) {
      i = block.end;
      continue;
    }
    // Two adjacent spans share a run of closing and opening punctuation.
    if (
      exactRun &&
      stack.length &&
      !lineEnd &&
      !lineStart &&
      !suffix &&
      text.startsWith(open + open, i) &&
      text[i - 1] !== open[0] &&
      text[i + 2 * open.length] !== open[0] &&
      !escaped(text, i, escape)
    ) {
      const start = stack[stack.length - 1];
      ranges.push({ start, from: start + open.length, to: i, end: i + open.length });
      stack[stack.length - 1] = i + open.length;
      i += 2 * open.length;
      continue;
    }
    const opening = at(i, open) && (!lineStart || !i || /[\r\n]/.test(text[i - 1]));
    const closing = stack.length && at(i, close);
    if (!opening && !closing) {
      i++;
      continue;
    }
    if (escaped(text, i, escape)) {
      if (open === close && !stack.length) escapedOpening = !escapedOpening;
      i += opening ? open.length : close.length;
      continue;
    }
    if (lineEnd) {
      const from = i + open.length;
      let end = from;
      while (end < text.length && !/[\r\n]/.test(text[end])) end++;
      ranges.push({ start: i, from, to: end, end });
      i = end;
      continue;
    }
    if (closing) {
      const start = stack.pop();
      if (start === undefined) break;
      const from = start + open.length;
      let end = i + close.length;
      if (suffix) {
        const [left, right] = suffix;
        if (!text.startsWith(left, end)) {
          i = end;
          continue;
        }
        let depth = 1;
        end += left.length;
        while (end < text.length && depth) {
          if (
            (text.startsWith(left, end) || text.startsWith(right, end)) &&
            escaped(text, end, escape)
          ) {
            end++;
            continue;
          }
          if (text.startsWith(right, end)) {
            depth--;
            end += right.length;
          } else if (text.startsWith(left, end)) {
            depth++;
            end += left.length;
          } else end++;
        }
        if (depth) {
          i += close.length;
          continue;
        }
      }
      if (i > from) ranges.push({ start, from, to: i, end });
      i = end;
    } else {
      if (!escapedOpening || !/\s/.test(text[i + open.length])) stack.push(i);
      escapedOpening = false;
      i += open.length;
    }
  }
  return ranges;
}

/**
 * Classify regular expression matches and measure their coverage.
 * @since — v1.30.10
 */
class TinyProcessTextFilter {
  /** @type {RegisteredRule[]} */
  #filters = [];

  /**
   * Append one or more expressions to a category in registration order.
   * @param {string} id Category name.
   * @param {RegExp|RegExp[]} patterns Expressions to scan across the source.
   * @param {boolean} [includeTags=false] Count and return the entire match as text.
   * @param {RegistrationOptions} [options] Priority and nesting controls.
   * @returns {this} This filter for chaining.
   * @since — v1.30.10
   */
  register(id, patterns, includeTags = false, options = {}) {
    if (
      !isValidObj(options) ||
      (options.priority !== undefined && !Number.isFinite(options.priority)) ||
      (options.nested !== undefined && typeof options.nested !== 'boolean')
    )
      throw new TypeError('Invalid registration options.');
    if (typeof includeTags !== 'boolean')
      throw new TypeError('Expected a boolean includeTags flag.');
    if (typeof id !== 'string' || !id.trim() || id === 'unfiltered') {
      throw new TypeError('Expected a non-empty category other than unfiltered.');
    }
    const entries = [patterns].flat().map((pattern) => {
      if (!isValidObj(pattern) || !RegExp.prototype.isPrototypeOf(pattern)) {
        throw new TypeError('Expected a regular expression.');
      }
      const template = templates.get(pattern);
      const flags = pattern.global ? pattern.flags : pattern.flags + 'g';
      return {
        id,
        includeTags,
        template,
        priority: options.priority ?? 0,
        nested: options.nested ?? !!template,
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
   * Match HTML elements, including quoted attributes and nested elements when registered.
   * @param {string} tag Element name without brackets.
   * @param {boolean} [standalone=false] Match opening tags alone. Void tags always stand alone.
   * @returns {RegExp} Case-insensitive element pattern.
   * @since — v1.30.10
   */
  static htmlTag(tag, standalone = false) {
    if (
      typeof tag !== 'string' ||
      !/^[a-z][a-z0-9_.:-]*$/i.test(tag) ||
      typeof standalone !== 'boolean'
    ) {
      throw new TypeError('Invalid HTML tag name or standalone flag.');
    }
    const name = tag.toLowerCase();
    const literal = name.replaceAll('.', '\\.');
    const opening = `<${literal}(?=[\\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>`;
    const pattern = new RegExp(
      standalone || voidElements.has(name)
        ? opening + '()'
        : opening + `([\\s\\S]*?)</${literal}\\s*>`,
      'gi',
    );
    templates.set(pattern, { tag: name, standalone });
    return pattern;
  }

  /**
   * Build a Markdown pattern from literal delimiters.
   * @param {string} open Literal opening marker.
   * @param {string} [close] Closing marker. Defaults to the opening marker.
   * @param {MarkdownOptions} [options] Controls used when registered.
   * @returns {RegExp} Literal pattern with a content capture.
   * @since — v1.30.10
   */
  static markdown(open, close = open, options = {}) {
    if (!isValidObj(options)) throw new TypeError('Expected Markdown options.');
    const { escape, suffix } = options;
    if (
      (escape !== undefined &&
        escape !== false &&
        (typeof escape !== 'string' || escape.length !== 1)) ||
      [options.exact, options.lineStart, options.lineEnd, options.ignoreCode].some(
        (value) => value !== undefined && typeof value !== 'boolean',
      ) ||
      (suffix !== undefined &&
        (!Array.isArray(suffix) ||
          suffix.length !== 2 ||
          !suffix.every((value) => typeof value === 'string' && value.length) ||
          options.lineEnd))
    ) {
      throw new TypeError('Invalid Markdown options.');
    }
    if (typeof open !== 'string' || !open.trim() || typeof close !== 'string' || !close.trim()) {
      throw new TypeError('Expected non-empty Markdown delimiters.');
    }
    const [left, right] = [open, close].map((marker) =>
      marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    );
    const pattern = new RegExp(`${left}((?:(?!${right})[\\s\\S])+)${right}`, 'g');
    templates.set(pattern, {
      open,
      close,
      options: { ...options, suffix: suffix ? [suffix[0], suffix[1]] : undefined },
    });
    return pattern;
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
    /** @type {Hit[]} */
    const matches = [];
    const code = this.#filters.some((rule) => rule.template && 'open' in rule.template)
      ? codeRanges(text)
      : [];
    const tokens = this.#filters.some((rule) => rule.template) ? tokenizeHtml(text, code) : [];
    for (const rule of this.#filters) {
      const { id, pattern, template } = rule;
      if (!groups.has(id)) groups.set(id, []);
      if (template) {
        const ranges =
          'tag' in template
            ? htmlRanges(tokens, text.length, template.tag, template.standalone)
            : markdownRanges(text, template, tokens, code);
        for (const range of ranges) matches.push({ ...range, rule });
        continue;
      }
      for (const match of text.matchAll(pattern)) {
        if (!match[0].length) continue;
        const start = match.index;
        const end = start + match[0].length;
        const indices = match.indices;
        const range = indices?.groups?.text ?? indices?.slice(1).find((pair) => pair !== undefined);
        const [from, to] = range && range[0] >= start && range[1] <= end ? range : [start, end];
        matches.push({ start, end, from, to, rule });
      }
    }
    matches.sort((a, b) => a.start - b.start || b.rule.priority - a.rule.priority);
    /** @type {Hit[]} */
    const stack = [];
    /** @type {TextFilterSegment[]} */
    const vectorData = [];
    let offset = 0;
    /** @type {Hit|undefined} */
    let previousRoot;
    /**
     * Emit each source interval once, splitting a parent around nested categories.
     * @param {number} end Exclusive offset.
     */
    function append(end) {
      if (end <= offset) return;
      const owner = stack.at(-1);
      const filterId = owner?.rule.id ?? 'unfiltered';
      const rawText = text.slice(offset, end);
      const content = owner
        ? text.slice(Math.max(offset, owner.from), Math.min(end, owner.to))
        : rawText;
      const value = owner?.rule.includeTags ? rawText : content;
      const characters = [...value].length;
      const tagCharacters = rawText === content ? 0 : [...rawText].length - [...content].length;
      const previous = vectorData.at(-1);
      if (owner && previous && previousRoot === stack[0] && previous.filterId === filterId) {
        previous.rawText += rawText;
        previous.text += value;
        previous.characters += characters;
        previous.tagCharacters += tagCharacters;
        previous.end = end;
      } else {
        vectorData.push({
          rawText,
          text: value,
          characters,
          tagCharacters,
          filterId,
          start: offset,
          end,
        });
      }
      previousRoot = stack[0];
      offset = end;
    }
    for (const hit of matches) {
      while (stack.length && stack[stack.length - 1].end <= hit.start) {
        append(stack[stack.length - 1].end);
        stack.pop();
      }
      const parent = stack.at(-1);
      if (
        parent &&
        (!parent.rule.nested ||
          parent.rule.includeTags ||
          hit.start === parent.start ||
          hit.start < parent.from ||
          hit.end > parent.to)
      )
        continue;
      append(hit.start);
      stack.push(hit);
    }
    while (stack.length) {
      append(stack[stack.length - 1].end);
      stack.pop();
    }
    append(text.length);
    const stats = Object.fromEntries([...groups.keys()].map((id) => [id, 0]));
    const characterStats = { ...stats };
    let totalCharacters = 0;
    for (const segment of vectorData) {
      stats[segment.filterId]++;
      characterStats[segment.filterId] += segment.characters;
      totalCharacters += segment.characters;
      groups.get(segment.filterId)?.push(segment.text);
    }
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
