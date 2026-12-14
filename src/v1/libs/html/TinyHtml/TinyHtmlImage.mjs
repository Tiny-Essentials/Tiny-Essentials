import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * {boolean} [config.fetchMode=TinyHtmlImage.#defaultFetchMode] - Whether to enable or disable fetch mode. Must be a boolean.
 */

/**
 * TinyImage is a helper class for managing <img> elements.
 * It supports modern attributes like srcset, sizes, decoding, fetchpriority,
 * as well as width, height, alt, crossorigin, loading, and more.
 *
 * @example
 * const img = new TinyHtmlImage({
 *   src: '/logo.png',
 *   alt: 'Logo',
 *   width: 200,
 *   height: 100,
 *   loading: 'lazy',
 *   decoding: 'async',
 * });
 *
 * @extends TinyHtmlTemplate<HTMLImageElement>
 * @since — v1.24.1
 */
class TinyHtmlImage extends TinyHtmlTemplate {
  /** @type {boolean} */
  // static #defaultFetchMode = false;

  /** @returns {boolean} */
  // static get defaultFetchMode() {
  //   return TinyHtmlImage.#defaultFetchMode;
  // }

  /** @param {boolean} value */
  // static set defaultFetchMode(value) {
  //   if (typeof value !== 'boolean')
  //     throw new TypeError('Expected a boolean value for defaultFetchMode');
  //   TinyHtmlImage.#defaultFetchMode = value;
  // }

  /** @type {boolean} */
  // #fetchMode;

  /** @returns {boolean} */
  // get fetchMode() {
  //   return this.#fetchMode;
  // }

  /**
   * Creates a new TinyHtmlImage instance wrapping an <img> element.
   * This class simplifies working with images by providing a structured API
   * for common attributes and configuration options.
   *
   * @param {Object} config - Image configuration object.
   * @param {string} config.src - Image source URL (**required**).
   * @param {string} [config.alt=""] - Alternate text for the image. Defaults to an empty string.
   * @param {number} [config.width] - Width of the image in pixels.
   * @param {number} [config.height] - Height of the image in pixels.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes to apply.
   * @param {string} [config.mainClass=""] - Main CSS class applied to the element.
   * @param {"anonymous"|"use-credentials"} [config.crossorigin] - Cross-origin policy for loading the image.
   * @param {"sync"|"async"|"auto"} [config.decoding] - Decoding mode for the image.
   * @param {string} [config.elementtiming] - Name used for performance timing attribution.
   * @param {"high"|"low"|"auto"} [config.fetchpriority] - Fetch priority for the image resource.
   * @param {boolean} [config.ismap=false] - Whether the image is part of a server-side image map.
   * @param {"eager"|"lazy"} [config.loading] - Loading behavior hint (`"lazy"` defers off-screen images).
   * @param {string} [config.referrerpolicy] - Referrer policy when fetching the image.
   * @param {string} [config.sizes] - Sizes attribute, used with `srcset` for responsive images.
   * @param {string} [config.srcset] - List of image sources for responsive loading.
   * @param {string} [config.usemap] - Name of an associated image map to use.
   */
  constructor({
    src,
    alt,
    width,
    height,
    tags = [],
    mainClass = '',
    // fetchMode = TinyHtmlImage.#defaultFetchMode,
    crossorigin,
    decoding,
    elementtiming,
    fetchpriority,
    ismap = false,
    loading,
    referrerpolicy,
    sizes,
    srcset,
    usemap,
  }) {
    super(document.createElement('img'), tags, mainClass);

    // required
    this.src = src;

    if (alt !== undefined) this.alt = alt;
    if (width !== undefined) this.setWidth(width);
    if (height !== undefined) this.setHeight(height);
    if (crossorigin !== undefined) this.crossorigin = crossorigin;
    if (decoding !== undefined) this.decoding = decoding;
    if (elementtiming !== undefined) this.elementtiming = elementtiming;
    if (fetchpriority !== undefined) this.fetchpriority = fetchpriority;
    this.ismap = ismap;
    if (loading !== undefined) this.loading = loading;
    if (referrerpolicy !== undefined) this.referrerpolicy = referrerpolicy;
    if (sizes !== undefined) this.sizes = sizes;
    if (srcset !== undefined) this.srcset = srcset;
    if (usemap !== undefined) this.usemap = usemap;

    // if (typeof fetchMode !== 'boolean')
    //   throw new TypeError('TinyImage: "fetchMode" must be a boolean.');
    // this.#fetchMode = fetchMode;
  }

  // --- Attributes ---

  /**
   * Updates the element’s `src` property.
   * @param {string} value - New value for the element’s `src` property.
   * @since — v1.24.1
   */
  set src(value) {
    if (typeof value !== 'string') throw new TypeError('TinyImage: "src" must be a string.');
    this.setAttr('src', value);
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
   * Updates the element’s `alt` property.
   * @param {string} value - New value for the element’s `alt` property.
   * @since — v1.24.1
   */
  set alt(value) {
    if (typeof value !== 'string') throw new TypeError('TinyImage: "alt" must be a string.');
    this.setAttr('alt', value);
  }

  /**
   * Reads the `alt` attribute.
   * @returns {string|null} - Current value of the `alt` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get alt() {
    return this.attrString('alt');
  }

  /**
   * Updates the element’s `crossorigin` property.
   * @param {'anonymous'|'use-credentials'} value - New value for the element’s `crossorigin` property.
   * @since — v1.24.1
   */
  set crossorigin(value) {
    if (!['anonymous', 'use-credentials'].includes(value))
      throw new TypeError('TinyImage: "crossorigin" must be "anonymous" or "use-credentials".');
    this.setAttr('crossorigin', value);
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
   * Updates the element’s `decoding` property.
   * @param {'sync'|'async'|'auto'} value - New value for the element’s `decoding` property.
   * @since — v1.24.1
   */
  set decoding(value) {
    if (!['sync', 'async', 'auto'].includes(value))
      throw new TypeError('TinyImage: "decoding" must be "sync", "async" or "auto".');
    this.setAttr('decoding', value);
  }

  /**
   * Reads the `decoding` attribute.
   * @returns {string|null} - Current value of the `decoding` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get decoding() {
    return this.attrString('decoding');
  }

  /**
   * Updates the element’s `elementtiming` property.
   * @param {string} value - New value for the element’s `elementtiming` property.
   * @since — v1.24.1
   */
  set elementtiming(value) {
    if (typeof value !== 'string')
      throw new TypeError('TinyImage: "elementtiming" must be a string.');
    this.setAttr('elementtiming', value);
  }

  /**
   * Reads the `elementtiming` attribute.
   * @returns {string|null} - Current value of the `elementtiming` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get elementtiming() {
    return this.attrString('elementtiming');
  }

  /**
   * Updates the element’s `fetchpriority` property.
   * @param {'high'|'low'|'auto'} value - New value for the element’s `fetchpriority` property.
   * @since — v1.24.1
   */
  set fetchpriority(value) {
    if (!['high', 'low', 'auto'].includes(value))
      throw new TypeError('TinyImage: "fetchpriority" must be "high", "low" or "auto".');
    this.setAttr('fetchpriority', value);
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
   * Updates the element’s `ismap` property.
   * @param {boolean} value - New value for the element’s `ismap` property.
   * @since — v1.24.1
   */
  set ismap(value) {
    if (typeof value !== 'boolean') throw new TypeError('TinyImage: "ismap" must be a boolean.');
    if (value) this.addProp('ismap');
    else this.removeProp('ismap');
  }

  /**
   * Reads the `ismap` flag.
   * @returns {boolean} - Current value of the `ismap` flag.
   * @since — v1.24.1
   */
  get ismap() {
    return this.hasProp('ismap');
  }

  /**
   * Updates the element’s `loading` property.
   * @param {'eager'|'lazy'} value - New value for the element’s `loading` property.
   * @since — v1.24.1
   */
  set loading(value) {
    if (!['eager', 'lazy'].includes(value))
      throw new TypeError('TinyImage: "loading" must be "eager" or "lazy".');
    this.setAttr('loading', value);
  }

  /**
   * Reads the `loading` attribute.
   * @returns {string|null} - Current value of the `loading` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get loading() {
    return this.attrString('loading');
  }

  /**
   * Updates the element’s `referrerpolicy` property.
   * @param {string} value - New value for the element’s `referrerpolicy` property.
   * @since — v1.24.1
   */
  set referrerpolicy(value) {
    if (typeof value !== 'string')
      throw new TypeError('TinyImage: "referrerpolicy" must be a string.');
    this.setAttr('referrerpolicy', value);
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
   * @param {string} value - New value for the element’s `sizes` property.
   * @since — v1.24.1
   */
  set sizes(value) {
    if (typeof value !== 'string') throw new TypeError('TinyImage: "sizes" must be a string.');
    this.setAttr('sizes', value);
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
   * Updates the element’s `srcset` property.
   * @param {string} value - New value for the element’s `srcset` property.
   * @since — v1.24.1
   */
  set srcset(value) {
    if (typeof value !== 'string') throw new TypeError('TinyImage: "srcset" must be a string.');
    this.setAttr('srcset', value);
  }

  /**
   * Reads the `srcset` attribute.
   * @returns {string|null} - Current value of the `srcset` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get srcset() {
    return this.attrString('srcset');
  }

  /**
   * Updates the element’s `usemap` property.
   * @param {string} value - New value for the element’s `usemap` property.
   * @since — v1.24.1
   */
  set usemap(value) {
    if (typeof value !== 'string') throw new TypeError('TinyImage: "usemap" must be a string.');
    this.setAttr('usemap', value);
  }

  /**
   * Reads the `usemap` attribute.
   * @returns {string|null} - Current value of the `usemap` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get usemap() {
    return this.attrString('usemap');
  }
}

export default TinyHtmlImage;
