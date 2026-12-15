import { isValidObj } from '../../basics/objChecker.mjs';
import { createCheckDestroyed } from '../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyProcessTextFilter');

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

/** Processing switches. Omitted keys inherit the current settings. */
const defaults = Object.freeze({
  html: true,
  markdown: true,
  regexp: true,
  htmlComments: true,
  htmlRawText: true,
  htmlVoidElements: true,
  htmlSelfClosing: true,
  htmlImplicitEnds: true,
  markdownEscapes: true,
  markdownExact: true,
  markdownSkipHtml: true,
  ignoreCode: true,
  nested: true,
  priority: true,
  captures: true,
  mergeNested: true,
});

/** @typedef {Record<keyof typeof defaults, boolean> & {categories: Record<string, boolean>}} ProcessingRules */
/** @typedef {Partial<ProcessingRules>} ProcessingOptions */
/**
 * @typedef {object} EscapeOptions
 * @property {readonly string[]} [escapes] Ordered selection. Omit for all or pass [] for none.
 * @property {Record<string,unknown>} [escapeOptions] Plugin options keyed by ID.
 */
/** @typedef {(source: string, options?: any) => string} EscapeTransform */
/** @typedef {EscapeTransform & {inverse?: EscapeTransform}} EscapePlugin */
/** @typedef {{restore: (text:string)=>string, lengths?: number[]}} EscapeHistory */
/** @typedef {EscapeOptions & {restore?:boolean}} UnprocessOptions */
/** @typedef {ProcessingOptions & EscapeOptions} ProcessOptions */

/**
 * @typedef {object} ReplaceContext
 * @property {string} source Original input.
 * @property {TextFilterSegment} segment Detached original segment.
 * @property {number} index Index in vectorData.
 * @property {number} from Inclusive UTF-16 replacement offset in source.
 * @property {number} to Exclusive UTF-16 replacement offset in source.
 */
/** @typedef {(value:string, context:ReplaceContext) => string|undefined} TextReplacer */
/**
 * @typedef {{type:'start', source:string, rules:ProcessingRules, active:string[]} |
 * ({type:'accept'|'reject', filterId:string} & TemplateRange) |
 * {type:'processed', result:TextFilterResult} |
 * ({type:'replace'|'keep', before:string, after:string} & ReplaceContext) |
 * {type:'done', output:string}} ReplaceEvent
 */
/**
 * @typedef {object} ReplaceOptions
 * @property {EscapeOptions['escapes']} [escapes] Ordered plugin selection.
 * @property {EscapeOptions['escapeOptions']} [escapeOptions] Plugin options keyed by ID.
 * @property {ProcessingOptions} [rules] Processing overrides for this call.
 * @property {'text'|'rawText'} [field='text'] Target counted content or complete segments.
 * @property {(event:ReplaceEvent)=>void} [onTrace] Synchronous observer of processing and edits.
 */
/** @typedef {{index:number,from:number,to:number}} ReplacementRange */

/**
 * Resolve a detached configuration without changing other calls or instances.
 * @param {ProcessingOptions} options Requested switches.
 * @param {ProcessingRules} [base] Inherited switches.
 * @returns {ProcessingRules} Effective settings.
 */
function resolveRules(options, base = { ...defaults, categories: {} }) {
  if (!isValidObj(options)) throw new TypeError('Expected a processing options object.');
  for (const [name, value] of Object.entries(options)) {
    if (name === 'categories') {
      if (
        !isValidObj(value) ||
        Object.values(value).some((enabled) => typeof enabled !== 'boolean')
      ) {
        throw new TypeError('Expected category IDs mapped to booleans.');
      }
    } else if (!Object.hasOwn(defaults, name) || typeof value !== 'boolean') {
      throw new TypeError(`Invalid processing switch: ${name}`);
    }
  }
  return { ...base, ...options, categories: { ...base.categories, ...options.categories } };
}

