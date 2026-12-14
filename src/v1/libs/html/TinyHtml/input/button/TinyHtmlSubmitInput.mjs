import TinyHtmlInput from '../../TinyHtmlInput.mjs';

/**
 * TinyHtmlSubmitInput is a helper class for managing
 * <input type="submit"> elements with validation and attribute/property handling.
 *
 * @example
 * const submitBtn = new TinyHtmlSubmitInput({
 *   value: 'Send',
 *   formaction: '/submit',
 *   formenctype: 'multipart/form-data',
 *   formmethod: 'post',
 *   formnovalidate: true,
 *   formtarget: '_blank'
 * });
 * @since — v1.24.1
 */
class TinyHtmlSubmitInput extends TinyHtmlInput {
  /**
   * Creates a new TinyHtmlSubmitInput instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value] - Initial value (button label).
   * @param {string} [config.name] - Name of the input control.
   * @param {string} [config.placeholder] - Placeholder text (not common for submit inputs).
   * @param {'application/x-www-form-urlencoded'|'multipart/form-data'|'text/plain'} [config.formenctype] - Form encoding type.
   * @param {'get'|'post'|'dialog'} [config.formmethod] - Submission method.
   * @param {boolean} [config.formnovalidate=false] - Whether to bypass form validation.
   * @param {'_self'|'_blank'|'_parent'|'_top'|string} [config.formtarget] - Target browsing context for submission.
   * @param {string} [config.formaction] - URL to which the form is submitted.
   * @param {boolean} [config.readonly=false] - Whether the input is read-only.
   * @param {boolean} [config.required=false] - Whether the input is required.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    formenctype,
    formmethod,
    formnovalidate = false,
    formtarget,
    formaction,
    readonly = false,
    required = false,
    value,
    tags = [],
    name,
    placeholder,
    mainClass = '',
  } = {}) {
    super({ name, placeholder, type: 'submit', tags, mainClass, readonly, required });

    if (value !== undefined) this.value = value;
    if (formaction !== undefined) this.formaction = formaction;
    if (formenctype !== undefined) this.formenctype = formenctype;
    if (formmethod !== undefined) this.formmethod = formmethod;
    this.formnovalidate = formnovalidate;
    if (formtarget !== undefined) this.formtarget = formtarget;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string' && typeof value !== 'number')
      throw new TypeError('TinyHtmlSubmitInput: "value" must be a string or number.');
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
   * Updates the element’s `formaction` property.
   * @param {string} formaction - New value for the element’s `formaction` property.
   * @since — v1.24.1
   */
  set formaction(formaction) {
    if (typeof formaction !== 'string')
      throw new TypeError('TinyHtmlSubmitInput: "formaction" must be a string.');
    this.setAttr('formaction', formaction);
  }

  /**
   * Reads the `formaction` attribute.
   * @returns {string|null} - Current value of the `formaction` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get formaction() {
    return this.attrString('formaction');
  }

  /**
   * Updates the element’s `formenctype` property.
   * @param {'application/x-www-form-urlencoded'|'multipart/form-data'|'text/plain'} formenctype - New value for the element’s `formenctype` property.
   * @since — v1.24.1
   */
  set formenctype(formenctype) {
    const allowed = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];
    if (!allowed.includes(formenctype))
      throw new TypeError(
        `TinyHtmlSubmitInput: "formenctype" must be one of ${allowed.join(', ')}.`,
      );
    this.setAttr('formenctype', formenctype);
  }

  /**
   * Reads the `formenctype` attribute.
   * @returns {string|null} - Current value of the `formenctype` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get formenctype() {
    return this.attrString('formenctype');
  }

  /**
   * Updates the element’s `formmethod` property.
   * @param {'get'|'post'|'dialog'} formmethod - New value for the element’s `formmethod` property.
   * @since — v1.24.1
   */
  set formmethod(formmethod) {
    const allowed = ['get', 'post', 'dialog'];
    if (!allowed.includes(formmethod))
      throw new TypeError(
        `TinyHtmlSubmitInput: "formmethod" must be one of ${allowed.join(', ')}.`,
      );
    this.setAttr('formmethod', formmethod);
  }

  /**
   * Reads the `formmethod` attribute.
   * @returns {string|null} - Current value of the `formmethod` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get formmethod() {
    return this.attrString('formmethod');
  }

  /**
   * Updates the element’s `formnovalidate` property.
   * @param {boolean} formnovalidate - New value for the element’s `formnovalidate` property.
   * @since — v1.24.1
   */
  set formnovalidate(formnovalidate) {
    if (typeof formnovalidate !== 'boolean')
      throw new TypeError('TinyHtmlSubmitInput: "formnovalidate" must be a boolean.');
    if (formnovalidate) this.addProp('formnovalidate');
    else this.removeProp('formnovalidate');
  }

  /**
   * Reads the `formnovalidate` flag.
   * @returns {boolean} - Current value of the `formnovalidate` flag.
   * @since — v1.24.1
   */
  get formnovalidate() {
    return this.hasProp('formnovalidate');
  }

  /**
   * Updates the element’s `formtarget` property.
   * @param {string} formtarget - New value for the element’s `formtarget` property.
   * @since — v1.24.1
   */
  set formtarget(formtarget) {
    if (typeof formtarget !== 'string')
      throw new TypeError('TinyHtmlSubmitInput: "formtarget" must be a string.');
    this.setAttr('formtarget', formtarget);
  }

  /**
   * Reads the `formtarget` attribute.
   * @returns {string|null} - Current value of the `formtarget` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get formtarget() {
    return this.attrString('formtarget');
  }
}

export default TinyHtmlSubmitInput;
