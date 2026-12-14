import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyTextarea is a helper class for managing <textarea> elements.
 * It allows configuring all standard attributes such as rows, cols, placeholder,
 * autocomplete, spellcheck, and more, with validation.
 *
 * @example
 * const textarea = new TinyHtmlTextarea({
 *   rows: 5,
 *   placeholder: 'Write here...',
 *   required: true,
 *   maxlength: 200
 * });
 *
 * @extends TinyHtmlTemplate<HTMLTextAreaElement>
 * @since — v1.24.1
 */
class TinyHtmlTextarea extends TinyHtmlTemplate {
  /**
   * Creates a new TinyTextarea instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.value=""] - Initial text inside the textarea.
   * @param {number} [config.rows] - Number of visible text lines.
   * @param {number} [config.cols] - Number of character columns.
   * @param {string} [config.placeholder] - Placeholder text.
   * @param {'none'|'sentences'|'words'|'characters'|'on'|'off'} [config.autocapitalize] - Controls automatic capitalization.
   * @param {string} [config.autocomplete] - Autocomplete behavior ("on", "off", or token list).
   * @param {boolean} [config.autocorrect] - Autocorrect behavior ("on" or "off").
   * @param {boolean} [config.autofocus=false] - Whether the textarea should autofocus on load.
   * @param {string} [config.dirname] - Directionality of submitted text.
   * @param {boolean} [config.disabled=false] - Whether the textarea is disabled.
   * @param {string} [config.form] - The id of the associated form.
   * @param {number} [config.maxlength] - Maximum length in UTF-16 code units.
   * @param {number} [config.minlength] - Minimum length in UTF-16 code units.
   * @param {string} [config.name] - The name of the control.
   * @param {boolean} [config.readonly=false] - Whether the textarea is read-only.
   * @param {boolean} [config.required=false] - Whether the textarea is required.
   * @param {boolean|"default"} [config.spellcheck] - Spellcheck behavior.
   * @param {"hard"|"soft"|"off"} [config.wrap] - Wrapping behavior.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=''] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    value = '',
    rows,
    cols,
    placeholder,
    autocapitalize,
    autocomplete,
    autocorrect,
    autofocus = false,
    dirname,
    disabled = false,
    form,
    maxlength,
    minlength,
    name,
    readonly = false,
    required = false,
    spellcheck,
    wrap,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('textarea'), tags, mainClass);

    // value
    this.value = value;
    // rows
    if (rows !== undefined) this.rows = rows;
    // cols
    if (cols !== undefined) this.cols = cols;
    // placeholder
    if (placeholder !== undefined) this.placeholder = placeholder;
    // autocapitalize
    if (autocapitalize !== undefined) this.autocapitalize = autocapitalize;
    // autocomplete
    if (autocomplete !== undefined) this.autocomplete = autocomplete;
    // autocorrect
    if (autocorrect !== undefined) this.autocorrect = autocorrect;
    // autofocus
    this.autofocus = autofocus;
    // dirname
    if (dirname !== undefined) this.dirname = dirname;
    // disabled
    this.disabled = disabled;
    // form
    if (form !== undefined) this.form = form;
    // maxlength
    if (maxlength !== undefined) this.maxlength = maxlength;
    // minlength
    if (minlength !== undefined) this.minlength = minlength;
    // name
    if (name !== undefined) this.name = name;
    // --- readonly ---
    this.readonly = readonly;
    // --- required ---
    this.required = required;
    // spellcheck
    if (spellcheck !== undefined) this.spellcheck = spellcheck;
    // wrap
    if (wrap !== undefined) this.wrap = wrap;
  }

  /**
   * Updates the element’s `value` property.
   * @param {string} value - New value for the element’s `value` property.
   * @since — v1.24.1
   */
  set value(value) {
    if (typeof value !== 'string') throw new TypeError('TinyTextarea: "value" must be a string.');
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
   * Updates the element’s `rows` property.
   * @param {number} rows - New value for the element’s `rows` property.
   * @since — v1.24.1
   */
  set rows(rows) {
    if (!Number.isInteger(rows) || rows < 1)
      throw new TypeError('TinyTextarea: "rows" must be a positive integer.');
    this.setAttr('rows', rows);
  }

  /**
   * Reads the `rows` attribute.
   * @returns {number|null} - Current value of the `rows` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get rows() {
    return this.attrNumber('rows');
  }

  /**
   * Updates the element’s `cols` property.
   * @param {number} cols - New value for the element’s `cols` property.
   * @since — v1.24.1
   */
  set cols(cols) {
    if (!Number.isInteger(cols) || cols < 1)
      throw new TypeError('TinyTextarea: "cols" must be a positive integer.');
    this.setAttr('cols', cols);
  }

  /**
   * Reads the `cols` attribute.
   * @returns {number|null} - Current value of the `cols` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get cols() {
    return this.attrNumber('cols');
  }

  /**
   * Updates the element’s `placeholder` property.
   * @param {string} placeholder - New value for the element’s `placeholder` property.
   * @since — v1.24.1
   */
  set placeholder(placeholder) {
    if (typeof placeholder !== 'string')
      throw new TypeError('TinyTextarea: "placeholder" must be a string.');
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
   * Updates the element’s `autocapitalize` property.
   * @param {'none'|'sentences'|'words'|'characters'|'on'|'off'} autocapitalize - New value for the element’s `autocapitalize` property.
   * @since — v1.24.1
   */
  set autocapitalize(autocapitalize) {
    const valid = ['none', 'sentences', 'words', 'characters', 'on', 'off'];
    if (!valid.includes(autocapitalize))
      throw new TypeError(`TinyTextarea: "autocapitalize" must be one of ${valid.join(', ')}.`);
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
    if (typeof autocomplete !== 'string')
      throw new TypeError('TinyTextarea: "autocomplete" must be a string.');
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
   * Updates the element’s `autocorrect` property.
   * @param {boolean} autocorrect - New value for the element’s `autocorrect` property.
   * @since — v1.24.1
   */
  set autocorrect(autocorrect) {
    if (typeof autocorrect !== 'boolean')
      throw new TypeError('TinyTextarea: "autocorrect" must be "true" or "false".');
    this.setAttr('autocorrect', autocorrect ? 'on' : 'off');
    return;
  }

  /**
   * Reads the `autocorrect` attribute.
   * @returns {boolean|null} - Current value of the `autocorrect` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get autocorrect() {
    const autocorrect = this.attrString('autocorrect');
    if (autocorrect === 'on') return true;
    else if (autocorrect === 'off') return false;
    return null;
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
   * Updates the element’s `dirname` property.
   * @param {string} dirname - New value for the element’s `dirname` property.
   * @since — v1.24.1
   */
  set dirname(dirname) {
    if (typeof dirname !== 'string')
      throw new TypeError('TinyTextarea: "dirname" must be a string.');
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
    if (typeof form !== 'string') throw new TypeError('TinyTextarea: "form" must be a string.');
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
   * Updates the element’s `maxlength` property.
   * @param {number} maxlength - New value for the element’s `maxlength` property.
   * @since — v1.24.1
   */
  set maxlength(maxlength) {
    if (!Number.isInteger(maxlength) || maxlength < 1)
      throw new TypeError('TinyTextarea: "maxlength" must be a positive integer.');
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
   * Updates the element’s `minlength` property.
   * @param {number} minlength - New value for the element’s `minlength` property.
   * @since — v1.24.1
   */
  set minlength(minlength) {
    if (!Number.isInteger(minlength) || minlength < 0)
      throw new TypeError('TinyTextarea: "minlength" must be a non-negative integer.');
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
   * Updates the element’s `name` property.
   * @param {string} name - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(name) {
    if (typeof name !== 'string') throw new TypeError('TinyTextarea: "name" must be a string.');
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
   * Updates the element’s `readonly` property.
   * @param {boolean} readonly - New value for the element’s `readonly` property.
   * @since — v1.24.1
   */
  set readonly(readonly) {
    if (typeof readonly !== 'boolean') throw new TypeError('"readonly" must be a boolean.');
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
   * Updates the element’s `spellcheck` property.
   * @param {boolean|'default'} spellcheck - New value for the element’s `spellcheck` property.
   * @since — v1.24.1
   */
  set spellcheck(spellcheck) {
    if (![true, false, 'default'].includes(spellcheck))
      throw new TypeError('TinyTextarea: "spellcheck" must be "true", "false" or "default".');
    this.setAttr('spellcheck', typeof spellcheck === 'boolean' ? String(spellcheck) : spellcheck);
  }

  /**
   * Reads the `spellcheck` attribute.
   * @returns {boolean|'default'|null} - Current value of the `spellcheck` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get spellcheck() {
    const value = this.attrString('spellcheck');
    if (typeof value === 'boolean' || value === 'default') return value;
    return null;
  }

  /**
   * Updates the element’s `wrap` property.
   * @param {'hard'|'soft'|'off'} wrap - New value for the element’s `wrap` property.
   * @since — v1.24.1
   */
  set wrap(wrap) {
    const valid = ['hard', 'soft', 'off'];
    if (!valid.includes(wrap))
      throw new TypeError(`TinyTextarea: "wrap" must be one of ${valid.join(', ')}.`);
    this.setAttr('wrap', wrap);
  }

  /**
   * Reads the `wrap` attribute.
   * @returns {string|null} - Current value of the `wrap` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get wrap() {
    return this.attrString('wrap');
  }
}

export default TinyHtmlTextarea;
