import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlSearchInput is a helper class for managing <input type="search"> elements.
 * It provides validation and convenient getters/setters for common attributes
 * such as minlength, maxlength, autocomplete, autocapitalize, pattern, and more.
 *
 * @example
 * const searchInput = new TinyHtmlSearchInput({
 *   name: 'search',
 *   placeholder: 'Search...',
 *   minlength: 3,
 *   maxlength: 100,
 *   required: true,
 *   autocomplete: 'on'
 * });
 *
 * @extends TinyHtmlInput
 * @since — v1.24.1
 */
class TinyHtmlSearchInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlSearchInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial input value.
   * @param {number} [config.minlength] - Minimum number of characters allowed.
   * @param {number} [config.maxlength] - Maximum number of characters allowed.
   * @param {string} [config.name] - The name of the control.
   * @param {string} [config.pattern] - Regex pattern for validation.
   * @param {string} [config.autocomplete] - Autocomplete behavior.
   * @param {'none'|'sentences'|'words'|'characters'} [config.autocapitalize] - Auto-capitalization rule.
   * @param {string} [config.dirname] - Name for directionality field (text-based inputs).
   * @param {number} [config.size] - Width of the input in characters.
   * @param {string} [config.list] - ID of a <datalist> element.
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
    autocapitalize,
    autocomplete,
    pattern,
    minlength,
    maxlength,
    readonly = false,
    required = false,
    size,
    dirname,
    name,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ name, placeholder, type: 'search', tags, mainClass, readonly, required });

    if (value !== undefined) this.value = value;
    if (list !== undefined) this.list = list;
    if (pattern !== undefined) this.pattern = pattern;
    if (autocapitalize !== undefined) this.autocapitalize = autocapitalize;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    if (dirname !== undefined) this.dirname = dirname;
    if (minlength !== undefined) this.minlength = minlength;
    if (maxlength !== undefined) this.maxlength = maxlength;
    if (size !== undefined) this.sizeEl = size;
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
      throw new TypeError('"minlength" must be a non-negative integer.');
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
      throw new TypeError('"maxlength" must be a positive integer.');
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
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string') throw new TypeError('"name" must be a string.');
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
    if (typeof pattern !== 'string') throw new TypeError('"pattern" must be a string.');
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
   * Updates the element’s `list` property.
   * @param {string} list - New value for the element’s `list` property.
   * @since — v1.24.1
   */
  set list(list) {
    if (typeof list !== 'string') throw new TypeError('"list" must be a string (datalist id).');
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
   * Updates the element’s `autocapitalize` property.
   * @param {'none'|'sentences'|'words'|'characters'} autocapitalize - New value for the element’s `autocapitalize` property.
   * @since — v1.24.1
   */
  set autocapitalize(autocapitalize) {
    const allowed = ['none', 'sentences', 'words', 'characters'];
    if (!allowed.includes(autocapitalize))
      throw new TypeError(`"autocapitalize" must be one of: ${allowed.join(', ')}.`);
    this.setAttr('autocapitalize', autocapitalize);
  }

  /**
   * Reads the `autocapitalize` attribute.
   * @returns {string|null} - Current value of the `autocapitalize` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get autocapitalize() {
    return this.attrString('autocapitalize');
  }

  /**
   * Updates the element’s `autocomplete` property.
   * @param {string} autocomplete - New value for the element’s `autocomplete` property.
   * @since — v1.24.1
   */
  set autocomplete(autocomplete) {
    if (typeof autocomplete !== 'string') throw new TypeError('"autocomplete" must be a string.');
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
    if (typeof dirname !== 'string') throw new TypeError('"dirname" must be a string.');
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
}

export default TinyHtmlSearchInput;
