import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlInput is a helper class for managing <input> elements.
 * It allows configuring all standard attributes such as type, value, placeholder,
 * name, and form-related flags with validation.
 *
 * @example
 * const input = new TinyHtmlInput({
 *   type: 'text',
 *   placeholder: 'Your name',
 *   required: true
 * });
 *
 * @extends TinyHtmlTemplate<HTMLInputElement>
 * @since — v1.24.1
 */
class TinyHtmlInput extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.type="text"] - Input type (e.g., "text", "password", "email").
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {string} [config.name] - Input name.
   * @param {boolean} [config.disabled=false] - Whether input is disabled.
   * @param {boolean} [config.readonly=false] - Whether input is readonly.
   * @param {boolean} [config.required=false] - Whether input is required.
   * @param {string} [config.form] - ID of a form element.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    type = 'text',
    placeholder,
    name,
    disabled = false,
    readonly = false,
    required = false,
    form,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('input'), tags, mainClass);

    this.type = type;
    if (placeholder !== undefined) this.placeholder = placeholder;
    if (name !== undefined) this.name = name;
    this.disabled = disabled;
    this.readonly = readonly;
    this.required = required;
    if (form !== undefined) this.form = form;
  }

  /**
   * Updates the element’s `type` property.
   * @param {string} type - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(type) {
    if (typeof type !== 'string' || !type.trim())
      throw new TypeError('TinyHtmlInput: "type" must be a non-empty string.');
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
   * Updates the element’s `placeholder` property.
   * @param {string} placeholder - New value for the element’s `placeholder` property.
   * @since — v1.24.1
   */
  set placeholder(placeholder) {
    if (typeof placeholder !== 'string')
      throw new TypeError('TinyHtmlInput: "placeholder" must be a string.');
    this.setAttr('placeholder', placeholder);
  }

  /**
   * Reads the `placeholder` attribute.
   * @returns {string|null} - Current value of the `placeholder` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get placeholder() {
    return this.attrString('placeholder');
  }

  /**
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string') throw new TypeError('TinyHtmlInput: "name" must be a string.');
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
   * Updates the element’s `disabled` property.
   * @param {boolean} disabled - New value for the element’s `disabled` property.
   * @since — v1.24.1
   */
  set disabled(disabled) {
    if (typeof disabled !== 'boolean')
      throw new TypeError('TinyHtmlInput: "disabled" must be a boolean.');
    if (disabled) this.addProp('disabled');
    else this.removeProp('disabled');
  }

  /**
   * Reads the `disabled` flag.
   * @returns {boolean} - Current value of the `disabled` flag.
   * @since — v1.24.1
   */
  get disabled() {
    return this.hasProp('disabled');
  }

  /**
   * Updates the element’s `readonly` property.
   * @param {boolean} readonly - New value for the element’s `readonly` property.
   * @since — v1.24.1
   */
  set readonly(readonly) {
    if (typeof readonly !== 'boolean')
      throw new TypeError('TinyHtmlInput: "readonly" must be a boolean.');
    if (readonly) this.addProp('readonly');
    else this.removeProp('readonly');
  }

  /**
   * Reads the `readonly` flag.
   * @returns {boolean} - Current value of the `readonly` flag.
   * @since — v1.24.1
   */
  get readonly() {
    return this.hasProp('readonly');
  }

  /**
   * Updates the element’s `required` property.
   * @param {boolean} required - New value for the element’s `required` property.
   * @since — v1.24.1
   */
  set required(required) {
    if (typeof required !== 'boolean')
      throw new TypeError('TinyHtmlInput: "required" must be a boolean.');
    if (required) this.addProp('required');
    else this.removeProp('required');
  }

  /**
   * Reads the `required` flag.
   * @returns {boolean} - Current value of the `required` flag.
   * @since — v1.24.1
   */
  get required() {
    return this.hasProp('required');
  }

  /**
   * Updates the element’s `form` property.
   * @param {string} form - New value for the element’s `form` property.
   * @since — v1.24.1
   */
  set form(form) {
    if (typeof form !== 'string') throw new TypeError('TinyHtmlInput: "form" must be a string.');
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
   * Updates the element’s `sizeEl` property.
   * @param {number} size - New value for the element’s `sizeEl` property.
   * @since — v1.24.1
   */
  set sizeEl(size) {
    if (!Number.isInteger(size) || size < 1)
      throw new TypeError('TinyHtmlUrlInput: "size" must be a positive integer.');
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

export default TinyHtmlInput;