const voidElements = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
);
// In HTML a trailing slash does not close normal, non-void elements.
const pairedHtml = new Set(
  'a abbr address article aside audio b bdi bdo blockquote body button canvas caption cite code colgroup data datalist dd del details dfn dialog div dl dt em fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup html i iframe ins kbd label legend li main map mark menu meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr u ul var video'.split(
    ' ',
  ),
);
const paragraphBreaks = new Set(
  'address article aside blockquote details div dl dt dd li fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table td th tr ul'.split(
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
 * @param {boolean} scanCode Protect Markdown code outside HTML tokens.
 * @param {ProcessingRules} rules Effective settings.
 */
function tokenizeHtml(text, scanCode, rules) {
  const code = [];
  /** @type {HtmlToken[]} */
  const tokens = [];
  const tag = /<\/?([a-z][^\s/<>"']*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/iy;
  // A tag, comment or code span owns its contents until its closing boundary.
  const starts = scanCode
    ? /<!--|<!\[CDATA\[|<\/?[a-z]|`+|~{3,}/gi
    : /<!--|<!\[CDATA\[|<\/?[a-z]/gi;
  let match;
  while ((match = starts.exec(text))) {
    const start = match.index;
    if (match[0][0] !== '<') {
      const marker = match[0];
      if (escaped(text, start, '\\')) continue;
      const fenced =
        marker.length >= 3 &&
        /^ {0,3}$/.test(text.slice(text.lastIndexOf('\n', start - 1) + 1, start));
      if (!fenced && marker[0] !== '`') continue;
      const close = fenced
        ? new RegExp('^ {0,3}' + marker + '+[ \\t]*$', 'gm')
        : new RegExp('(?<!`)' + marker + '(?!`)', 'g');
      close.lastIndex = starts.lastIndex;
      const end = close.exec(text);
      if (!end && !fenced) continue;
      starts.lastIndex = end ? close.lastIndex : text.length;
      code.push({ start, end: starts.lastIndex, marker });
      continue;
    }
    if (match[0].startsWith('<!')) {
      if (!rules.htmlComments) continue;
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
    const standalone =
      (rules.htmlVoidElements && voidElements.has(name)) ||
      (rules.htmlSelfClosing &&
        token[0].endsWith('/>') &&
        !/\s[^\s=]+\s*=\s*[^\s"'<>]*\/>$/.test(token[0]) &&
        !pairedHtml.has(name));
    tokens.push({ start, end: tag.lastIndex, name, closing, standalone });
    starts.lastIndex = tag.lastIndex;
    if (
      rules.htmlRawText &&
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
  return {
    tokens: rules.htmlImplicitEnds ? closeOptionalElements(tokens, text.length) : tokens,
    code,
  };
}

/**
 * Close optional children before a new sibling or an explicit parent end.
 * Synthetic tokens are zero-width so original source positions never change.
 * @param {HtmlToken[]} tokens Source tokens.
 * @param {number} length Source length.
 */
function closeOptionalElements(tokens, length) {
  /** @type {string[]} */
  const stack = [];
  /** @type {HtmlToken[]} */
  const result = [];
  /** @param {number} pos Position of the implied closing tag. */
  function close(pos) {
    const name = stack.pop();
    if (name && (name === 'p' || optionalEnds.has(name))) {
      result.push({ start: pos, end: pos, name, closing: true, standalone: false });
    }
  }
  for (const token of tokens) {
    const { name, start } = token;
    if (name && token.closing) {
      const index = stack.lastIndexOf(name);
      if (index >= 0) {
        while (stack.length > index + 1) close(start);
        stack.pop();
      }
    } else if (name) {
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (!(top === 'p' ? paragraphBreaks.has(name) : optionalEnds.get(top)?.includes(name)))
          break;
        close(start);
      }
      if (!token.standalone) stack.push(name);
    }
    result.push(token);
  }
  while (stack.length) close(length);
  return result;
}

/**
 * @param {HtmlToken[]} tokens Source tokens.
 * @param {string} name Requested element.
 * @param {boolean} standalone Treat opening tags alone as matches.
 */
function htmlRanges(tokens, name, standalone) {
  /** @type {TemplateRange[]} */
  const ranges = [];
  /** @type {HtmlToken[]} */
  const stack = [];
  for (const token of tokens) {
    if (token.name !== name) continue;
    if (token.closing) {
      const entry = stack.pop();
      if (entry)
        ranges.push({ start: entry.start, from: entry.end, to: token.start, end: token.end });
    } else if (standalone || token.standalone) {
      ranges.push({ start: token.start, from: token.end, to: token.end, end: token.end });
    } else stack.push(token);
  }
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
 * Index balanced suffixes once. An unmatched outer pair does not invalidate inner pairs.
 * @param {string} text Source.
 * @param {[string,string]} suffix Opening and closing strings.
 * @param {string|false} escape Escape character.
 */
function suffixEnds(text, [left, right], escape) {
  /** @type {Map<number,number>} */
  const ends = new Map();
  /** @type {number[]} */
  const stack = [];
  for (let i = 0; i < text.length;) {
    if (escape && text[i] === escape) {
      i += 2;
      continue;
    }
    if (stack.length && text.startsWith(right, i)) {
      const start = stack.pop();
      i += right.length;
      if (start !== undefined) ends.set(start, i);
    } else if (text.startsWith(left, i)) {
      stack.push(i);
      i += left.length;
    } else if (stack.length && (text[i] === '"' || text[i] === "'") && /\s/.test(text[i - 1])) {
      const quote = text[i++];
      while (i < text.length && text[i] !== quote && !/[\r\n]/.test(text[i])) {
        i += escape && text[i] === escape ? 2 : 1;
      }
      if (text[i] === quote) i++;
    } else i++;
  }
  return ends;
}

/**
 * @param {string} text Source.
 * @param {Extract<Template,{open:string}>} spec Literal markers.
 * @param {HtmlToken[]} tokens HTML syntax to skip.
 * @param {{start:number,end:number,marker:string}[]} code Code spans.
 * @param {ProcessingRules} rules Effective settings.
 * @param {Set<number>} paired Positions claimed by wider paired markers.
 */
function markdownRanges(text, spec, tokens, code, rules, paired) {
  const { open, close, options } = spec;
  const { lineStart = false, lineEnd = false, suffix } = options;
  const escape = rules.markdownEscapes ? (options.escape ?? '\\') : false;
  const ends = suffix && suffixEnds(text, suffix, escape);
  const exact = rules.markdownExact && options.exact !== false;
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
      !paired.has(i) &&
      // A doubled run next to whitespace can open or close a wider nested marker.
      !/\s/.test(text[i - 1]) &&
      !/\s/.test(text[i + 2 * open.length]) &&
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
      if (ends) {
        const suffixEnd = ends.get(end);
        if (suffixEnd === undefined) {
          i = end;
          continue;
        }
        end = suffixEnd;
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
 * @since — v1.30.11
 */
class TinyProcessTextFilter {
  #destroyed = false;

  /**
   * @returns {boolean} Whether this instance has been destroyed.
   * @since — v1.30.12
   */
  get destroyed() {
    return this.#destroyed;
  }

  /** @type {RegisteredRule[]} */
  #filters = [];

  /** @type {Map<string, EscapePlugin>} */
  #escapes = new Map();

  /** @type {WeakMap<TextFilterResult, EscapeHistory>} */
  #history = new WeakMap();

  /**
   * List installed escape IDs in execution order.
   * @returns {string[]} Detached list.
   * @since — v1.30.12
   */
  get escapes() {
    checkDestroy(this.#destroyed);
    return [...this.#escapes.keys()];
  }

  /**
   * Register a synchronous escape plugin for this instance.
   * @param {string} id Unique plugin ID.
   * @param {EscapePlugin} handler Text transformation with an optional inverse function.
   * @param {number} [index] Zero-based insertion position. Defaults to the end.
   * @returns {this} This filter for chaining.
   * @since — v1.30.12
   */
  registerEscape(id, handler, index = this.#escapes.size) {
    checkDestroy(this.#destroyed);
    if (typeof id !== 'string' || !id.trim() || typeof handler !== 'function')
      throw new TypeError('Expected an escape ID and a function.');
    if (
      Object.hasOwn(handler, 'inverse') &&
      handler.inverse !== undefined &&
      typeof handler.inverse !== 'function'
    )
      throw new TypeError('Expected an inverse function.');
    if (this.#escapes.has(id)) throw new Error('Escape already registered: ' + id);
    if (!Number.isInteger(index) || index < 0 || index > this.#escapes.size)
      throw new RangeError('Invalid escape insertion index.');
    if (index === this.#escapes.size) this.#escapes.set(id, handler);
    else {
      const entries = [...this.#escapes];
      entries.splice(index, 0, [id, handler]);
      this.#escapes = new Map(entries);
    }
    return this;
  }

  /**
   * @param {string} id Escape ID.
   * @returns {boolean} Whether the plugin is registered.
   * @since — v1.30.12
   */
  hasEscape(id) {
    checkDestroy(this.#destroyed);
    return this.#escapes.has(id);
  }

  /**
   * @param {string} id Escape ID.
   * @returns {boolean} Whether the plugin was removed.
   * @since — v1.30.12
   */
  unregisterEscape(id) {
    checkDestroy(this.#destroyed);
    return this.#escapes.delete(id);
  }

  /**
   * Remove all escape plugins without changing category filters.
   * @returns {this} This filter for chaining.
   * @since — v1.30.12
   */
  clearEscapes() {
    checkDestroy(this.#destroyed);
    this.#escapes.clear();
    return this;
  }

  /**
   * Run one registered plugin independently of text processing.
   * @param {string} id Escape ID.
   * @param {string} source Input text.
   * @param {unknown} [options] Options forwarded to the plugin.
   * @returns {string} Escaped text.
   * @since — v1.30.12
   */
  escape(id, source, options) {
    checkDestroy(this.#destroyed);
    const handler = this.#escapes.get(id);
    if (!handler) throw new RangeError('Unknown escape: ' + id);
    if (typeof source !== 'string') throw new TypeError('Expected a string.');
    const result = handler(source, options);
    if (typeof result !== 'string') throw new TypeError('Escape plugins must return a string.');
    return result;
  }

  /**
   * Change the default order without adding or removing plugins.
   * @param {readonly string[]} ids All installed IDs exactly once.
   * @returns {this} This filter for chaining.
   * @since — v1.30.12
   */
  setEscapeOrder(ids) {
    checkDestroy(this.#destroyed);
    if (!Array.isArray(ids) || ids.length !== this.#escapes.size)
      throw new RangeError('Expected all installed escape IDs.');
    this.#escapes = this.#selectEscapes(ids);
    return this;
  }

  /**
   * @param {readonly string[]} ids Ordered plugin IDs.
   * @returns {Map<string, EscapePlugin>} Validated selection.
   * @since — v1.30.12
   */
  #selectEscapes(ids) {
    if (!Array.isArray(ids)) throw new TypeError('Expected an array of escape IDs.');
    const selected = new Map();
    for (const id of ids) {
      const handler = this.#escapes.get(id);
      if (!handler || selected.has(id)) throw new RangeError('Unknown or duplicate escape ID.');
      selected.set(id, handler);
    }
    return selected;
  }

  /**
   * Snapshot the pipeline once per call, including for an entire batch.
   * @param {ProcessOptions} [options] Processing and escape overrides.
   * @returns {{rules:ProcessingRules, apply:(text:string)=>string, restore?:EscapeHistory['restore']}} Effective input processing.
   * @since — v1.30.12
   */
  #prepare(options) {
    if (options !== undefined && !isValidObj(options))
      throw new TypeError('Expected processing options.');
    const { escapes, escapeOptions = {}, ...overrides } = { __proto__: null, ...options };
    const rules = options === undefined ? this.#rules : resolveRules(overrides, this.#rules);
    if (!isValidObj(escapeOptions)) throw new TypeError('Expected options keyed by escape ID.');
    const selected = escapes === undefined ? this.#escapes : this.#selectEscapes(escapes);
    const steps = Array.from(selected, ([id, handler]) => ({
      handler,
      config: Object.hasOwn(escapeOptions, id) ? escapeOptions[id] : undefined,
    }));
    const inverses = steps
      .flatMap(({ handler, config }) => {
        const inverse = Object.hasOwn(handler, 'inverse') ? handler.inverse : undefined;
        return inverse ? [{ inverse, config }] : [];
      })
      .reverse();
    return {
      rules,
      restore: inverses.length
        ? (text) => {
            for (const { inverse, config } of inverses) {
              text = inverse(text, config);
              if (typeof text !== 'string')
                throw new TypeError('Inverse escapes must return a string.');
            }
            return text;
          }
        : undefined,
      apply(text) {
        if (typeof text !== 'string') throw new TypeError('Expected a string.');
        for (const { handler, config } of steps) {
          text = handler(text, config);
          if (typeof text !== 'string') throw new TypeError('Escape plugins must return a string.');
        }
        return text;
      },
    };
  }

  /** @type {ProcessingRules} */
  #rules;

  /**
   * Start with no registered categories and all processing switches enabled.
   * @param {ProcessingOptions} [rules] Defaults for this instance.
   */
  constructor(rules = {}) {
    this.#rules = resolveRules(rules);
  }

  /**
   * Return a copy of the active processing rules and category overrides.
   * @returns {ProcessingRules} Instance settings.
   * @since — v1.30.11
   */
  get rules() {
    checkDestroy(this.#destroyed);
    return resolveRules({}, this.#rules);
  }

  /**
   * Return a detached snapshot of registered filters in registration order.
   * @returns {RegisteredRule[]} Cloned patterns, template options and category settings.
   * @since — v1.30.11
   */
  get filters() {
    checkDestroy(this.#destroyed);
    return this.#filters.map((rule) => {
      const copy = structuredClone(rule);
      // WeakMap associations do not survive cloning. Keep the template private
      // so editing the snapshot cannot change a subsequent registration.
      if (rule.template) templates.set(copy.pattern, rule.template);
      return copy;
    });
  }

  /**
   * Append one or more expressions to a category in registration order.
   * @param {string} id Category name.
   * @param {RegExp|RegExp[]} patterns Expressions to scan across the source.
   * @param {boolean} [includeTags=false] Count and return the entire match as text.
   * @param {RegistrationOptions} [options] Priority and nesting controls.
   * @returns {this} This filter for chaining.
   * @since — v1.30.11
   */
  register(id, patterns, includeTags = false, options = {}) {
    checkDestroy(this.#destroyed);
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
   * @since — v1.30.11
   */
  unregister(id) {
    checkDestroy(this.#destroyed);
    const size = this.#filters.length;
    this.#filters = this.#filters.filter((entry) => entry.id !== id);
    return size !== this.#filters.length;
  }

  /**
   * Remove all registered categories.
   * @since — v1.30.11
   */
  clear() {
    checkDestroy(this.#destroyed);
    this.#filters.length = 0;
  }

  /**
   * Match HTML elements, including quoted attributes and nested elements when registered.
   * @param {string} tag Element name without brackets.
   * @param {boolean} [standalone=false] Match opening tags alone. Void tags always stand alone.
   * @returns {RegExp} Case-insensitive element pattern.
   * @since — v1.30.11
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
   * @since — v1.30.11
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
   * Apply selected escapes and classify the resulting string.
   * @param {string} text Source text.
   * @param {ProcessOptions} [options] Rule and escape overrides for this call only.
   * @returns {TextFilterResult} Counts, ranges and groups.
   * @since — v1.30.11
   */
  process(text, options) {
    checkDestroy(this.#destroyed);
    const input = this.#prepare(options);
    const result = this.#process(input.apply(text), input.rules);
    if (input.restore) this.#history.set(result, { restore: input.restore });
    return result;
  }

  /**
   * @param {string} text Source text.
   * @param {ProcessingRules} rules Effective settings for this input.
   * @param {ReplacementRange[]} [ranges] Collect contiguous counted ranges before merging.
   * @param {ReplaceOptions['onTrace']} [trace] Observe candidate selection.
   * @returns {TextFilterResult} Counts, ranges and groups.
   * @since — v1.30.11
   */
  #process(text, rules, ranges, trace) {
    if (typeof text !== 'string') throw new TypeError('Expected a string.');
    /** @type {Map<string, string[]>} */
    const groups = new Map([['unfiltered', []]]);
    /** @type {Hit[]} */
    const matches = [];
    const active = this.#filters.filter(({ id, template }) => {
      if (!groups.has(id)) groups.set(id, []);
      if (rules.categories[id] === false) return false;
      return !template ? rules.regexp : 'tag' in template ? rules.html : rules.markdown;
    });
    trace?.({
      type: 'start',
      source: text,
      rules: structuredClone(rules),
      active: active.map((rule) => rule.id),
    });
    const markdown = active.flatMap(({ template }) =>
      template && 'open' in template ? [template] : [],
    );
    const hasMarkdown = markdown.length > 0;
    const hasHtml = active.some(({ template }) => template && 'tag' in template);
    const { tokens, code } =
      hasHtml || hasMarkdown
        ? tokenizeHtml(text, rules.ignoreCode && hasMarkdown, rules)
        : { tokens: [], code: [] };
    // Resolve wider markers first, but emit their matches in registration order.
    /** @type {Map<Template,TemplateRange[]>} */
    const scanned = new Map();
    /** @type {Set<number>} */
    const paired = new Set();
    for (const spec of markdown.sort((a, b) => b.open.length - a.open.length)) {
      if (scanned.has(spec)) continue;
      const ranges = markdownRanges(
        text,
        spec,
        rules.markdownSkipHtml ? tokens : [],
        code,
        rules,
        paired,
      );
      scanned.set(spec, ranges);
      if (spec.open === spec.close && spec.open.length > 1 && !spec.options.lineEnd) {
        for (const range of ranges) {
          paired.add(range.start);
          paired.add(range.to);
        }
      }
    }
    for (const rule of active) {
      const { pattern, template } = rule;
      if (template) {
        const ranges =
          'tag' in template
            ? htmlRanges(tokens, template.tag, template.standalone)
            : (scanned.get(template) ?? []);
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
    matches.sort(
      (a, b) => a.start - b.start || (rules.priority ? b.rule.priority - a.rule.priority : 0),
    );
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
      const value = !rules.captures || owner?.rule.includeTags ? rawText : content;
      const characters = [...value].length;
      const tagCharacters = rawText === content ? 0 : [...rawText].length - [...content].length;
      const previous = vectorData.at(-1);
      if (
        rules.mergeNested &&
        owner &&
        previous &&
        previousRoot === stack[0] &&
        previous.filterId === filterId
      ) {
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
      // A merged segment may contain several captures separated by markup.
      if (
        ranges &&
        (value.length ||
          (owner && owner.from === owner.to && owner.start === offset && owner.end === end))
      ) {
        const from = value === rawText ? offset : Math.max(offset, owner?.from ?? offset);
        ranges.push({ index: vectorData.length - 1, from, to: from + value.length });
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
      const rejected =
        parent &&
        (!rules.nested ||
          !parent.rule.nested ||
          parent.rule.includeTags ||
          hit.start === parent.start ||
          hit.start < parent.from ||
          hit.end > parent.to);
      if (trace) {
        const { start, end, from, to, rule } = hit;
        trace({ type: rejected ? 'reject' : 'accept', filterId: rule.id, start, end, from, to });
      }
      if (rejected) continue;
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
   * @param {ProcessOptions} [options] Overrides shared by every input in this batch.
   * @returns {TextFilterResult & {totalSegments: number, totalTagCharacters: number, results: TextFilterResult[]}}
   * Combined counts and groups, offsets relative to the joined source, and individual results.
   * @since — v1.30.11
   */
  processMany(texts, options) {
    checkDestroy(this.#destroyed);
    const input = this.#prepare(options);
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
    for (const source of texts) {
      const text = input.apply(source);
      const result = this.#process(text, input.rules);
      if (input.restore) this.#history.set(result, { restore: input.restore });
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
    const batch = {
      totalCharacters,
      totalSegments: vectorData.length,
      totalTagCharacters,
      stats,
      characterStats,
      vectorData,
      separatedTexts,
      results,
    };
    if (input.restore)
      this.#history.set(batch, {
        restore: input.restore,
        lengths: results.map((result) => result.vectorData.length),
      });
    return batch;
  }

  /**
   * Transform classified source ranges once, then reconstruct the string with unprocess().
   * A callback sees every range, including unfiltered text. Return undefined to keep it.
   * @param {string} text Source text.
   * @param {TextReplacer|Record<string,string|TextReplacer>} replacements Callback or category handlers.
   * @param {ReplaceOptions} [options] Target field, processing rules and trace observer.
   * @returns {string} Reconstructed text with literal substitutions.
   * @since — v1.30.11
   */
  replace(text, replacements, options = {}) {
    checkDestroy(this.#destroyed);
    if (!isValidObj(options)) throw new TypeError('Expected replacement options.');
    const ownOptions = { __proto__: null, ...options };
    const { field = 'text', rules = {}, onTrace, escapes, escapeOptions } = ownOptions;
    if (field !== 'text' && field !== 'rawText') throw new RangeError('Expected rawText or text.');
    if (onTrace !== undefined && typeof onTrace !== 'function')
      throw new TypeError('Expected an onTrace function.');
    if (
      typeof replacements !== 'function' &&
      (!isValidObj(replacements) ||
        Object.values(replacements).some(
          (item) => typeof item !== 'string' && typeof item !== 'function',
        ))
    ) {
      throw new TypeError('Expected a callback or category IDs mapped to strings or callbacks.');
    }
    /** @type {ReplacementRange[]} */
    const ranges = [];
    if (!isValidObj(rules)) throw new TypeError('Expected processing rules.');
    const input = this.#prepare({
      ...rules,
      escapes,
      escapeOptions,
    });
    text = input.apply(text);
    const result = this.#process(text, input.rules, field === 'text' ? ranges : undefined, onTrace);
    onTrace?.({ type: 'processed', result: structuredClone(result) });
    if (field === 'rawText') {
      result.vectorData.forEach(({ start, end }, index) =>
        ranges.push({ index, from: start, to: end }),
      );
    }

    // Splice original slices in order so edits never shift subsequent source offsets.
    let next = 0;
    const vectorData = result.vectorData.map((segment, index) => {
      let cursor = segment.start;
      let rawText = '';
      while (ranges[next]?.index === index) {
        const { from, to } = ranges[next++];
        const before = text.slice(from, to);
        const handler =
          typeof replacements === 'function'
            ? replacements
            : Object.hasOwn(replacements, segment.filterId)
              ? replacements[segment.filterId]
              : undefined;
        const context = { source: text, index, from, to, segment: { ...segment } };
        const replacement = typeof handler === 'function' ? handler(before, context) : handler;
        if (replacement !== undefined && typeof replacement !== 'string') {
          throw new TypeError('Replacement callbacks must return a string or undefined.');
        }
        const after = replacement ?? before;
        onTrace?.({
          type: replacement === undefined ? 'keep' : 'replace',
          source: text,
          index,
          from,
          to,
          segment: { ...segment },
          before,
          after,
        });
        rawText += text.slice(cursor, from) + after;
        cursor = to;
      }
      return { ...segment, rawText: rawText + text.slice(cursor, segment.end) };
    });
    const output = this.unprocess({ ...result, vectorData });
    onTrace?.({ type: 'done', output });
    return output;
  }

  /**
   * Join the ordered segments of a processed result without running filters again.
   * @param {TextFilterResult} result Output of process().
   * @param {'rawText'|'text'|boolean} [field='rawText'] Field to join, or a boolean shorthand for rawText.
   * @param {boolean} [applyEscapes=false] Run the current escapes once after joining.
   * @param {UnprocessOptions} [options] Restore recorded inverses by default unless applying output escapes.
   * Set restore to false to keep the classified representation.
   * @returns {string} Reconstructed string.
   * @since — v1.30.11
   */
  unprocess(result, field = 'rawText', applyEscapes = false, options) {
    checkDestroy(this.#destroyed);
    if (typeof field === 'boolean') {
      applyEscapes = field;
      field = 'rawText';
    }
    if (typeof applyEscapes !== 'boolean') throw new TypeError('Expected a boolean escape flag.');
    if (field !== 'rawText' && field !== 'text') {
      throw new RangeError('Expected rawText or text.');
    }
    if (options !== undefined && !isValidObj(options))
      throw new TypeError('Expected output options.');
    const { restore = !applyEscapes, ...output } = { __proto__: null, ...options };
    if (typeof restore !== 'boolean') throw new TypeError('Expected a boolean restore flag.');
    const history = restore ? this.#history.get(result) : undefined;
    const parts = result.vectorData.map((segment) => segment[field]);
    let joined;
    if (history?.lengths) {
      // Restore each input separately, even when an escape produced an empty string.
      let start = 0;
      joined = history.lengths
        .map((length) => {
          const end = start + length;
          const value = history.restore(parts.slice(start, end).join(''));
          start = end;
          return value;
        })
        .join('');
    } else {
      joined = parts.join('');
      if (history) joined = history.restore(joined);
    }
    return applyEscapes ? this.#prepare(output).apply(joined) : joined;
  }
  /**
   * Release registered filters, plugins, rules and inverse history permanently.
   * Repeated calls are safe.
   * @returns {void}
   * @since — v1.30.12
   */
  destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#filters = [];
    this.#escapes.clear();
    this.#history = new WeakMap();
    this.#rules = resolveRules({});
  }
}

export default TinyProcessTextFilter;
