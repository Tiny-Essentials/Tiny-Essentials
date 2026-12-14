import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlEmailInput is a helper class for managing <input type="email"> elements.
 * It provides strongly typed getters and setters for common attributes such as
 * minlength, maxlength, pattern, autocomplete, multiple, and more.
 *
 * @example
 * const emailInput = new TinyHtmlEmailInput({
 *   placeholder: 'Enter your email',
 *   required: true,
 *   maxlength: 100,
 *   autocomplete: 'email'
 * });
 * @since — v1.24.1
 */
class TinyHtmlEmailInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlEmailInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value.
   * @param {number} [config.minLength] - Minimum number of characters allowed.
   * @param {number} [config.maxLength] - Maximum number of characters allowed.
   * @param {string} [config.pattern] - Regex pattern for validation.
   * @param {string} [config.autocomplete] - Autocomplete hint (e.g., "on", "off", "email").
   * @param {string} [config.dirname] - Name of the directionality field (text-based inputs).
   * @param {string} [config.list] - ID of a <datalist> element.
   * @param {boolean} [config.multiple=false] - Whether multiple values are allowed.
   * @param {number} [config.size] - Size of the input box in characters.
   * @param {boolean} [config.readonly=false] - Whether the input is readonly.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {string} [config.name] - Name of the control.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    value,
    list,
    placeholder,
    readonly = false,
    required = false,
    multiple = false,
    minLength,
    autocomplete,
    size,
    pattern,
    maxLength,
    dirname,
    name,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ type: 'email', name, placeholder, readonly, required, tags, mainClass });

    if (minLength !== undefined) this.minLength = minLength;
    if (maxLength !== undefined) this.maxLength = maxLength;
    if (pattern !== undefined) this.pattern = pattern;
    if (multiple !== undefined) this.multiple = multiple;
    if (list !== undefined) this.list = list;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    if (dirname !== undefined) this.dirname = dirname;
    if (size !== undefined) this.sizeEl = size;
    if (value !== undefined) this.value = value;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string')
      throw new TypeError('TinyHtmlEmailInput: "value" must be a string.');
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
      throw new TypeError('TinyHtmlEmailInput: "minLength" must be a non-negative integer.');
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
      throw new TypeError('TinyHtmlEmailInput: "maxLength" must be a positive integer.');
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
   * Updates the element’s `pattern` property.
   * @param {string} pattern - New value for the element’s `pattern` property.
   * @since — v1.24.1
   */
  set pattern(pattern) {
    if (typeof pattern !== 'string')
      throw new TypeError('TinyHtmlEmailInput: "pattern" must be a string.');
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
   * Updates the element’s `multiple` property.
   * @param {boolean} multiple - New value for the element’s `multiple` property.
   * @since — v1.24.1
   */
  set multiple(multiple) {
    if (typeof multiple !== 'boolean')
      throw new TypeError('TinyHtmlEmailInput: "multiple" must be a boolean.');
    if (multiple) this.addProp('multiple');
    else this.removeProp('multiple');
  }

  /**
   * Reads the `multiple` flag.
   * @returns {boolean} - Current value of the `multiple` flag.
   * @since — v1.24.1
   */
  get multiple() {
    return this.hasProp('multiple');
  }

  /**
   * Updates the element’s `list` property.
   * @param {string} list - New value for the element’s `list` property.
   * @since — v1.24.1
   */
  set list(list) {
    if (typeof list !== 'string')
      throw new TypeError('TinyHtmlEmailInput: "list" must be a string (datalist id).');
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

  /**
   * Updates the element’s `autocomplete` property.
   * @param {string} autocomplete - New value for the element’s `autocomplete` property.
   * @since — v1.24.1
   */
  set autocomplete(autocomplete) {
    if (typeof autocomplete !== 'string')
      throw new TypeError('TinyHtmlEmailInput: "autocomplete" must be a string.');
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
      throw new TypeError('TinyHtmlEmailInput: "dirname" must be a string.');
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
   * Updates the element’s `sizeEl` property.
   * @param {number} size - New value for the element’s `sizeEl` property.
   * @since — v1.24.1
   */
  set sizeEl(size) {
    if (!Number.isInteger(size) || size < 1)
      throw new TypeError('TinyHtmlEmailInput: "size" must be a positive integer.');
    this.setAttr('size', size);
  }

  /**
   * Reads the `size` attribute.
   * @returns {number|null} - Current value of the `size` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get sizeEl() {
    return this.attrNumber('size');
  }
}

export default TinyHtmlEmailInput;
