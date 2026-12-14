import TinyHtml from '../TinyHtml.mjs';
import TinyHtmlTemplate from './TinyHtmlTemplate.mjs';

/**
 * TinyHtmlButton is a helper class for <button> elements with full attribute support and validation.
 * It extends TinyHtmlTemplate for direct DOM manipulation.
 *
 * Supported attributes:
 * - autofocus
 * - command, commandfor
 * - disabled
 * - form, formaction, formenctype, formmethod, formnovalidate, formtarget
 * - name
 * - popovertarget, popovertargetaction
 * - type (button|submit|reset)
 * - value
 *
 * @extends TinyHtmlTemplate<HTMLButtonElement>
 * @since — v1.24.1
 */
class TinyHtmlButton extends TinyHtmlTemplate {
  /**
   * Creates a new TinyHtmlButton instance.
   *
   * @param {Object} config - Configuration object for the button.
   * @param {string|Element|TinyHtml<any>} config.label - The text/HTML/element to place inside the button.
   *   If a non-string Element/TinyHtml is provided, `allowHtml` must be true.
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes to apply.
   * @param {boolean} [config.allowHtml=false] - Whether to allow HTML or DOM nodes as label.
   * @param {'button'|'submit'|'reset'} [config.type='button'] - Button type. Allowed values: "button", "submit", "reset".
   * @param {boolean} [config.autofocus=false] - Whether the button should autofocus on load.
   * @param {'show-modal'|'close'|'request-close'|'show-popover'|'hide-popover'|'toggle-popover'} [config.command] - Command action (built-ins: "show-modal","close","request-close","show-popover","hide-popover","toggle-popover")
   *   or a custom command which MUST start with `--` (two hyphens).
   * @param {string} [config.commandfor] - ID of the element controlled by the command. Must be a non-empty string.
   * @param {boolean} [config.disabled=false] - Whether the button is disabled.
   * @param {string} [config.form] - ID of the associated <form>. Must be a non-empty string if provided.
   * @param {string} [config.formaction] - URL that overrides the form action when this button is used to submit.
   * @param {'application/x-www-form-urlencoded'|'multipart/form-data'|'text/plain'} [config.formenctype]
   *   - Encoding type used when the button submits the form.
   * @param {'get'|'post'|'dialog'} [config.formmethod] - HTTP method used for this button submission.
   * @param {boolean} [config.formnovalidate=false] - If true, disables validation when this button submits.
   * @param {'_self'|'_blank'|'_parent'|'_top'|'_unfencedTop'} [config.formtarget] - Target browsing context for this button's submission (keywords or name).
   * @param {string} [config.name] - Button name (sent with value when submitting).
   * @param {string} [config.popovertarget] - ID of the popover to control (non-empty string).
   * @param {'show'|'hide'|'toggle'} [config.popovertargetaction] - Action for popovertarget.
   * @param {string} [config.value] - Value submitted with the form when this button is used.
   * @param {string} [config.mainClass=''] - Main CSS class to append to the element.
   *
   * @throws {TypeError} If `label` is not a string, Element, or TinyHtml instance.
   * @throws {Error} If an Element/TinyHtml `label` is passed but `allowHtml` is false.
   * @throws {TypeError} If `type` is not one of "button", "submit", "reset".
   * @throws {TypeError} If `allowHtml` is not a boolean.
   * @throws {TypeError} If `autofocus`, `disabled` or `formnovalidate` are not booleans.
   * @throws {TypeError} If `command` is not a valid builtin command nor a custom `--*` token.
   * @throws {TypeError} If `commandfor`, `form`, `formaction`, `name`, `popovertarget`, or `value` are not strings.
   * @throws {TypeError} If `formenctype` is not one of the allowed encodings.
   * @throws {TypeError} If `formmethod` is not one of 'get','post','dialog'.
   * @throws {TypeError} If `formtarget` is not a valid keyword or browsing context name.
   */
  constructor({
    label,
    tags = [],
    allowHtml = false,
    type = 'button',
    autofocus = false,
    command,
    commandfor,
    disabled = false,
    form,
    formaction,
    formenctype,
    formmethod,
    formnovalidate = false,
    formtarget,
    name,
    popovertarget,
    popovertargetaction,
    value,
    mainClass = '',
  }) {
    super(document.createElement('button'), tags, mainClass);

    if (label === undefined || label === null)
      throw new TypeError('TinyHtmlButton: "label" is required.');
    this.setLabel(label, allowHtml);

    this.type = type;
    this.autofocus = autofocus;
    this.disabled = disabled;
    this.formnovalidate = formnovalidate;

    if (command !== undefined) this.command = command;
    if (commandfor !== undefined) this.commandfor = commandfor;
    if (form !== undefined) this.form = form;
    if (formaction !== undefined) this.formaction = formaction;
    if (formenctype !== undefined) this.formenctype = formenctype;
    if (formmethod !== undefined) this.formmethod = formmethod;
    if (formtarget !== undefined) this.formtarget = formtarget;
    if (name !== undefined) this.name = name;
    if (popovertarget !== undefined) this.popovertarget = popovertarget;
    if (popovertargetaction !== undefined) this.popovertargetaction = popovertargetaction;
    if (value !== undefined) this.value = value;
  }

