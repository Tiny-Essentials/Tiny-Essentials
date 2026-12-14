import TinyHtml from '../TinyHtml.mjs';
import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlSelect is a helper class for managing <select> elements.
 * It supports all standard attributes (multiple, autocomplete, autofocus, disabled, etc.)
 * and provides helpers for managing <option> elements.
 *
 * @example
 * const select = new TinyHtmlSelect({
 *   options: [
 *     { value: '1', label: 'One' },
 *     { value: '2', label: 'Two', selected: true }
 *   ],
 *   multiple: true,
 *   required: true,
 *   size: 5,
 *   name: 'numbers',
 * });
 *
 * @extends TinyHtmlTemplate<HTMLSelectElement>
 * @since — v1.24.1
 */
class TinyHtmlSelect extends TinyHtmlTemplate {
  /**
   * Creates a new custom <select> element with configurable options and attributes.
   *
   * @param {Object} [config={}] Configuration object for the select element.
   * @param {Array<{
   *   value: string,
   *   label: string | Element | TinyHtml<any>,
   *   selected?: boolean,
   *   allowHtml?: boolean
   * }>} [config.options=[]]
   *   An array of option definitions. Each option must provide a `value` and a `label`.
   *   The `label` can be a string, a DOM element, or a TinyHtml instance.
   *   The `selected` flag sets the option as initially selected.
   *   If `allowHtml` is true, the label will be interpreted as HTML instead of plain text.
   *
   * @param {boolean} [config.multiple=false]
   *   If true, allows selecting multiple options.
   *
   * @param {string} [config.autocomplete]
   *   Provides autocomplete hints for the control.
   *   Possible values include `"on"` or `"off"`.
   *
   * @param {boolean} [config.autofocus=false]
   *   If true, the element will automatically receive focus when the page loads.
   *
   * @param {boolean} [config.disabled=false]
   *   If true, disables the select element so it cannot be interacted with.
   *
   * @param {string} [config.form]
   *   Associates the select element with the `id` of a form element.
   *
   * @param {string} [config.name]
   *   The name of the select control, used when submitting forms.
   *
   * @param {boolean} [config.required=false]
   *   If true, the control must be selected before submitting the form.
   *
   * @param {number} [config.size]
   *   Defines the number of visible options in the dropdown (without scrolling).
   *
   * @param {string | string[] | Set<string>} [config.tags=[]]
   *   A set of tags or CSS classes that can be used for styling or categorization.
   *
   * @param {string} [config.mainClass='']
   *   A primary CSS class name to be applied to the select element.
   */
  constructor({
    options = [],
    multiple = false,
    autocomplete,
    autofocus = false,
    disabled = false,
    form,
    name,
    required = false,
    size,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('select'), tags, mainClass);

    this.multiple = multiple;
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    this.autofocus = autofocus;
    this.disabled = disabled;
    if (form !== undefined) this.form = form;
    if (name !== undefined) this.name = name;
    this.required = required;
    if (size !== undefined) this.sizeEl = size;

    for (const opt of options) {
      this.addOption(opt);
    }
  }

