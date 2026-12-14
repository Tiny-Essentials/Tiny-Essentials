import TinyHtmlTemplate from '../TinyHtmlTemplate.mjs';

/**
 * TinyHtmlObject is a lightweight helper class for managing <object> elements.
 * It allows configuring attributes such as `data`, `type`, `form`, `height`, `width`, and `name`
 * with built-in validation.
 *
 * @example
 * const object = new TinyHtmlObject({
 *   data: 'document.pdf',
 *   type: 'application/pdf',
 *   width: 800,
 *   height: 600
 * });
 *
 * @extends TinyHtmlTemplate<HTMLObjectElement>
 * @since — v1.24.1
 */
class TinyHtmlObject extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlObject instance.
   *
   * @param {Object} config - Configuration object.
   * @param {string} [config.data=""] - The URL of the resource to embed.
   * @param {string} [config.type=""] - The MIME type of the resource.
   * @param {string} [config.form] - The ID of a <form> element in the same document.
   * @param {number} [config.height] - Height of the displayed resource, in CSS pixels (positive integer).
   * @param {number} [config.width] - Width of the displayed resource, in CSS pixels (positive integer).
   * @param {string} [config.name] - Name of the browsing context or control.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class.
   *
   * @throws {Error} If neither `data` nor `type` is provided.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({ data = '', type = '', form, height, width, name, tags = [], mainClass = '' } = {}) {
    super(document.createElement('object'), tags, mainClass);

    // At least one of "data" or "type" must be provided
    if (!data && !type)
      throw new Error('TinyHtmlObject: At least one of "data" or "type" must be provided.');

    // --- Apply attributes if defined ---
    if (data) this.elData = data;
    if (type) this.type = type;
    if (form !== undefined) this.form = form;
    if (height !== undefined) this.height = height;
    if (width !== undefined) this.width = width;
    if (name !== undefined) this.name = name;
  }

  /**
   * Updates the element’s `elData` property.
   * @param {string} data - New value for the element’s `elData` property.
   * @since — v1.24.1
   */
  set elData(data) {
    if (typeof data !== 'string') throw new TypeError('TinyHtmlObject: "data" must be a string.');
    this.setAttr('data', data);
  }

  /**
   * Reads the `data` attribute.
   * @returns {string|null} - Current value of the `data` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get elData() {
    return this.attrString('data');
  }

  /**
   * Updates the element’s `type` property.
   * @param {string} type - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(type) {
    if (typeof type !== 'string') throw new TypeError('TinyHtmlObject: "type" must be a string.');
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
   * Updates the element’s `form` property.
   * @param {string} form - New value for the element’s `form` property.
   * @since — v1.24.1
   */
  set form(form) {
    if (typeof form !== 'string' || !form.trim())
      throw new TypeError('TinyHtmlObject: "form" must be a non-empty string.');
    this.setAttr('form', form);
  }

  /**
   * Reads the `form` attribute.
   * @returns {string|null} - Current value of the `form` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get form() {
    return this.attrString('form');
  }

  /**
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string' || !name.trim())
      throw new TypeError('TinyHtmlObject: "name" must be a non-empty string.');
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
}

export default TinyHtmlObject;
