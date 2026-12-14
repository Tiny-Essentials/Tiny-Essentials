import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlScript is a helper class for creating and managing <script> elements.
 * Supports both inline and external scripts, with attributes for async, defer, modules, etc.
 *
 * @extends TinyHtmlTemplate<HTMLScriptElement>
 * @since — v1.24.1
 */
class TinyHtmlScript extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlScript instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.src] - URI of an external script.
   * @param {string} [config.type] - The type of script (e.g., "module", "importmap", "speculationrules", or JS MIME type).
   * @param {boolean} [config.async=false] - Whether the script should be executed asynchronously (requires src).
   * @param {boolean} [config.defer=false] - Whether the script should be deferred until after parsing (requires src).
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class.
   * @param {string} [config.content=""] - Inline script content (ignored if src is provided).
   * @param {string[]} [config.blocking] - Space-separated list of blocking tokens (currently only "render").
   * @param {"anonymous" | "use-credentials"} [config.crossorigin] - CORS setting ("anonymous" or "use-credentials").
   * @param {"auto"|"high"|"low"} [config.fetchpriority="auto"] - Fetch priority.
   * @param {string} [config.integrity] - Subresource integrity hash (only valid with src).
   * @param {boolean} [config.nomodule=false] - Whether to prevent execution in browsers supporting modules.
   * @param {string} [config.nonce] - Cryptographic nonce for CSP.
   * @param {string} [config.referrerpolicy] - Referrer policy.
   */
  constructor({
    src,
    type,
    async = false,
    defer = false,
    tags = [],
    mainClass = '',
    content = '',
    blocking,
    crossorigin,
    fetchpriority = 'auto',
    integrity,
    nomodule = false,
    nonce,
    referrerpolicy,
  } = {}) {
    super(document.createElement('script'), tags, mainClass);

    if (src !== undefined) this.src = src;
    if (type !== undefined) this.type = type;
    this.async = async;
    this.defer = defer;
    if (blocking !== undefined) this.blocking = blocking;
    if (crossorigin !== undefined) this.crossorigin = crossorigin;
    this.fetchpriority = fetchpriority;
    if (integrity !== undefined) this.integrity = integrity;
    this.nomodule = nomodule;
    if (nonce !== undefined) this.nonce = nonce;
    if (referrerpolicy !== undefined) this.referrerpolicy = referrerpolicy;

    if (!src && content) this.content = content;
  }

  /**
   * Updates the element’s `src` property.
   * @param {string} src - New value for the element’s `src` property.
   * @since — v1.24.1
   */
  set src(src) {
    if (typeof src !== 'string') throw new TypeError('TinyHtmlScript: "src" must be a string.');
    this.setAttr('src', src);
  }
  /**
   * Reads the `src` attribute.
   * @returns {string|null} - Current value of the `src` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get src() {
    return this.attrString('src');
  }

  /**
   * Updates the element’s `type` property.
   * @param {string} type - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(type) {
    if (typeof type !== 'string') throw new TypeError('TinyHtmlScript: "type" must be a string.');
    this.setAttr('type', type);
  }
  /**
   * Reads the `type` attribute.
   * @returns {string|null} - Current value of the `type` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get type() {
    return this.attrString('type');
  }

  /**
   * Updates the element’s `async` property.
   * @param {boolean} async - New value for the element’s `async` property.
   * @since — v1.24.1
   */
  set async(async) {
    if (typeof async !== 'boolean')
      throw new TypeError('TinyHtmlScript: "async" must be a boolean.');
    if (async && !this.src) throw new Error('TinyHtmlScript: "async" requires a "src" attribute.');
    this.toggleProp('async', async);
  }
  /**
   * Reads the `async` flag.
   * @returns {boolean} - Current value of the `async` flag.
   * @since — v1.24.1
   */
  get async() {
    return this.hasProp('async');
  }

  /**
   * Updates the element’s `defer` property.
   * @param {boolean} defer - New value for the element’s `defer` property.
   * @since — v1.24.1
   */
  set defer(defer) {
    if (typeof defer !== 'boolean')
      throw new TypeError('TinyHtmlScript: "defer" must be a boolean.');
    if (defer && !this.src) throw new Error('TinyHtmlScript: "defer" requires a "src" attribute.');
    this.toggleProp('defer', defer);
  }
  /**
   * Reads the `defer` flag.
   * @returns {boolean} - Current value of the `defer` flag.
   * @since — v1.24.1
   */
  get defer() {
    return this.hasProp('defer');
  }

  /**
   * Updates the element’s `blocking` property.
   * @param {string[]} blocking - New value for the element’s `blocking` property.
   * @since — v1.24.1
   */
  set blocking(blocking) {
    for (const v of blocking) {
      if (v !== 'render') throw new Error(`TinyHtmlScript: invalid blocking token "${v}".`);
    }
    this.setAttr('blocking', blocking.join(' '));
  }
  /**
   * Reads the `blocking` attribute.
   * @returns {string[]|null} - Current value of the `blocking` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get blocking() {
    const val = this.attrString('blocking');
    return val ? val.split(/\s+/) : null;
  }

  /**
   * Updates the element’s `crossorigin` property.
   * @param {"anonymous"|"use-credentials"} crossorigin - New value for the element’s `crossorigin` property.
   * @since — v1.24.1
   */
  set crossorigin(crossorigin) {
    if (!['anonymous', 'use-credentials'].includes(crossorigin))
      throw new Error('TinyHtmlScript: "crossorigin" must be "anonymous" or "use-credentials".');
    this.setAttr('crossorigin', crossorigin);
  }
  /**
   * Reads the `crossorigin` attribute.
   * @returns {string|null} - Current value of the `crossorigin` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get crossorigin() {
    return this.attrString('crossorigin');
  }

  /**
   * Updates the element’s `fetchpriority` property.
   * @param {"auto"|"high"|"low"} fetchpriority - New value for the element’s `fetchpriority` property.
   * @since — v1.24.1
   */
  set fetchpriority(fetchpriority) {
    if (!['auto', 'high', 'low'].includes(fetchpriority))
      throw new Error('TinyHtmlScript: "fetchpriority" must be "auto", "high", or "low".');
    this.setAttr('fetchpriority', fetchpriority);
  }
  /**
   * Reads the `fetchpriority` attribute.
   * @returns {string|null} - Current value of the `fetchpriority` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get fetchpriority() {
    return this.attrString('fetchpriority');
  }

  /**
   * Updates the element’s `integrity` property.
   * @param {string} integrity - New value for the element’s `integrity` property.
   * @since — v1.24.1
   */
  set integrity(integrity) {
    if (!this.src) throw new Error('TinyHtmlScript: "integrity" requires "src".');
    if (typeof integrity !== 'string')
      throw new TypeError('TinyHtmlScript: "integrity" must be a string.');
    this.setAttr('integrity', integrity);
  }
  /**
   * Reads the `integrity` attribute.
   * @returns {string|null} - Current value of the `integrity` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get integrity() {
    return this.attrString('integrity');
  }

  /**
   * Updates the element’s `nomodule` property.
   * @param {boolean} nomodule - New value for the element’s `nomodule` property.
   * @since — v1.24.1
   */
  set nomodule(nomodule) {
    if (typeof nomodule !== 'boolean')
      throw new TypeError('TinyHtmlScript: "nomodule" must be a boolean.');
    this.toggleProp('nomodule', nomodule);
  }
  /**
   * Reads the `nomodule` flag.
   * @returns {boolean} - Current value of the `nomodule` flag.
   * @since — v1.24.1
   */
  get nomodule() {
    return this.hasProp('nomodule');
  }

  /**
   * Updates the element’s `nonce` property.
   * @param {string} nonce - New value for the element’s `nonce` property.
   * @since — v1.24.1
   */
  set nonce(nonce) {
    if (typeof nonce !== 'string') throw new TypeError('TinyHtmlScript: "nonce" must be a string.');
    this.setAttr('nonce', nonce);
  }
  /**
   * Reads the `nonce` attribute.
   * @returns {string|null} - Current value of the `nonce` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get nonce() {
    return this.attrString('nonce');
  }

  /**
   * Updates the element’s `referrerpolicy` property.
   * @param {string} referrerpolicy - New value for the element’s `referrerpolicy` property.
   * @since — v1.24.1
   */
  set referrerpolicy(referrerpolicy) {
    if (typeof referrerpolicy !== 'string')
      throw new TypeError('TinyHtmlScript: "referrerpolicy" must be a string.');
    this.setAttr('referrerpolicy', referrerpolicy);
  }
  /**
   * Reads the `referrerpolicy` attribute.
   * @returns {string|null} - Current value of the `referrerpolicy` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get referrerpolicy() {
    return this.attrString('referrerpolicy');
  }

  /**
   * Updates the element’s `content` property.
   * @param {string} code - New value for the element’s `content` property.
   * @since — v1.24.1
   */
  set content(code) {
    if (typeof code !== 'string')
      throw new TypeError('TinyHtmlScript: "content" must be a string.');
    if (this.src)
      throw new Error('TinyHtmlScript: Cannot set inline content when "src" is defined.');
    this._preHtmlElem('content').textContent = code;
  }
  /**
   * Reads the element’s `content` property.
   * @returns {string|null} - Current value of the element’s `content` property or `null` if unavailable.
   * @since — v1.24.1
   */
  get content() {
    return this._preHtmlElem('content').textContent || null;
  }
}

export default TinyHtmlScript;
