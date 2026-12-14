import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlMonthInput is a helper class for managing `<input type="month">` elements.
 * It provides validation and convenient getters/setters for standard attributes.
 *
 * @example
 * const monthInput = new TinyHtmlMonthInput({
 *   value: '2025-09',
 *   min: '2020-01',
 *   max: '2030-12',
 *   step: 1,
 *   required: true,
 *   name: 'billingMonth'
 * });
 * @since — v1.24.1
 */
class TinyHtmlMonthInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlMonthInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value (formatted as "YYYY-MM").
   * @param {string} [config.min] - Minimum allowed value (formatted as "YYYY-MM").
   * @param {string} [config.max] - Maximum allowed value (formatted as "YYYY-MM").
   * @param {number} [config.step] - Step size (in months).
   * @param {string} [config.name] - Name of the input control.
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {string} [config.autocomplete] - Autocomplete hint (e.g., "on", "off", "email").
   * @param {string} [config.list] - ID of a linked `<datalist>`.
   * @param {boolean} [config.readonly=false] - Whether the input is read-only.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    value,
    list,
    min,
    max,
    step,
    name,
    readonly = false,
    required = false,
    placeholder,
    autocomplete,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ name, placeholder, type: 'month', tags, mainClass });

    // --- set initial values ---
    if (value !== undefined) this.value = value;
    if (min !== undefined) this.min = min;
    if (max !== undefined) this.max = max;
    if (step !== undefined) this.step = step;
    if (list !== undefined) this.list = list;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    this.readonly = readonly;
    this.required = required;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string|Date} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string' && !(value instanceof Date))
      throw new TypeError(
        'TinyHtmlMonthInput: "value" must be a string in format "YYYY-MM" or date.',
      );
    if (value instanceof Date) {
      const year = value.getFullYear();
      const month = String(value.getMonth() + 1).padStart(2, '0');
      const formatted = `${year}-${month}`;
      this.setVal(formatted);
      return;
    }
    this.setVal(value);
  }

  /**
   * Reads the element’s `value` property.
   * @returns {string|null} - Current value of the element’s `value` property or `null` if unavailable.
   * @since — v1.24.1
   */
  get value() {
    return this.valTxt();
  }

  /**
   * Updates the element’s `min` property.
   * @param {string} min - New value for the element’s `min` property.
   * @since — v1.24.1
   */
  set min(min) {
    if (typeof min !== 'string')
      throw new TypeError('TinyHtmlMonthInput: "min" must be a string in format "YYYY-MM".');
    this.setAttr('min', min);
  }

  /**
   * Reads the `min` attribute.
   * @returns {string|null} - Current value of the `min` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get min() {
    return this.attrString('min');
  }

  /**
   * Updates the element’s `max` property.
   * @param {string} max - New value for the element’s `max` property.
   * @since — v1.24.1
   */
  set max(max) {
    if (typeof max !== 'string')
      throw new TypeError('TinyHtmlMonthInput: "max" must be a string in format "YYYY-MM".');
    this.setAttr('max', max);
  }

  /**
   * Reads the `max` attribute.
   * @returns {string|null} - Current value of the `max` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get max() {
    return this.attrString('max');
  }

  /**
   * Updates the element’s `step` property.
   * @param {number} step - New value for the element’s `step` property.
   * @since — v1.24.1
   */
  set step(step) {
    if (!Number.isInteger(step) || step < 1)
      throw new TypeError('TinyHtmlMonthInput: "step" must be a positive integer.');
    this.setAttr('step', step);
  }

  /**
   * Reads the `step` attribute.
   * @returns {number|null} - Current value of the `step` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get step() {
    return this.attrNumber('step');
  }

  /**
   * Updates the element’s `list` property.
   * @param {string} list - New value for the element’s `list` property.
   * @since — v1.24.1
   */
  set list(list) {
    if (typeof list !== 'string')
      throw new TypeError('TinyHtmlMonthInput: "list" must be a string (datalist id).');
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
      throw new TypeError('TinyHtmlMonthInput: "autocomplete" must be a string.');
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

export default TinyHtmlMonthInput;
