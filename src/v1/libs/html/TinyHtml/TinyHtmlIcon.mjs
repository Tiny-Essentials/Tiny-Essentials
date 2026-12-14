import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyIcon is a lightweight helper class for managing icon-like elements
 * (such as `<i>` or `<span>` tags) with class-based styling.
 * It extends TinyHtml to provide direct DOM element manipulation.
 *
 * @extends TinyHtmlTemplate<HTMLElement>
 * @since — v1.24.1
 */
class TinyHtmlIcon extends TinyHtmlTemplate {
  /** @type {string} */
  static #defaultTag = 'i';

  /**
   * Reads the element’s `defaultTag` property.
   * @returns {string} - Current value of the element’s `defaultTag` property.
   * @since — v1.24.1
   */
  static get defaultTag() {
    return TinyHtmlIcon.#defaultTag;
  }

  /**
   * Updates the element’s `defaultTag` property.
   * @param {string} value - New value for the element’s `defaultTag` property.
   * @since — v1.24.1
   */
  static set defaultTag(value) {
    if (typeof value !== 'string') throw new TypeError('defaultTag must be a string');
    TinyHtmlIcon.#defaultTag = value;
  }

  /**
   * Creates a new TinyIcon instance.
   * @param {string|string[]|Set<string>} tags - Initial icon classes to apply.
   * @param {string} [tagName=TinyHtmlIcon.#defaultTag] - The HTML tag to use for the element (e.g., `i`, `span`).
   */
  constructor(tags, tagName = TinyHtmlIcon.#defaultTag) {
    if (typeof tagName !== 'string') throw new TypeError('TinyIcon: "tagName" must be a string.');
    super(document.createElement(tagName), tags);
  }
}

export default TinyHtmlIcon;