  /**
   * Updates the button label with text, HTML, or an element.
   *
   * @param {string|Element|TinyHtml<any>} label - The new label.
   * @param {boolean} [allowHtml=false] - Whether to allow raw HTML or DOM elements.
   * @returns {this} - The current instance for chaining.
   * @throws {TypeError} If the label is invalid.
   * @throws {Error} If DOM/HTML is passed but allowHtml=false.
   * @since — v1.24.1
   */
  setLabel(label, allowHtml = false) {
    if (typeof label === 'string') {
      if (!allowHtml) this.setText(label);
      else this.setHtml(label);
    } else if (label instanceof Element || label instanceof TinyHtml) {
      if (!allowHtml)
        throw new Error('setLabel: Passing an Element/TinyHtml requires allowHtml=true.');
      this.empty().append(label);
    } else {
      throw new TypeError("setLabel: 'label' must be a string, Element, or TinyHtml instance.");
    }
    return this;
  }

  // --- Getters & Setters ---

  /**
   * Reads the `type` attribute.
   * @returns {string|null} - Current value of the `type` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get type() {
    return this.attrString('type');
  }
  /**
   * Updates the element’s `type` property.
   * @param {'button'|'submit'|'reset'} val - New value for the element’s `type` property.
   * @since — v1.24.1
   */
  set type(val) {
    const allowed = ['button', 'submit', 'reset'];
    if (typeof val !== 'string' || !allowed.includes(val))
      throw new TypeError(`TinyHtmlButton.type must be one of: ${allowed.join(', ')}`);
    this.setAttr('type', val);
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
   * Updates the element’s `disabled` property.
   * @param {boolean} state - New value for the element’s `disabled` property.
   * @since — v1.24.1
   */
  set disabled(state) {
    if (typeof state !== 'boolean') throw new TypeError('TinyHtmlButton.disabled must be boolean.');
    if (state) this.addProp('disabled');
    else this.removeProp('disabled');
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
   * Updates the element’s `autofocus` property.
   * @param {boolean} state - New value for the element’s `autofocus` property.
   * @since — v1.24.1
   */
  set autofocus(state) {
    if (typeof state !== 'boolean')
      throw new TypeError('TinyHtmlButton.autofocus must be boolean.');
    if (state) this.addProp('autofocus');
    else this.removeProp('autofocus');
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
   * Updates the element’s `formnovalidate` property.
   * @param {boolean} state - New value for the element’s `formnovalidate` property.
   * @since — v1.24.1
   */
  set formnovalidate(state) {
    if (typeof state !== 'boolean')
      throw new TypeError('TinyHtmlButton.formnovalidate must be boolean.');
    if (state) this.addProp('formnovalidate');
    else this.removeProp('formnovalidate');
  }

  /**
   * Reads the `command` attribute.
   * @returns {string|null} - Current value of the `command` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get command() {
    return this.attrString('command');
  }
  /**
   * Updates the element’s `command` property.
   * @param {'show-modal'|'close'|'request-close'|'show-popover'|'hide-popover'|'toggle-popover'} cmd - New value for the element’s `command` property.
   * @since — v1.24.1
   */
  set command(cmd) {
    const builtins = [
      'show-modal',
      'close',
      'request-close',
      'show-popover',
      'hide-popover',
      'toggle-popover',
    ];
    if (typeof cmd !== 'string' || (!builtins.includes(cmd) && !cmd.startsWith('--')))
      throw new TypeError(
        'TinyHtmlButton.command must be a built-in or custom string starting with "--".',
      );
    this.setAttr('command', cmd);
  }

  /**
   * Reads the `commandfor` attribute.
   * @returns {string|null} - Current value of the `commandfor` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get commandfor() {
    return this.attrString('commandfor');
  }
  /**
   * Updates the element’s `commandfor` property.
   * @param {string} val - New value for the element’s `commandfor` property.
   * @since — v1.24.1
   */
  set commandfor(val) {
    if (typeof val !== 'string' || !val.trim())
      throw new TypeError('TinyHtmlButton.commandfor must be a non-empty string.');
    this.setAttr('commandfor', val);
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
   * Updates the element’s `form` property.
   * @param {string} val - New value for the element’s `form` property.
   * @since — v1.24.1
   */
  set form(val) {
    if (typeof val !== 'string' || !val.trim())
      throw new TypeError('TinyHtmlButton.form must be a non-empty string.');
    this.setAttr('form', val);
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
   * Updates the element’s `formaction` property.
   * @param {string} val - New value for the element’s `formaction` property.
   * @since — v1.24.1
   */
  set formaction(val) {
    if (typeof val !== 'string' || !val.trim())
      throw new TypeError('TinyHtmlButton.formaction must be a non-empty string.');
    this.setAttr('formaction', val);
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
   * Updates the element’s `formenctype` property.
   * @param {'application/x-www-form-urlencoded'|'multipart/form-data'|'text/plain'} val - New value for the element’s `formenctype` property.
   * @since — v1.24.1
   */
  set formenctype(val) {
    const valid = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];
    if (!valid.includes(val))
      throw new TypeError(`TinyHtmlButton.formenctype must be one of: ${valid.join(', ')}`);
    this.setAttr('formenctype', val);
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
   * Updates the element’s `formmethod` property.
   * @param {'get'|'post'|'dialog'} val - New value for the element’s `formmethod` property.
   * @since — v1.24.1
   */
  set formmethod(val) {
    const valid = ['get', 'post', 'dialog'];
    if (typeof val !== 'string' || !valid.includes(val.toLowerCase()))
      throw new TypeError(`TinyHtmlButton.formmethod must be one of: ${valid.join(', ')}`);
    this.setAttr('formmethod', val.toLowerCase());
  }

  /**
   * Reads the `formtarget` attribute.
   * @returns {string|null} - Current value of the `formtarget` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get formtarget() {
    return this.attrString('formtarget');
  }
  /**
   * Updates the element’s `formtarget` property.
   * @param {'_self'|'_blank'|'_parent'|'_top'|'_unfencedTop'} val - New value for the element’s `formtarget` property.
   * @since — v1.24.1
   */
  set formtarget(val) {
    const validTargets = ['_self', '_blank', '_parent', '_top', '_unfencedTop'];
    const validName = /^[a-zA-Z_][\w-]*$/;
    if (typeof val !== 'string' || (!validTargets.includes(val) && !validName.test(val)))
      throw new TypeError(
        `TinyHtmlButton.formtarget must be a keyword (${validTargets.join(', ')}) or valid name.`,
      );
    this.setAttr('formtarget', val);
  }

  /**
   * Reads the `name` attribute.
   * @returns {string|null} - Current value of the `name` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get name() {
    return this.attr('name');
  }
  /**
   * Updates the element’s `name` property.
   * @param {string} val - New value for the element’s `name` property.
   * @since — v1.24.1
   */
  set name(val) {
    if (typeof val !== 'string' || !val.trim())
      throw new TypeError('TinyHtmlButton.name must be a non-empty string.');
    this.setAttr('name', val);
  }

  /**
   * Reads the `popovertarget` attribute.
   * @returns {string|null} - Current value of the `popovertarget` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get popovertarget() {
    return this.attr('popovertarget');
  }
  /**
   * Updates the element’s `popovertarget` property.
   * @param {string} val - New value for the element’s `popovertarget` property.
   * @since — v1.24.1
   */
  set popovertarget(val) {
    if (typeof val !== 'string' || !val.trim())
      throw new TypeError('TinyHtmlButton.popovertarget must be a non-empty string.');
    this.setAttr('popovertarget', val);
  }

  /**
   * Reads the `popovertargetaction` attribute.
   * @returns {string|null} - Current value of the `popovertargetaction` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get popovertargetaction() {
    return this.attrString('popovertargetaction');
  }
  /**
   * Updates the element’s `popovertargetaction` property.
   * @param {'show'|'hide'|'toggle'} val - New value for the element’s `popovertargetaction` property.
   * @since — v1.24.1
   */
  set popovertargetaction(val) {
    const allowed = ['show', 'hide', 'toggle'];
    if (typeof val !== 'string' || !allowed.includes(val))
      throw new TypeError(
        `TinyHtmlButton.popovertargetaction must be one of: ${allowed.join(', ')}`,
      );
    this.setAttr('popovertargetaction', val);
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
   * Updates the element’s `value` property.
   * @since — v1.24.1
   */
  set value(val) {
    if (typeof val !== 'string') throw new TypeError('TinyHtmlButton.value must be a string.');
    this.setAttr('value', val);
    this.setVal(val);
  }
}

export default TinyHtmlButton;
