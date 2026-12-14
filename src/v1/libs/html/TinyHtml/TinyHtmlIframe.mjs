import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlIframe is a helper class for managing <iframe> elements.
 * It supports all standard attributes with validation and type safety.
 *
 * @example
 * const iframe = new TinyHtmlIframe({
 *   src: 'https://example.com',
 *   width: 600,
 *   height: 400,
 *   loading: 'lazy',
 *   sandbox: 'allow-scripts allow-same-origin',
 *   referrerpolicy: 'no-referrer',
 * });
 *
 * @extends TinyHtmlTemplate<HTMLIFrameElement>
 * @since — v1.24.1
 */
class TinyHtmlIframe extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlIframe instance with the specified configuration options.
   *
   * @param {Object} [config={}] - Configuration object for the iframe element.
   * @param {string} [config.src] - The URL of the page to embed inside the iframe.
   * @param {string} [config.srcdoc] - Inline HTML content to display inside the iframe (overrides `src` if provided).
   * @param {string} [config.name] - A name for the browsing context (used as the target for links or forms).
   * @param {string} [config.allow] - Permissions policy for the iframe (e.g., `"fullscreen; autoplay"`).
   * @param {boolean} [config.allowFullScreen=false] - Whether the iframe is allowed to display content in fullscreen mode.
   * @param {boolean} [config.browsingtopics] - Enables the Browsing Topics API.
   * @param {boolean} [config.credentialless] - Enables credentialless mode for cross-origin iframes.
   * @param {string} [config.csp] - Content Security Policy applied specifically to the iframe's content.
   * @param {string} [config.sandbox] - A space-separated list of sandboxing flags that restrict iframe capabilities.
   * @param {'no-referrer'|'no-referrer-when-downgrade'|'origin'|'origin-when-cross-origin'|'same-origin'|'strict-origin'|'strict-origin-when-cross-origin'|'unsafe-url'} [config.referrerpolicy] - Referrer policy to control the amount of referrer information sent.
   * @param {number|string} [config.width] - Width of the iframe in pixels or as a CSS dimension string (e.g., `"100%"`).
   * @param {number|string} [config.height] - Height of the iframe in pixels or as a CSS dimension string (e.g., `"500px"`).
   * @param {string} [config.title] - Accessible title for the iframe content.
   * @param {'lazy'|'eager'} [config.loading] - Loading strategy for the iframe. `"lazy"` defers loading until visible in the viewport.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Additional tags or identifiers for this instance.
   * @param {string} [config.mainClass=''] - A main CSS class applied to the iframe element.
   */
  constructor({
    src,
    srcdoc,
    name,
    allow,
    allowFullScreen = false,
    browsingtopics,
    credentialless,
    csp,
    sandbox,
    referrerpolicy,
    width,
    height,
    title,
    loading,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('iframe'), tags, mainClass);

    if (src !== undefined) this.src = src;
    if (srcdoc !== undefined) this.srcdoc = srcdoc;
    if (name !== undefined) this.name = name;
    if (allow !== undefined) this.allow = allow;
    this.allowFullScreen = allowFullScreen;
    if (browsingtopics !== undefined) this.browsingtopics = browsingtopics;
    if (credentialless !== undefined) this.credentialless = credentialless;
    if (csp !== undefined) this.csp = csp;
    if (sandbox !== undefined) this.sandbox = sandbox;
    if (referrerpolicy !== undefined) this.referrerpolicy = referrerpolicy;
    if (width !== undefined) this.setWidth(width);
    if (height !== undefined) this.setHeight(height);
    if (title !== undefined) this.title = title;
    if (loading !== undefined) this.loading = loading;
  }

  // --- attributes ---

  /**
   * Updates the element’s `src` property.
   * @param {string} src - New value for the element’s `src` property.
   * @since — v1.24.1
   */
  set src(src) {
    if (typeof src !== 'string') throw new TypeError('TinyIframe: "src" must be a string.');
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
   * Updates the element’s `srcdoc` property.
   * @param {string} srcdoc - New value for the element’s `srcdoc` property.
   * @since — v1.24.1
   */
  set srcdoc(srcdoc) {
    if (typeof srcdoc !== 'string') throw new TypeError('TinyIframe: "srcdoc" must be a string.');
    this.setAttr('srcdoc', srcdoc);
  }
  /**
   * Reads the `srcdoc` attribute.
   * @returns {string|null} - Current value of the `srcdoc` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get srcdoc() {
    return this.attrString('srcdoc');
  }

  /**
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string') throw new TypeError('TinyIframe: "name" must be a string.');
    this.setAttr('name', name);
  }
  /**
   * Reads the `name` attribute.
   * @returns {string|null} - Current value of the `name` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get name() {
    return this.attrString('name');
  }

  /**
   * Updates the element’s `allow` property.
   * @param {string} allow - New value for the element’s `allow` property.
   * @since — v1.24.1
   */
  set allow(allow) {
    if (typeof allow !== 'string') throw new TypeError('TinyIframe: "allow" must be a string.');
    this.setAttr('allow', allow);
  }
  /**
   * Reads the `allow` attribute.
   * @returns {string|null} - Current value of the `allow` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get allow() {
    return this.attrString('allow');
  }

  /**
   * Updates the element’s `allowFullScreen` property.
   * @param {boolean} allowFullScreen - New value for the element’s `allowFullScreen` property.
   * @since — v1.24.1
   */
  set allowFullScreen(allowFullScreen) {
    if (typeof allowFullScreen !== 'boolean')
      throw new TypeError('TinyIframe: "allowFullScreen" must be a boolean.');
    if (allowFullScreen) this.addProp('allowfullscreen');
    else this.removeProp('allowfullscreen');
  }
  /**
   * Reads the `allowfullscreen` flag.
   * @returns {boolean} - Current value of the `allowfullscreen` flag.
   * @since — v1.24.1
   */
  get allowFullScreen() {
    return this.hasProp('allowfullscreen');
  }

  /**
   * Updates the element’s `browsingtopics` property.
   * @param {boolean} browsingtopics - New value for the element’s `browsingtopics` property.
   * @since — v1.24.1
   */
  set browsingtopics(browsingtopics) {
    if (typeof browsingtopics !== 'boolean')
      throw new TypeError('TinyIframe: "browsingtopics" must be a boolean.');
    if (browsingtopics) this.addProp('browsingtopics');
    else this.removeProp('browsingtopics');
  }
  /**
   * Reads the `browsingtopics` flag.
   * @returns {boolean} - Current value of the `browsingtopics` flag.
   * @since — v1.24.1
   */
  get browsingtopics() {
    return this.hasProp('browsingtopics');
  }

  /**
   * Updates the element’s `credentialless` property.
   * @param {boolean} credentialless - New value for the element’s `credentialless` property.
   * @since — v1.24.1
   */
  set credentialless(credentialless) {
    if (typeof credentialless !== 'boolean')
      throw new TypeError('TinyIframe: "credentialless" must be a boolean.');
    if (credentialless) this.addProp('credentialless');
    else this.removeProp('credentialless');
  }
  /**
   * Reads the `credentialless` flag.
   * @returns {boolean} - Current value of the `credentialless` flag.
   * @since — v1.24.1
   */
  get credentialless() {
    return this.hasProp('credentialless');
  }

  /**
   * Updates the element’s `csp` property.
   * @param {string} csp - New value for the element’s `csp` property.
   * @since — v1.24.1
   */
  set csp(csp) {
    if (typeof csp !== 'string') throw new TypeError('TinyIframe: "csp" must be a string.');
    this.setAttr('csp', csp);
  }
  /**
   * Reads the `csp` attribute.
   * @returns {string|null} - Current value of the `csp` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get csp() {
    return this.attrString('csp');
  }

  /**
   * Updates the element’s `sandbox` property.
   * @param {string} sandbox - New value for the element’s `sandbox` property.
   * @since — v1.24.1
   */
  set sandbox(sandbox) {
    if (typeof sandbox !== 'string')
      throw new TypeError('TinyIframe: "sandbox" must be a string (space-separated tokens).');
    this.setAttr('sandbox', sandbox);
  }
  /**
   * Reads the `sandbox` attribute.
   * @returns {string|null} - Current value of the `sandbox` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get sandbox() {
    return this.attrString('sandbox');
  }

  /**
   * Updates the element’s `referrerpolicy` property.
   * @param {string} referrerpolicy - New value for the element’s `referrerpolicy` property.
   * @since — v1.24.1
   */
  set referrerpolicy(referrerpolicy) {
    const valid = [
      'no-referrer',
      'no-referrer-when-downgrade',
      'origin',
      'origin-when-cross-origin',
      'same-origin',
      'strict-origin',
      'strict-origin-when-cross-origin',
      'unsafe-url',
    ];
    if (!valid.includes(referrerpolicy))
      throw new TypeError(`TinyIframe: "referrerpolicy" must be one of: ${valid.join(', ')}.`);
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
   * Updates the element’s `title` property.
   * @param {string} title - New value for the element’s `title` property.
   * @since — v1.24.1
   */
  set title(title) {
    if (typeof title !== 'string') throw new TypeError('TinyIframe: "title" must be a string.');
    this.setAttr('title', title);
  }
  /**
   * Reads the `title` attribute.
   * @returns {string|null} - Current value of the `title` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get title() {
    return this.attrString('title');
  }

  /**
   * Updates the element’s `loading` property.
   * @param {'lazy'|'eager'} loading - New value for the element’s `loading` property.
   * @since — v1.24.1
   */
  set loading(loading) {
    const valid = ['lazy', 'eager'];
    if (!valid.includes(loading))
      throw new TypeError(`TinyIframe: "loading" must be one of: ${valid.join(', ')}.`);
    this.setAttr('loading', loading);
  }
  /**
   * Reads the `loading` attribute.
   * @returns {string|null} - Current value of the `loading` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get loading() {
    return this.attrString('loading');
  }
}

export default TinyHtmlIframe;
