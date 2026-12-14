import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlLink is a lightweight helper class for managing <link> elements.
 * It provides a strict API for configuring preload, stylesheets, icons,
 * and other external resource references.
 *
 * @example
 * const link = new TinyHtmlLink({
 *   rel: 'stylesheet',
 *   href: '/styles/main.css',
 *   media: 'screen',
 *   blocking: 'render',
 * });
 *
 * document.head.appendChild(link.el);
 *
 * @extends TinyHtmlTemplate<HTMLLinkElement>
 * @since — v1.24.1
 */
class TinyHtmlLink extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlLink instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.as] - Type of content being loaded (valid only for preload/modulepreload).
   * @param {'render'} [config.blocking] - Blocking behavior (only "render").
   * @param {'anonymous'|'use-credentials'} [config.crossorigin] - CORS mode ("anonymous" or "use-credentials").
   * @param {boolean} [config.disabled=false] - Whether the stylesheet is disabled (rel=stylesheet only).
   * @param {'auto'|'high'|'low'} [config.fetchpriority="auto"] - Fetch priority ("high", "low", "auto").
   * @param {string} [config.href] - URL of the linked resource.
   * @param {string} [config.hreflang] - Language of the linked resource (RFC 5646).
   * @param {string} [config.imagesizes] - Sizes attribute for preload images.
   * @param {string} [config.imagesrcset] - Srcset attribute for preload images.
   * @param {string} [config.integrity] - Subresource Integrity metadata.
   * @param {string} [config.media="all"] - Media query (mainly for stylesheets).
   * @param {string} [config.referrerpolicy] - Referrer policy ("no-referrer", etc.).
   * @param {string} [config.rel] - Relationship (stylesheet, preload, icon, etc.).
   * @param {string} [config.sizes] - Icon sizes.
   * @param {string} [config.title] - Title (alternate stylesheet sets).
   * @param {string} [config.type] - MIME type of the resource (e.g., "text/css").
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class.
   */
  constructor({
    as,
    blocking,
    crossorigin,
    disabled = false,
    fetchpriority = 'auto',
    href,
    hreflang,
    imagesizes,
    imagesrcset,
    integrity,
    media = 'all',
    referrerpolicy,
    rel,
    sizes,
    title,
    type,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('link'), tags, mainClass);

    if (rel !== undefined) this.rel = rel;
    if (as !== undefined) this.as = as;
    if (blocking !== undefined) this.blocking = blocking;
    if (crossorigin !== undefined) this.crossorigin = crossorigin;
    this.disabled = disabled;
    if (fetchpriority !== undefined) this.fetchpriority = fetchpriority;
    if (href !== undefined) this.href = href;
    if (hreflang !== undefined) this.hreflang = hreflang;
    if (imagesizes !== undefined) this.imagesizes = imagesizes;
    if (imagesrcset !== undefined) this.imagesrcset = imagesrcset;
    if (integrity !== undefined) this.integrity = integrity;
    if (media !== undefined) this.media = media;
    if (referrerpolicy !== undefined) this.referrerpolicy = referrerpolicy;
    if (sizes !== undefined) this.sizes = sizes;
    if (title !== undefined) this.title = title;
    if (type !== undefined) this.type = type;
  }

  /**
   * Updates the element’s `rel` property.
   * @param {string} rel - New value for the element’s `rel` property.
   * @since — v1.24.1
   */
  set rel(rel) {
    if (typeof rel !== 'string' || !rel.trim())
      throw new TypeError('TinyHtmlLink: "rel" must be a non-empty string.');
    this.setAttr('rel', rel.trim());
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
   * Updates the element’s `as` property.
   * @param {string} as - New value for the element’s `as` property.
   * @since — v1.24.1
   */
  set as(as) {
    const validAs = [
      'audio',
      'document',
      'embed',
      'fetch',
      'font',
      'image',
      'object',
      'script',
      'style',
      'track',
      'video',
      'worker',
    ];
    if (!validAs.includes(as))
      throw new TypeError(`TinyHtmlLink: "as" must be one of ${validAs.join(', ')}.`);
    this.setAttr('as', as);
  }
  /**
   * Reads the `as` attribute.
   * @returns {string|null} - Current value of the `as` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get as() {
    return this.attrString('as');
  }

  /**
   * Updates the element’s `blocking` property.
   * @param {'render'} blocking - New value for the element’s `blocking` property.
   * @since — v1.24.1
   */
  set blocking(blocking) {
    if (blocking !== 'render')
      throw new TypeError('TinyHtmlLink: "blocking" only accepts "render".');
    this.setAttr('blocking', blocking);
  }
  /**
   * Reads the `blocking` attribute.
   * @returns {string|null} - Current value of the `blocking` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get blocking() {
    return this.attrString('blocking');
  }

  /**
   * Updates the element’s `crossorigin` property.
   * @param {'anonymous'|'use-credentials'} crossorigin - New value for the element’s `crossorigin` property.
   * @since — v1.24.1
   */
  set crossorigin(crossorigin) {
    const valid = ['anonymous', 'use-credentials'];
    if (!valid.includes(crossorigin))
      throw new TypeError(`TinyHtmlLink: "crossorigin" must be one of ${valid.join(', ')}.`);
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
   * Updates the element’s `disabled` property.
   * @param {boolean} disabled - New value for the element’s `disabled` property.
   * @since — v1.24.1
   */
  set disabled(disabled) {
    if (typeof disabled !== 'boolean') throw new TypeError('"disabled" must be a boolean.');
    if (disabled) this.addProp('disabled');
    else this.removeProp('disabled');
  }
  /**
   * Reads the `disabled` flag.
   * @returns {boolean} - Current value of the `disabled` flag.
   * @since — v1.24.1
   */
  get disabled() {
    return this.hasProp('disabled');
  }

  /**
   * Updates the element’s `fetchpriority` property.
   * @param {'auto'|'high'|'low'} fetchpriority - New value for the element’s `fetchpriority` property.
   * @since — v1.24.1
   */
  set fetchpriority(fetchpriority) {
    const valid = ['auto', 'high', 'low'];
    if (!valid.includes(fetchpriority))
      throw new TypeError(`TinyHtmlLink: "fetchpriority" must be one of ${valid.join(', ')}.`);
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
   * Updates the element’s `href` property.
   * @param {string} href - New value for the element’s `href` property.
   * @since — v1.24.1
   */
  set href(href) {
    if (typeof href !== 'string') throw new TypeError('TinyHtmlLink: "href" must be a string.');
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
   * Updates the element’s `hreflang` property.
   * @param {string} hreflang - New value for the element’s `hreflang` property.
   * @since — v1.24.1
   */
  set hreflang(hreflang) {
    if (typeof hreflang !== 'string')
      throw new TypeError('TinyHtmlLink: "hreflang" must be a string.');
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
   * Updates the element’s `imagesizes` property.
   * @param {string} imagesizes - New value for the element’s `imagesizes` property.
   * @since — v1.24.1
   */
  set imagesizes(imagesizes) {
    if (typeof imagesizes !== 'string')
      throw new TypeError('TinyHtmlLink: "imagesizes" must be a string.');
    this.setAttr('imagesizes', imagesizes);
  }
  /**
   * Reads the `imagesizes` attribute.
   * @returns {string|null} - Current value of the `imagesizes` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get imagesizes() {
    return this.attrString('imagesizes');
  }

  /**
   * Updates the element’s `imagesrcset` property.
   * @param {string} imagesrcset - New value for the element’s `imagesrcset` property.
   * @since — v1.24.1
   */
  set imagesrcset(imagesrcset) {
    if (typeof imagesrcset !== 'string')
      throw new TypeError('TinyHtmlLink: "imagesrcset" must be a string.');
    this.setAttr('imagesrcset', imagesrcset);
  }
  /**
   * Reads the `imagesrcset` attribute.
   * @returns {string|null} - Current value of the `imagesrcset` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get imagesrcset() {
    return this.attrString('imagesrcset');
  }

  /**
   * Updates the element’s `integrity` property.
   * @param {string} integrity - New value for the element’s `integrity` property.
   * @since — v1.24.1
   */
  set integrity(integrity) {
    if (typeof integrity !== 'string')
      throw new TypeError('TinyHtmlLink: "integrity" must be a string.');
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
   * Updates the element’s `media` property.
   * @param {string} media - New value for the element’s `media` property.
   * @since — v1.24.1
   */
  set media(media) {
    if (typeof media !== 'string') throw new TypeError('TinyHtmlLink: "media" must be a string.');
    if (media.trim()) this.setAttr('media', media.trim());
  }
  /**
   * Reads the `media` attribute.
   * @returns {string|null} - Current value of the `media` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get media() {
    return this.attrString('media');
  }

  /**
   * Updates the element’s `referrerpolicy` property.
   * @param {string} referrerpolicy - New value for the element’s `referrerpolicy` property.
   * @since — v1.24.1
   */
  set referrerpolicy(referrerpolicy) {
    const validPolicies = [
      'no-referrer',
      'no-referrer-when-downgrade',
      'origin',
      'origin-when-cross-origin',
      'unsafe-url',
    ];
    if (!validPolicies.includes(referrerpolicy))
      throw new TypeError(
        `TinyHtmlLink: "referrerpolicy" must be one of ${validPolicies.join(', ')}.`,
      );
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
   * Updates the element’s `sizes` property.
   * @param {string} sizes - New value for the element’s `sizes` property.
   * @since — v1.24.1
   */
  set sizes(sizes) {
    if (typeof sizes !== 'string') throw new TypeError('TinyHtmlLink: "sizes" must be a string.');
    this.setAttr('sizes', sizes);
  }
  /**
   * Reads the `sizes` attribute.
   * @returns {string|null} - Current value of the `sizes` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get sizes() {
    return this.attrString('sizes');
  }

  /**
   * Updates the element’s `title` property.
   * @param {string} title - New value for the element’s `title` property.
   * @since — v1.24.1
   */
  set title(title) {
    if (typeof title !== 'string') throw new TypeError('TinyHtmlLink: "title" must be a string.');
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
   * Updates the element’s `type` property.
   * @param {string} type - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(type) {
    if (typeof type !== 'string') throw new TypeError('TinyHtmlLink: "type" must be a string.');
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
}

export default TinyHtmlLink;
