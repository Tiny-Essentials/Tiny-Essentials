import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlPasswordInput is a helper class for managing
 * `<input type="password">` elements with validation and attribute control.
 *
 * @example
 * const passwordInput = new TinyHtmlPasswordInput({
 *   name: 'user-password',
 *   required: true,
 *   minlength: 8,
 *   maxlength: 32,
 *   pattern: '[A-Za-z0-9]+',
 *   placeholder: 'Enter your password...'
 * });
 * @since — v1.24.1
 */
class TinyHtmlPasswordInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlPasswordInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value.
   * @param {number} [config.minlength] - Minimum length in UTF-16 code units.
   * @param {number} [config.maxlength] - Maximum length in UTF-16 code units.
   * @param {string} [config.name] - Name of the input.
   * @param {string} [config.pattern] - Regex pattern to validate against.
   * @param {string} [config.autocomplete] - Autocomplete hint (e.g., "on", "off", "email").
   * @param {number} [config.size] - Number of characters visible.
   * @param {boolean} [config.readonly=false] - Whether the input is read-only.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    value,
    minlength,
    maxlength,
    name,
    pattern,
    autocomplete,
    size,
    readonly = false,
    required = false,
    placeholder,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ type: 'password', name, placeholder, tags, mainClass });

    // Apply attributes if provided
    if (minlength !== undefined) this.minlength = minlength;
    if (maxlength !== undefined) this.maxlength = maxlength;
    if (pattern !== undefined) this.pattern = pattern;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    if (size !== undefined) this.sizeEl = size;
    if (value !== undefined) this.value = value;

    // Boolean props
    this.readonly = readonly;
    this.required = required;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string') throw new TypeError('"value" must be a string.');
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
   * Updates the element’s `minlength` property.
   * @param {number} minlength - New value for the element’s `minlength` property.
   * @since — v1.24.1
   */
  set minlength(minlength) {
    if (!Number.isInteger(minlength) || minlength < 0)
      throw new TypeError('TinyHtmlPasswordInput: "minlength" must be a non-negative integer.');
    this.setAttr('minlength', minlength);
  }

  /**
   * Reads the `minlength` attribute.
   * @returns {number|null} - Current value of the `minlength` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get minlength() {
    return this.attrNumber('minlength');
  }

  /**
   * Updates the element’s `maxlength` property.
   * @param {number} maxlength - New value for the element’s `maxlength` property.
   * @since — v1.24.1
   */
  set maxlength(maxlength) {
    if (!Number.isInteger(maxlength) || maxlength < 1)
      throw new TypeError('TinyHtmlPasswordInput: "maxlength" must be a positive integer.');
    this.setAttr('maxlength', maxlength);
  }

  /**
   * Reads the `maxlength` attribute.
   * @returns {number|null} - Current value of the `maxlength` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get maxlength() {
    return this.attrNumber('maxlength');
  }

  /**
   * Updates the element’s `pattern` property.
   * @param {string} pattern - New value for the element’s `pattern` property.
   * @since — v1.24.1
   */
  set pattern(pattern) {
    if (typeof pattern !== 'string')
      throw new TypeError('TinyHtmlPasswordInput: "pattern" must be a string.');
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
      throw new TypeError('TinyHtmlPasswordInput: "autocomplete" must be a string.');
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
}

export default TinyHtmlPasswordInput;
