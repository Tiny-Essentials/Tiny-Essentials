import TinyHtml from '../TinyHtml.mjs';
import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlAnchor is a helper class for managing <a> elements.
 * It provides strongly-typed getters and setters for attributes like href,
 * target, rel, hreflang, referrerpolicy, and more.
 *
 * @example
 * const link = new TinyHtmlAnchor({
 *   href: 'https://example.com',
 *   label: 'Visit Example',
 *   target: '_blank',
 *   rel: 'noopener noreferrer'
 * });
 *
 * @extends TinyHtmlTemplate<HTMLAnchorElement>
 * @since — v1.24.1
 */
class TinyHtmlAnchor extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlAnchor instance.
   * @param {Object} config - Configuration object.
   * @param {string} config.href - Link URL (required).
   * @param {string|Element|TinyHtml<any>} [config.label] - Link text or HTML.
   * @param {string} [config.target] - Target attribute.
   * @param {string} [config.rel] - Relationship of the linked resource.
   * @param {string} [config.hreflang] - Language of the linked resource.
   * @param {string} [config.ping] - URLs to send pings to.
   * @param {'no-referrer'|'no-referrer-when-downgrade'|'origin'|'origin-when-cross-origin'|'same-origin'|'strict-origin'|'strict-origin-when-cross-origin'|'unsafe-url'} [config.referrerpolicy] - Referrer policy.
   * @param {string} [config.type] - MIME type of the linked resource.
   * @param {string|boolean} [config.download] - Download filename (or boolean to enable).
   * @param {boolean} [config.allowHtml=false] - Whether to allow HTML inside the link.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is invalid.
   */
  constructor({
    href,
    label,
    target,
    rel,
    hreflang,
    ping,
    referrerpolicy,
    type,
    download,
    allowHtml = false,
    tags = [],
    mainClass = '',
  }) {
    super(document.createElement('a'), tags, mainClass);

    if (typeof href !== 'string' || !href.trim())
      throw new TypeError('TinyHtmlAnchor: "href" must be a non-empty string.');
    this.href = href;

    if (target !== undefined) this.target = target;
    if (rel !== undefined) this.rel = rel;
    if (hreflang !== undefined) this.hreflang = hreflang;
    if (ping !== undefined) this.ping = ping;
    if (referrerpolicy !== undefined) this.referrerpolicy = referrerpolicy;
    if (type !== undefined) this.type = type;
    if (download !== undefined) this.download = download;

    if (typeof allowHtml !== 'boolean')
      throw new TypeError('TinyHtmlAnchor: "allowHtml" must be a boolean.');

    if (label !== undefined) this.setLabel(label, allowHtml);
  }

  /**
   * Updates the element’s `href` property.
   * @param {string} href - New value for the element’s `href` property.
   * @since — v1.24.1
   */
  set href(href) {
    if (typeof href !== 'string' || !href.trim())
      throw new TypeError('TinyHtmlAnchor: "href" must be a non-empty string.');
    this.setAttr('href', href);
  }
  /**
   * Reads the `href` attribute.
   * @returns {string|null} - Current value of the `href` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get href() {
    return this.attrString('href');
  }

  /**
   * Updates the element’s `target` property.
   * @param {string} target - New value for the element’s `target` property.
   * @since — v1.24.1
   */
  set target(target) {
    if (typeof target !== 'string')
      throw new TypeError('TinyHtmlAnchor: "target" must be a string.');
    this.setAttr('target', target);
  }
  /**
   * Reads the `target` attribute.
   * @returns {string|null} - Current value of the `target` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get target() {
    return this.attrString('target');
  }

  /**
   * Updates the element’s `rel` property.
   * @param {string} rel - New value for the element’s `rel` property.
   * @since — v1.24.1
   */
  set rel(rel) {
    if (typeof rel !== 'string') throw new TypeError('TinyHtmlAnchor: "rel" must be a string.');
    this.setAttr('rel', rel);
  }
  /**
   * Reads the `rel` attribute.
   * @returns {string|null} - Current value of the `rel` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get rel() {
    return this.attrString('rel');
  }

  /**
   * Updates the element’s `hreflang` property.
   * @param {string} hreflang - New value for the element’s `hreflang` property.
   * @since — v1.24.1
   */
  set hreflang(hreflang) {
    if (typeof hreflang !== 'string')
      throw new TypeError('TinyHtmlAnchor: "hreflang" must be a string.');
    this.setAttr('hreflang', hreflang);
  }
  /**
   * Reads the `hreflang` attribute.
   * @returns {string|null} - Current value of the `hreflang` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get hreflang() {
    return this.attrString('hreflang');
  }

  /**
   * Updates the element’s `ping` property.
   * @param {string} ping - New value for the element’s `ping` property.
   * @since — v1.24.1
   */
  set ping(ping) {
    if (typeof ping !== 'string')
      throw new TypeError('TinyHtmlAnchor: "ping" must be a string or string[].');
    this.setAttr('ping', ping);
  }
  /**
   * Reads the `ping` attribute.
   * @returns {string|null} - Current value of the `ping` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get ping() {
    return this.attrString('ping');
  }

  /**
   * Updates the element’s `referrerpolicy` property.
   * @param {'no-referrer'|'no-referrer-when-downgrade'|'origin'|'origin-when-cross-origin'|'same-origin'|'strict-origin'|'strict-origin-when-cross-origin'|'unsafe-url'} referrerpolicy - New value for the element’s `referrerpolicy` property.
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
      throw new TypeError(`TinyHtmlAnchor: "referrerpolicy" must be one of: ${valid.join(', ')}`);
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
   * Updates the element’s `type` property.
   * @param {string} type - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(type) {
    if (typeof type !== 'string')
      throw new TypeError('TinyHtmlAnchor: "type" must be a string (MIME type).');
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
   * Updates the element’s `download` property.
   * @param {string|boolean} download - New value for the element’s `download` property.
   * @since — v1.24.1
   */
  set download(download) {
    if (typeof download !== 'string' && typeof download !== 'boolean')
      throw new TypeError('TinyHtmlAnchor: "download" must be a string or boolean.');
    if (typeof download === 'string') this.setAttr('download', download);
    else if (download) this.addProp('download');
    else this.removeProp('download');
  }
  /**
   * Reads the `download` flag.
   * @returns {string|boolean|null} - Current value of the `download` flag or `null` if unavailable.
   * @since — v1.24.1
   */
  get download() {
    if (this.hasProp('download')) {
      return true;
    }
    return this.attrString('download');
  }

  /**
   * Updates the link label with text, HTML, or an element.
   *
   * @param {string|Element|TinyHtml<any>} label - The new label to set.
   * @param {boolean} [allowHtml=false] - Whether to allow raw HTML or DOM elements instead of plain text.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  setLabel(label, allowHtml = false) {
    if (typeof label === 'string') {
      if (!allowHtml) this.setText(label);
      else this.setHtml(label);
    } else if (label instanceof Element || label instanceof TinyHtml) {
      if (!allowHtml)
        throw new Error('setLabel: Passing an Element/TinyHtml requires allowHtml=true.');
      this.empty().append(label);
    } else {
      throw new TypeError("setLabel: 'label' must be a string, Element, or TinyHtml instance.");
    }
    return this;
  }
}

export default TinyHtmlAnchor;
