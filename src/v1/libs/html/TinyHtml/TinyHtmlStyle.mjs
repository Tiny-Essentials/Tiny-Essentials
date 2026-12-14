import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlStyle is a lightweight helper class for managing <style> elements.
 * It provides a simple API to configure attributes like `media`, `nonce`,
 * `blocking`, and `title`, while extending TinyHtmlTemplate for DOM operations.
 *
 * @example
 * const style = new TinyHtmlStyle({
 *   media: 'screen and (max-width: 600px)',
 *   blocking: 'render',
 * });
 * style.content = 'body { background: pink; }';
 *
 * @extends TinyHtmlTemplate<HTMLStyleElement>
 * @since — v1.24.1
 */
class TinyHtmlStyle extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlStyle instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.blocking] - Space-separated list of blocking tokens (currently only `"render"` is valid).
   * @param {string} [config.media="all"] - Media query that the stylesheet applies to. Defaults to `"all"`.
   * @param {string} [config.nonce] - Cryptographic nonce used in Content-Security-Policy for inline styles.
   * @param {string} [config.title] - Specifies an alternate style sheet set.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class to apply.
   */
  constructor({ blocking, media = 'all', nonce, title, tags = [], mainClass = '' } = {}) {
    super(document.createElement('style'), tags, mainClass);

    if (blocking !== undefined) this.blocking = blocking;
    if (media !== undefined) this.media = media;
    if (nonce !== undefined) this.nonce = nonce;
    if (title !== undefined) this.title = title;
  }

  /**
   * Updates the element’s `blocking` property.
   * @param {string} blocking - New value for the element’s `blocking` property.
   * @since — v1.24.1
   */
  set blocking(blocking) {
    if (typeof blocking !== 'string')
      throw new TypeError('TinyHtmlStyle: "blocking" must be a string.');
    const validTokens = ['render'];
    const tokens = blocking.trim().split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      if (!validTokens.includes(token)) {
        throw new Error(
          `TinyHtmlStyle: invalid blocking token "${token}". Only "render" is allowed.`,
        );
      }
    }
    if (tokens.length) this.setAttr('blocking', tokens.join(' '));
    else this.removeAttr('blocking');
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
   * Updates the element’s `media` property.
   * @param {string} media - New value for the element’s `media` property.
   * @since — v1.24.1
   */
  set media(media) {
    if (typeof media !== 'string') throw new TypeError('TinyHtmlStyle: "media" must be a string.');
    if (media.trim()) this.setAttr('media', media.trim());
    else this.removeAttr('media');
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
   * Updates the element’s `nonce` property.
   * @param {string} nonce - New value for the element’s `nonce` property.
   * @since — v1.24.1
   */
  set nonce(nonce) {
    if (typeof nonce !== 'string') throw new TypeError('TinyHtmlStyle: "nonce" must be a string.');
    if (nonce.trim()) this.setAttr('nonce', nonce.trim());
    else this.removeAttr('nonce');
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
   * Updates the element’s `title` property.
   * @param {string} title - New value for the element’s `title` property.
   * @since — v1.24.1
   */
  set title(title) {
    if (typeof title !== 'string') throw new TypeError('TinyHtmlStyle: "title" must be a string.');
    if (title.trim()) this.setAttr('title', title.trim());
    else this.removeAttr('title');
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
   * Updates the element’s `content` property.
   * @param {string} cssText - New value for the element’s `content` property.
   * @since — v1.24.1
   */
  set content(cssText) {
    if (typeof cssText !== 'string')
      throw new TypeError('TinyHtmlStyle: "content" must be a string.');
    this.el.textContent = cssText;
  }

  /**
   * Reads the element’s `content` property.
   * @returns {string} - Current value of the element’s `content` property.
   * @since — v1.24.1
   */
  get content() {
    return this.el.textContent ?? '';
  }
}

export default TinyHtmlStyle;
