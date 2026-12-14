import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlUrlInput is a helper class for managing `<input type="url">` elements.
 * It provides strongly-typed getters and setters for common attributes,
 * with validation and error handling.
 *
 * @example
 * const urlInput = new TinyHtmlUrlInput({
 *   name: 'website',
 *   placeholder: 'https://example.com',
 *   required: true,
 *   maxLength: 200,
 * });
 * @since — v1.24.1
 */
class TinyHtmlUrlInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlUrlInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value of the input.
   * @param {number} [config.minLength] - Minimum number of characters.
   * @param {number} [config.maxLength] - Maximum number of characters.
   * @param {string} [config.name] - The name of the control.
   * @param {string} [config.pattern] - Regex pattern for validation.
   * @param {string} [config.autocomplete] - Autocomplete hint (e.g., "on", "off", "email").
   * @param {string} [config.dirname] - Name for the directionality field (text-based inputs).
   * @param {number} [config.size] - Width of the input in characters.
   * @param {string} [config.list] - ID of an associated <datalist>.
   * @param {boolean} [config.readonly=false] - Whether the input is read-only.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    value,
    list,
    placeholder,
    autocomplete,
    minLength,
    maxLength,
    readonly = false,
    required = false,
    dirname,
    size,
    pattern,
    name,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ name, placeholder, type: 'url', tags, mainClass });

    // Assign attributes via setters for validation
    if (value !== undefined) this.value = value;
    if (list !== undefined) this.list = list;
    if (placeholder !== undefined) this.placeholder = placeholder;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    if (minLength !== undefined) this.minLength = minLength;
    if (maxLength !== undefined) this.maxLength = maxLength;
    if (readonly !== undefined) this.readonly = readonly;
    if (required !== undefined) this.required = required;
    if (dirname !== undefined) this.dirname = dirname;
    if (size !== undefined) this.sizeEl = size;
    if (pattern !== undefined) this.pattern = pattern;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string')
      throw new TypeError('TinyHtmlUrlInput: "value" must be a string.');
    this.setVal(value);
  }

  /**
   * Reads the element’s `value` property.
   * @returns {string} - Current value of the element’s `value` property.
   * @since — v1.24.1
   */
  get value() {
    return this.valTxt();
  }

  /**
   * Updates the element’s `minLength` property.
   * @param {number} minLength - New value for the element’s `minLength` property.
   * @since — v1.24.1
   */
  set minLength(minLength) {
    if (!Number.isInteger(minLength) || minLength < 0)
      throw new TypeError('TinyHtmlUrlInput: "minLength" must be a non-negative integer.');
    this.setAttr('minlength', minLength);
  }

  /**
   * Reads the `minlength` attribute.
   * @returns {number|null} - Current value of the `minlength` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get minLength() {
    return this.attrNumber('minlength');
  }

  /**
   * Updates the element’s `maxLength` property.
   * @param {number} maxLength - New value for the element’s `maxLength` property.
   * @since — v1.24.1
   */
  set maxLength(maxLength) {
    if (!Number.isInteger(maxLength) || maxLength < 1)
      throw new TypeError('TinyHtmlUrlInput: "maxLength" must be a positive integer.');
    this.setAttr('maxlength', maxLength);
  }

  /**
   * Reads the `maxlength` attribute.
   * @returns {number|null} - Current value of the `maxlength` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get maxLength() {
    return this.attrNumber('maxlength');
  }

  /**
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string') throw new TypeError('TinyHtmlUrlInput: "name" must be a string.');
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
   * Updates the element’s `pattern` property.
   * @param {string} pattern - New value for the element’s `pattern` property.
   * @since — v1.24.1
   */
  set pattern(pattern) {
    if (typeof pattern !== 'string')
      throw new TypeError('TinyHtmlUrlInput: "pattern" must be a string.');
    this.setAttr('pattern', pattern);
  }

  /**
   * Reads the `pattern` attribute.
   * @returns {string|null} - Current value of the `pattern` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get pattern() {
    return this.attrString('pattern');
  }

  /**
   * Updates the element’s `autocomplete` property.
   * @param {string} autocomplete - New value for the element’s `autocomplete` property.
   * @since — v1.24.1
   */
  set autocomplete(autocomplete) {
    if (typeof autocomplete !== 'string')
      throw new TypeError('TinyHtmlUrlInput: "autocomplete" must be a string.');
    this.setAttr('autocomplete', autocomplete);
  }

  /**
   * Reads the `autocomplete` attribute.
   * @returns {string|null} - Current value of the `autocomplete` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get autocomplete() {
    return this.attrString('autocomplete');
  }

  /**
   * Updates the element’s `dirname` property.
   * @param {string} dirname - New value for the element’s `dirname` property.
   * @since — v1.24.1
   */
  set dirname(dirname) {
    if (typeof dirname !== 'string')
      throw new TypeError('TinyHtmlUrlInput: "dirname" must be a string.');
    this.setAttr('dirname', dirname);
  }

  /**
   * Reads the `dirname` attribute.
   * @returns {string|null} - Current value of the `dirname` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get dirname() {
    return this.attrString('dirname');
  }

  /**
   * Updates the element’s `list` property.
   * @param {string} list - New value for the element’s `list` property.
   * @since — v1.24.1
   */
  set list(list) {
    if (typeof list !== 'string')
      throw new TypeError('TinyHtmlUrlInput: "list" must be a string (datalist id).');
    this.setAttr('list', list);
  }

  /**
   * Reads the `list` attribute.
   * @returns {string|null} - Current value of the `list` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get list() {
    return this.attrString('list');
  }
}

export default TinyHtmlUrlInput;
