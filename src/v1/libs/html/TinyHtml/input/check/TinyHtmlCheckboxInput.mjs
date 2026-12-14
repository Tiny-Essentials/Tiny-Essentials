import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlCheckboxInput is a helper class for managing <input type="checkbox"> elements.
 * It allows configuring standard attributes such as name, value, checked, readonly, and required,
 * with validation and getter/setter consistency.
 *
 * @example
 * const checkbox = new TinyHtmlCheckboxInput({
 *   name: 'acceptTerms',
 *   checked: true,
 *   value: 'yes'
 * });
 * @since — v1.24.1
 */
class TinyHtmlCheckboxInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlCheckboxInput instance.
   * @param {Object} config - Configuration object.
   * @param {boolean} [config.checked=false] - Whether the checkbox is checked.
   * @param {string} config.name - Input name attribute.
   * @param {string} [config.value] - Input value when checked.
   * @param {boolean} [config.readonly=false] - Whether the checkbox is readonly.
   * @param {boolean} [config.required=false] - Whether the checkbox is required.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If an attribute is of the wrong type.
   */
  constructor({
    checked = false,
    name,
    value,
    readonly = false,
    required = false,
    tags = [],
    mainClass = '',
  }) {
    super({ type: 'checkbox', name, tags, mainClass, readonly, required });

    // checked
    this.checked = checked;

    // value
    if (value !== undefined) this.value = value;
  }

  /**
   * Updates the element’s `checked` property.
   * @param {boolean} checked - New value for the element’s `checked` property.
   * @since — v1.24.1
   */
  set checked(checked) {
    if (typeof checked !== 'boolean') {
      throw new TypeError('TinyHtmlCheckboxInput: "checked" must be a boolean.');
    }
    if (checked) this.addProp('checked');
    else this.removeProp('checked');
  }

  /**
   * Reads the `checked` flag.
   * @returns {boolean} - Current value of the `checked` flag.
   * @since — v1.24.1
   */
  get checked() {
    return this.hasProp('checked');
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new TypeError('TinyHtmlCheckboxInput: "value" must be a string.');
    }
    this.setAttr('value', value);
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
   * Checks the checkbox.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  check() {
    this.checked = true;
    return this;
  }

  /**
   * Unchecks the checkbox.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  uncheck() {
    this.checked = false;
    return this;
  }

  /**
   * Toggles the checkbox state.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  toggle() {
    this.checked = !this.checked;
    return this;
  }
}

export default TinyHtmlCheckboxInput;
