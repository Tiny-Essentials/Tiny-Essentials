import TinyHtmlInput from '../TinyHtmlInput.mjs';

/**
 * TinyHtmlHiddenInput is a helper class for managing
 * <input type="hidden"> elements. It provides validation
 * and structured getters/setters for common attributes.
 *
 * @example
 * const hidden = new TinyHtmlHiddenInput({
 *   name: 'csrf_token',
 *   value: '12345',
 *   required: true
 * });
 *
 * @extends TinyHtmlInput
 * @since — v1.24.1
 */
class TinyHtmlHiddenInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlHiddenInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value of the input.
   * @param {string} [config.name] - The name of the control.
   * @param {string} [config.autocomplete] - Autocomplete hint (e.g., "on", "off", "email").
   * @param {string} [config.dirname] - Directionality field name (for text-based inputs).
   * @param {boolean} [config.readonly=false] - Whether the input is read-only.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    name,
    value,
    dirname,
    autocomplete,
    readonly = false,
    required = false,
    tags = [],
    mainClass = '',
  } = {}) {
    super({ type: 'hidden', name, tags, mainClass });

    if (value !== undefined) this.value = value;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    if (dirname !== undefined) this.dirname = dirname;
    this.readonly = readonly;
    this.required = required;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string')
      throw new TypeError('TinyHtmlHiddenInput: "value" must be a string.');
    this.setAttr('value', String(value));
  }

  /**
   * Reads the `value` attribute.
   * @returns {string|null} - Current value of the `value` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get value() {
    return this.attrString('value');
  }

  /**
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string')
      throw new TypeError('TinyHtmlHiddenInput: "name" must be a string.');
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
   * Updates the element’s `autocomplete` property.
   * @param {string} autocomplete - New value for the element’s `autocomplete` property.
   * @since — v1.24.1
   */
  set autocomplete(autocomplete) {
    if (typeof autocomplete !== 'string')
      throw new TypeError('TinyHtmlHiddenInput: "autocomplete" must be a string.');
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
      throw new TypeError('TinyHtmlHiddenInput: "dirname" must be a string.');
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

export default TinyHtmlHiddenInput;