  /**
   * Updates the element’s `multiple` property.
   * @param {boolean} multiple - New value for the element’s `multiple` property.
   * @since — v1.24.1
   */
  set multiple(multiple) {
    if (typeof multiple !== 'boolean') throw new TypeError('"multiple" must be a boolean.');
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
   * Updates the element’s `autofocus` property.
   * @param {boolean} autofocus - New value for the element’s `autofocus` property.
   * @since — v1.24.1
   */
  set autofocus(autofocus) {
    if (typeof autofocus !== 'boolean') throw new TypeError('"autofocus" must be a boolean.');
    if (autofocus) this.addProp('autofocus');
    else this.removeProp('autofocus');
  }

  /**
   * Reads the `autofocus` flag.
   * @returns {boolean} - Current value of the `autofocus` flag.
   * @since — v1.24.1
   */
  get autofocus() {
    return this.hasProp('autofocus');
  }

  /**
   * Updates the element’s `disabled` property.
   * @param {boolean} disabled - New value for the element’s `disabled` property.
   * @since — v1.24.1
   */
  set disabled(disabled) {
    if (typeof disabled !== 'boolean') throw new TypeError('"disabled" must be a boolean.');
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
   * Updates the element’s `form` property.
   * @param {string} form - New value for the element’s `form` property.
   * @since — v1.24.1
   */
  set form(form) {
    if (typeof form !== 'string') throw new TypeError('"form" must be a string (form id).');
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
   * Updates the element’s `required` property.
   * @param {boolean} required - New value for the element’s `required` property.
   * @since — v1.24.1
   */
  set required(required) {
    if (typeof required !== 'boolean') throw new TypeError('"required" must be a boolean.');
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
   * Updates the element’s `sizeEl` property.
   * @param {number} size - New value for the element’s `sizeEl` property.
   * @since — v1.24.1
   */
  set sizeEl(size) {
    if (!Number.isInteger(size) || size < 0)
      throw new TypeError('"size" must be a non-negative integer.');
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

  /**
   * Adds an option element.
   * @param {{ value: string, label: string|Element|TinyHtml<any>, selected?: boolean, allowHtml?: boolean }} option - Option used by `addOption`.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  addOption({ value, label, allowHtml = false, selected = false }) {
    if (typeof value !== 'string') throw new TypeError('"value" must be a string.');
    if (typeof selected !== 'boolean') throw new TypeError('"selected" must be a boolean.');

    const opt = new TinyHtml(document.createElement('option'));
    opt.setAttr('value', value);

    if (typeof label === 'string') {
      if (!allowHtml) opt.setText(label);
      else opt.setHtml(label);
    } else if (label instanceof Element || label instanceof TinyHtml) {
      if (!allowHtml)
        throw new Error('addOption: Passing an Element/TinyHtml requires allowHtml=true.');
      opt.append(label);
    } else {
      throw new TypeError('"label" must be a string, Element, or TinyHtml instance.');
    }

    if (selected) opt.addProp('selected');
    this.append(opt);
    return this;
  }

  /**
   * Reads the element’s `value` property.
   * @returns {string} - Current value of the element’s `value` property.
   * @since — v1.24.1
   */
  get value() {
    if (this.multiple)
      throw new Error('TinyHtmlSelect.value: Use "values" getter for multiple selects.');
    return this.valTxt();
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} val - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(val) {
    if (this.multiple)
      throw new Error('TinyHtmlSelect.value: Use "values" setter for multiple selects.');
    if (typeof val !== 'string') throw new TypeError('"value" must be a string.');
    this.setValue(val);
  }

  /**
   * Reads the element’s `values` property.
   * @returns {string[]} - Current value of the element’s `values` property.
   * @since — v1.24.1
   */
  get values() {
    if (!this.multiple)
      throw new Error('TinyHtmlSelect.values: Use "value" getter for single select.');
    return Array.from(this.prop('selectedOptions')).map((o) => o.value);
  }

  /**
   * Updates the element’s `values` property.
   * @param {string[]} vals - New value for the element’s `values` property.
   * @since — v1.24.1
   */
  set values(vals) {
    if (!this.multiple)
      throw new Error('TinyHtmlSelect.values: Use "value" setter for single select.');
    if (!Array.isArray(vals) || !vals.every((v) => typeof v === 'string'))
      throw new TypeError('"values" must be an array of strings.');
    this.setValue(vals);
  }

  /**
   * Internal: apply selection to options.
   * @param {string|string[]} value - New value.
   * @returns {this} - The current instance for chaining.
   * @since — v1.24.1
   */
  setValue(value) {
    const values = Array.isArray(value) ? value : [value];
    for (const opt of this.prop('options')) {
      opt.selected = values.includes(opt.value);
    }
    return this;
  }
}

export default TinyHtmlSelect;
