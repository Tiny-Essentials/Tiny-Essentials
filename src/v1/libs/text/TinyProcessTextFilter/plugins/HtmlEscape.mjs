import { isJsonObject } from '../../../../basics/objChecker.mjs';

/**
 * @typedef {object} HtmlTagContext
 * @property {string} name Lowercase tag name.
 * @property {string} raw Original tag with attributes.
 * @property {boolean} closing Whether this is an end tag.
 * @property {number} start Inclusive UTF-16 offset.
 * @property {number} end Exclusive UTF-16 offset.
 * @property {string} source Original input.
 */
/** @typedef {string[] | ((tag:HtmlTagContext)=>boolean)} HtmlPolicy */
/**
 * @typedef {object} HtmlEscapeOptions
 * @property {HtmlPolicy} [blacklist] Tags to escape. Defaults to every tag.
 * @property {HtmlPolicy} [whitelist] Trusted tags to preserve, including their attributes.
 */

/** @type {Record<string,string>} */
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** @param {string} text Literal HTML text. */
function encode(text) {
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

/**
 * @param {HtmlPolicy|undefined} policy Tag names or a synchronous predicate.
 * @param {boolean} fallback Decision when omitted.
 * @returns {(tag:HtmlTagContext)=>boolean} Compiled decision.
 */
function compilePolicy(policy, fallback) {
  if (policy === undefined) return () => fallback;
  if (typeof policy === 'function')
    return (tag) => {
      const decision = policy(tag);
      if (typeof decision !== 'boolean')
        throw new TypeError('HTML predicates must return a boolean.');
      return decision;
    };
  if (!Array.isArray(policy)) throw new TypeError('Expected tag names or an HTML predicate.');
  const names = new Set();
  for (const name of policy) {
    if (typeof name !== 'string' || !/^[a-z][^\s/<>"'=\x60\x00-\x1f]*$/i.test(name))
      throw new TypeError('Invalid HTML tag name.');
    names.add(name.toLowerCase());
  }
  return (tag) => names.has(tag.name);
}

/**
 * Encode literal HTML text. Whitelisted tags are trusted verbatim, including attributes.
 * @param {string} source Original input.
 * @param {HtmlEscapeOptions} [options] Per-call tag policies.
 * @returns {string} HTML text with selected tags escaped.
 * @since — v1.30.12
 */
export default function HtmlEscape(source, options = {}) {
  if (typeof source !== 'string' || !isJsonObject(options))
    throw new TypeError('Expected text and HTML escape options.');
  // Only explicit settings may relax the default encoding policy.
  const blacklist = Object.hasOwn(options, 'blacklist') ? options.blacklist : undefined;
  const whitelist = Object.hasOwn(options, 'whitelist') ? options.whitelist : undefined;
  if (blacklist === undefined && whitelist === undefined) return encode(source);
  const blocked = compilePolicy(blacklist, true);
  const allowed = compilePolicy(whitelist, false);
  // Skip comments and declarations as a unit. Only complete tags can bypass encoding.
  const tokens =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[!?](?:[^<>"']|"[^"]*"|'[^']*')*>|<\/?([a-z][^\s/<>"'=\x60\x00-\x1f]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  // Only well-delimited attributes may cross the trusted-tag boundary.
  const attribute =
    /[\t\n\f\r ]+[^\s"'<>\x60=\/\x00-\x1f]+(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\s"'<>\x60=]+))?/y;
  const boundary = /[\t\n\f\r ]*\/?>$/y;
  let cursor = 0;
  let output = '';
  for (const match of source.matchAll(tokens)) {
    if (!match[1]) continue;
    const start = match.index;
    const raw = match[0];
    if (raw.includes('\0')) continue;
    const closing = raw.startsWith('</');
    let position = (closing ? 2 : 1) + match[1].length;
    if (!closing) {
      attribute.lastIndex = position;
      while (attribute.test(raw)) position = attribute.lastIndex;
    }
    boundary.lastIndex = position;
    if (!boundary.test(raw) || (closing && raw.endsWith('/>'))) continue;
    const end = start + raw.length;
    const tag = Object.freeze({
      name: match[1].toLowerCase(),
      raw,
      closing,
      start,
      end,
      source,
    });
    if (blocked(tag) && !allowed(tag)) continue;
    output += encode(source.slice(cursor, start)) + raw;
    cursor = end;
  }
  return output + encode(source.slice(cursor));
}

const decoded = new Map(Object.entries(entities).map(([character, entity]) => [entity, character]));

/**
 * Decode one encoding pass, leaving trusted tags and their attributes intact.
 * @param {string} source Encoded text.
 * @returns {string} Restored literal text.
 */
HtmlEscape.inverse = function (source) {
  if (typeof source !== 'string') throw new TypeError('Expected encoded HTML text.');
  return source.replace(
    /<(?:[^<>"']|"[^"]*"|'[^']*')*>|&(?:amp|lt|gt|quot|#39);/g,
    (token) => decoded.get(token) ?? token,
  );
};
