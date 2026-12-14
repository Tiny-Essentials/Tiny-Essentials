/**
 * @typedef {import('bootstrap').Modal} Modal
 */

/**
 * @typedef {typeof import('bootstrap').Modal} ModalClass
 */

/**
 * @typedef {Object} CustomElementConfig
 * @property {string | string[]} [className] - CSS classes to be added to the element (as a string or an array of strings).
 * @property {Object<string, string|null>} [styles] - CSS properties and values (e.g., { 'background-color': '#000' }).
 */

/**
 * @typedef {Object} ModalOptions - Configuration options for the dialog content and buttons.
 * @property {string} [title] - The text to be displayed in the modal header.
 * @property {string} [confirmText] - The text to be displayed on the primary confirmation button.
 * @property {string} [cancelText] - The text to be displayed on the secondary cancel button.
 * @property {string} [defaultValue] - The initial value for the input field (used in prompts).
 * @property {CustomElementConfig} [modalConfig] - Customization for the main modal container.
 * @property {CustomElementConfig} [headerConfig] - Customization for the modal header.
 * @property {CustomElementConfig} [titleConfig] - Customization for the modal title.
 * @property {CustomElementConfig} [closeBtnConfig] - Customization for the close button.
 * @property {CustomElementConfig} [bodyConfig] - Customization for the modal body.
 * @property {CustomElementConfig} [footerConfig] - Customization for the modal footer.
 * @property {CustomElementConfig} [confirmBtnConfig] - Customization for the confirm button.
 * @property {CustomElementConfig} [cancelBtnConfig] - Customization for the cancel button.
 * @property {CustomElementConfig} [contentConfig] - Customization for the modal content container.
 * @property {CustomElementConfig} [dialogConfig] - Customization for the modal dialog wrapper.
 * @property {boolean} [closeOnEnter=true] - Whether pressing Enter confirms the dialog.
 * @property {boolean} [closeOnEscape=true] - Whether pressing Escape cancels the dialog.
 */

/**
 * Utility to replace native alert/confirm/prompt with Bootstrap 5 modals.
 * Built with strict DOM manipulation to prevent XSS.
 * @since — v1.28.19
 */
class BootstrapDialogs {
  /** @type {Modal|null} */
  static _activeInstance = null;
  /** @type {Modal|null} */
  static _loadingInstance = null;
  /** @type {HTMLElement|null} */
  static _modalElement = null;
  /** @type {HTMLElement|null} */
  static _loadingElement = null;
  /** @type {Function|null} */
  static _activeResolve = null;
  /** @type {'alert'|'confirm'|'prompt'|null} */
  static _activeType = null;
  /** @type {((event: KeyboardEvent) => void)|null} */
  static _activeKeydownHandler = null;

  /** @type {ModalClass|null} */
  static #Modal = null;

  /**
   * Default configurations for all modal elements to ensure consistent look.
   * @type {Object<string, CustomElementConfig>}
   */
  static #defaultConfig = {
    modalConfig: { className: ['modal', 'fade'], styles: { 'z-index': '1065' } },
    dialogConfig: { className: ['modal-dialog', 'modal-dialog-centered'], styles: {} },
    contentConfig: { className: ['modal-content', 'shadow-lg', 'border-0'], styles: {} },
    headerConfig: { className: ['modal-header', 'bg-body-tertiary'], styles: {} },
    titleConfig: { className: ['modal-title', 'fw-bold'], styles: {} },
    closeBtnConfig: { className: ['btn-close'], styles: {} },
    bodyConfig: {
      className: ['modal-body'],
      styles: { 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere' },
    },
    footerConfig: { className: ['modal-footer', 'border-top-0', 'pt-0'], styles: {} },
    confirmBtnConfig: { className: ['btn', 'btn-primary', 'fw-bold', 'px-4'], styles: {} },
    cancelBtnConfig: { className: ['btn', 'btn-secondary'], styles: {} },
  };

  /**
   * Gets a deep copy of the default configuration.
   * @returns {Object<string, CustomElementConfig>} - Current value of the default config.
   * @since — v1.28.19
   */
  static get defaultConfig() {
    return structuredClone(this.#defaultConfig);
  }

  /**
   * Sets the entire default configuration.
   * @param {Object<string, CustomElementConfig>} config - The new default configuration.
   * @throws {TypeError} If the configuration is invalid.
   * @since — v1.28.19
   */
  static set defaultConfig(config) {
    this._validateOptions(config);
    this.#defaultConfig = structuredClone(config);
  }

  /**
   * Sets the Modal class constructor (e.g., Bootstrap's Modal).
   * @param {ModalClass} Modal - The Bootstrap Modal class constructor.
   * @throws {Error} If a Modal class has already been set.
   * @since — v1.28.19
   */
  static set Modal(Modal) {
    if (BootstrapDialogs.#Modal !== null)
      throw new Error('Modal class has already been initialized.');
    BootstrapDialogs.#Modal = Modal;
  }

  /**
   * Gets the currently set Modal class constructor.
   * @returns {ModalClass} The currently configured Modal class.
   * @throws {Error} If no Modal class has been set.
   * @since — v1.28.19
   */
  static get Modal() {
    if (BootstrapDialogs.#Modal === null) throw new Error('Modal class has not been initialized.');
    return BootstrapDialogs.#Modal;
  }

  /**
   * Updates a specific configuration key by merging it with existing defaults.
   * @param {string} key - The key within #defaultConfig to update.
   * @param {CustomElementConfig} config - The partial or full configuration to merge.
   * @private
   * @since — v1.28.19
   */
  static _updateConfigKey(key, config) {
    if (!(key in this.#defaultConfig)) {
      throw new Error(`Invalid configuration key: ${key}`);
    }

    // Merge existing defaults with the new partial configuration
    const updatedConfig = {
      ...this.#defaultConfig[key],
      ...config,
      // Deep merge for styles object
      styles: {
        ...(this.#defaultConfig[key].styles || {}),
        ...(config.styles || {}),
      },
    };

    // Validate the merged object
    const validationWrapper = { [key]: updatedConfig };
    this._validateOptions(validationWrapper);

    this.#defaultConfig[key] = updatedConfig;
  }

  // --- Individual Configuration Setters ---

  /**
   * Updates the modal config.
   * @param {CustomElementConfig} cfg - New value for the modal config.
   * @since — v1.28.19
   */
  static set modalConfig(cfg) {
    this._updateConfigKey('modalConfig', cfg);
  }
  /**
   * Reads the modal config.
   * @since — v1.28.19
   */
  static get modalConfig() {
    return structuredClone(this.#defaultConfig.modalConfig);
  }
  /**
   * Updates the header config.
   * @param {CustomElementConfig} cfg - New value for the header config.
   * @since — v1.28.19
   */
  static set headerConfig(cfg) {
    this._updateConfigKey('headerConfig', cfg);
  }
  /**
   * Reads the header config.
   * @since — v1.28.19
   */
  static get headerConfig() {
    return structuredClone(this.#defaultConfig.headerConfig);
  }
  /**
   * Updates the title config.
   * @param {CustomElementConfig} cfg - New value for the title config.
   * @since — v1.28.19
   */
  static set titleConfig(cfg) {
    this._updateConfigKey('titleConfig', cfg);
  }
  /**
   * Reads the title config.
   * @since — v1.28.19
   */
  static get titleConfig() {
    return structuredClone(this.#defaultConfig.titleConfig);
  }
  /**
   * Updates the close btn config.
   * @param {CustomElementConfig} cfg - New value for the close btn config.
   * @since — v1.28.19
   */
  static set closeBtnConfig(cfg) {
    this._updateConfigKey('closeBtnConfig', cfg);
  }
  /**
   * Reads the close btn config.
   * @since — v1.28.19
   */
  static get closeBtnConfig() {
    return structuredClone(this.#defaultConfig.closeBtnConfig);
  }
  /**
   * Updates the body config.
   * @param {CustomElementConfig} cfg - New value for the body config.
   * @since — v1.28.19
   */
  static set bodyConfig(cfg) {
    this._updateConfigKey('bodyConfig', cfg);
  }
  /**
   * Reads the body config.
   * @since — v1.28.19
   */
  static get bodyConfig() {
    return structuredClone(this.#defaultConfig.bodyConfig);
  }
  /**
   * Updates the footer config.
   * @param {CustomElementConfig} cfg - New value for the footer config.
   * @since — v1.28.19
   */
  static set footerConfig(cfg) {
    this._updateConfigKey('footerConfig', cfg);
  }
  /**
   * Reads the footer config.
   * @since — v1.28.19
   */
  static get footerConfig() {
    return structuredClone(this.#defaultConfig.footerConfig);
  }
  /**
   * Updates the confirm btn config.
   * @param {CustomElementConfig} cfg - New value for the confirm btn config.
   * @since — v1.28.19
   */
  static set confirmBtnConfig(cfg) {
    this._updateConfigKey('confirmBtnConfig', cfg);
  }
  /**
   * Reads the confirm btn config.
   * @since — v1.28.19
   */
  static get confirmBtnConfig() {
    return structuredClone(this.#defaultConfig.confirmBtnConfig);
  }
  /**
   * Updates the cancel btn config.
   * @param {CustomElementConfig} cfg - New value for the cancel btn config.
   * @since — v1.28.19
   */
  static set cancelBtnConfig(cfg) {
    this._updateConfigKey('cancelBtnConfig', cfg);
  }
  /**
   * Reads the cancel btn config.
   * @since — v1.28.19
   */
  static get cancelBtnConfig() {
    return structuredClone(this.#defaultConfig.cancelBtnConfig);
  }
  /**
   * Updates the content config.
   * @param {CustomElementConfig} cfg - New value for the content config.
   * @since — v1.28.19
   */
  static set contentConfig(cfg) {
    this._updateConfigKey('contentConfig', cfg);
  }
  /**
   * Reads the content config.
   * @since — v1.28.19
   */
  static get contentConfig() {
    return structuredClone(this.#defaultConfig.contentConfig);
  }
  /**
   * Updates the dialog config.
   * @param {CustomElementConfig} cfg - New value for the dialog config.
   * @since — v1.28.19
   */
  static set dialogConfig(cfg) {
    this._updateConfigKey('dialogConfig', cfg);
  }
  /**
   * Reads the dialog config.
   * @since — v1.28.19
   */
  static get dialogConfig() {
    return structuredClone(this.#defaultConfig.dialogConfig);
  }

  /**
   * Helper to forcefully clean up body styles injected by Bootstrap JS.
   * @returns {void} - No return value.
   * @since — v1.28.19
   */
  static _restoreBody() {
    const hasDialog = this._modalElement;
    const hasLoading = this._loadingElement;

    // If no modal managed by this class is open, force body cleaning
    if (!hasDialog && !hasLoading) {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
      document.querySelectorAll('.modal-backdrop').forEach((backdrop) => backdrop.remove());
    }
  }

  /**
   * Applies custom classes and styles to a given element.
   * Combines default configurations with user-provided overrides.
   * @param {HTMLElement} element - The target element.
   * @param {CustomElementConfig} [defaultConfig] - The default configuration.
   * @param {CustomElementConfig} [userConfig] - The user customization.
   * @private
   * @since — v1.28.19
   */
  static _applyCustomizations(element, defaultConfig, userConfig) {
    // Helper to normalize className into a flat array of strings
    const normalizeClasses = (/** @type {string | string[] | undefined} */ val) => {
      if (!val) return [];
      if (Array.isArray(val)) return val.filter(Boolean);
      return val.split(' ').filter(Boolean);
    };

    // 1. Apply Classes (Additive)
    const defaultClasses = normalizeClasses(defaultConfig?.className);
    const userClasses = normalizeClasses(userConfig?.className);
    element.classList.add(...defaultClasses, ...userClasses);

    // 2. Apply Styles (User overrides defaults)
    const combinedStyles = {
      ...(defaultConfig?.styles || {}),
      ...(userConfig?.styles || {}),
    };

    for (const [property, value] of Object.entries(combinedStyles)) {
      element.style.setProperty(property, value);
    }
  }

  /**
   * Validates the ModalOptions object deeply.
   * @param {ModalOptions} options - The options to validate.
   * @throws {TypeError} If validation fails.
   * @private
   * @since — v1.28.19
   */
  static _validateOptions(options) {
    if (typeof options !== 'object' || options === null) {
      throw new TypeError('Options must be a non-null object.');
    }

    const configKeys = [
      'modalConfig',
      'headerConfig',
      'titleConfig',
      'bodyConfig',
      'footerConfig',
      'confirmBtnConfig',
      'cancelBtnConfig',
      'closeBtnConfig',
      'contentConfig',
      'dialogConfig',
    ];

    for (const key of configKeys) {
      // @ts-ignore
      if (options[key] !== undefined) {
        // @ts-ignore
        const config = options[key];
        if (typeof config !== 'object' || config === null) {
          throw new TypeError(`The property "${key}" must be an object.`);
        }
        if (
          config.className !== undefined &&
          typeof config.className !== 'string' &&
          !Array.isArray(config.className)
        ) {
          throw new TypeError(
            `The "className" property in "${key}" must be a string or an array of strings.`,
          );
        }
        if (config.styles !== undefined) {
          if (typeof config.styles !== 'object' || config.styles === null) {
            throw new TypeError(`The "styles" property in "${key}" must be an object.`);
          }
          for (const styleKey of Object.keys(config.styles)) {
            if (typeof config.styles[styleKey] !== 'string') {
              throw new TypeError(
                `The style property "${styleKey}" in "${key}" must have a string value.`,
              );
            }
          }
        }
      }
    }

    for (const key of ['closeOnEnter', 'closeOnEscape']) {
      const value = /** @type {Record<string, unknown>} */ (options)[key];
      if (value !== undefined && typeof value !== 'boolean') {
        throw new TypeError(`The property "${key}" must be a boolean.`);
      }
    }
  }

  /**
   * Displays a simple alert modal.
   * @param {string} message - The text message to be displayed to the user.
   * @param {ModalOptions} [options={}] - Configuration options for the alert modal.
   * @returns {Promise<void>} A promise that resolves when the alert is closed.
   * @since — v1.28.19
   */
  static async alert(message, options = {}) {
    const title = options.title ?? 'Alert';
    const confirmText = options.confirmText ?? 'OK';
    await this._show(title, message, false, confirmText, null, 'alert', options);
  }

  /**
   * Displays a confirmation modal.
   * @param {string} message - The question or message to be displayed to the user.
   * @param {ModalOptions} [options={}] - Configuration options for the confirmation modal.
   * @returns {Promise<boolean>} A promise that resolves with true if confirmed, or false if cancelled.
   * @since — v1.28.19
   */
  static async confirm(message, options = {}) {
    const title = options.title ?? 'Confirm';
    const confirmText = options.confirmText ?? 'Yes';
    const cancelText = options.cancelText ?? 'No';
    return await this._show(title, message, true, confirmText, cancelText, 'confirm', options);
  }

  /**
   * Displays a prompt modal with an input field.
   * @param {string} message - The instruction or question for the user.
   * @param {string} [defaultValue=''] - The initial value for the input field.
   * @param {ModalOptions} [options={}] - Configuration options for the prompt modal.
   * @returns {Promise<string|null>} A promise that resolves with the input value, or null if cancelled.
   * @since — v1.28.19
   */
  static async prompt(message, defaultValue = '', options = {}) {
    const title = options.title ?? 'Prompt';
    const confirmText = options.confirmText ?? 'Submit';
    const cancelText = options.cancelText ?? 'Cancel';

    // Build prompt body with an input element
    const bodyContainer = document.createElement('div');
    const textNode = document.createElement('div');
    textNode.textContent = message;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'form-control mt-2';
    input.id = 'bs-prompt-input';
    input.value = defaultValue;

    bodyContainer.append(textNode, input);

    return await this._show(title, bodyContainer, true, confirmText, cancelText, 'prompt', options);
  }

  /**
   * Displays a global, non-dismissible loading overlay for background/DB tasks.
   * If a loading overlay is already active, it updates the existing message and styles.
   * @param {string} [message='Processing...'] - The text to display while the loading state is active.
   * @param {CustomElementConfig} [config] - Customization for the loading message element.
   * @returns {void} - No return value.
   * @since — v1.28.19
   */
  static showLoading(message = 'Processing...', config = {}) {
    // Base configuration for the loading text
    const defaultTitleConfig = {
      className: [
        'fw-bold',
        'text-white',
        'shadow-sm',
        'px-4',
        'py-2',
        'rounded',
        'bg-dark',
        'bg-opacity-75',
      ],
    };

    // If a loading modal is already active, update the text and apply new styles/classes
    if (this._loadingInstance) {
      const titleElement = this._loadingElement?.querySelector('h5');
      if (titleElement) {
        titleElement.textContent = message;
        // Apply extra classes/styles to the existing element
        this._applyCustomizations(titleElement, defaultTitleConfig, config);
      }
      return;
    }

    const modal = document.createElement('div');
    modal.className = 'modal fade';
    modal.id = 'bs-loading-modal';
    modal.setAttribute('data-bs-backdrop', 'static');
    modal.setAttribute('data-bs-keyboard', 'false');
    modal.style.zIndex = '1070';

    const dialog = document.createElement('div');
    dialog.className = 'modal-dialog modal-dialog-centered modal-sm';

    const content = document.createElement('div');
    content.className = 'modal-content bg-transparent border-0 shadow-none';

    const body = document.createElement('div');
    body.className =
      'modal-body text-center d-flex flex-column align-items-center justify-content-center';

    const spinner = document.createElement('div');
    spinner.className = 'spinner-border text-primary shadow-sm mb-3';
    spinner.setAttribute('role', 'status');
    spinner.style.width = '4rem';
    spinner.style.height = '4rem';

    const title = document.createElement('h5');
    this._applyCustomizations(title, defaultTitleConfig, config);
    title.textContent = message;

    body.append(spinner, title);
    content.appendChild(body);
    dialog.appendChild(content);
    modal.appendChild(dialog);

    document.body.appendChild(modal);
    this._loadingElement = modal;
    this._loadingInstance = new BootstrapDialogs.Modal(modal, {
      backdrop: 'static',
      keyboard: false,
    });
    this._loadingInstance.show();
  }

  /**
   * Hides and destroys the active loading overlay.
   * @returns {void} - No return value.
   * @since — v1.28.19
   */
  static hideLoading() {
    if (this._loadingInstance) {
      this._loadingInstance.hide();
      this._loadingInstance.dispose();
      this._loadingInstance = null;
    }

    if (this._loadingElement) {
      this._loadingElement.remove();
      this._loadingElement = null;
    }

    this._restoreBody();
  }

  /**
   * Core method to build the modal DOM structure safely.
   * @param {string} titleText - The text to be placed in the modal header.
   * @param {HTMLElement|string} bodyContent - The content to be placed in the modal body.
   * @param {boolean} showCancel - Whether to display the cancel button.
   * @param {string} confirmText - The text for the confirmation button.
   * @param {string|null} [cancelText='Cancel'] - The text for the cancel button.
   * @param {ModalOptions} [options={}] - Configuration options for customization.
   * @returns {HTMLElement} The constructed modal element.
   * @since — v1.28.19
   */
  static _buildModalElement(
    titleText,
    bodyContent,
    showCancel,
    confirmText,
    cancelText = 'Cancel',
    options = {},
  ) {
    const modal = document.createElement('div');
    modal.setAttribute('tabindex', '-1');
    modal.setAttribute('aria-hidden', 'true');
    this._applyCustomizations(modal, this.#defaultConfig.modalConfig, options.modalConfig);

    const dialog = document.createElement('div');
    this._applyCustomizations(dialog, this.#defaultConfig.dialogConfig, options.dialogConfig);

    const content = document.createElement('div');
    this._applyCustomizations(content, this.#defaultConfig.contentConfig, options.contentConfig);

    // Header
    const header = document.createElement('div');
    this._applyCustomizations(header, this.#defaultConfig.headerConfig, options.headerConfig);

    const title = document.createElement('h5');
    title.textContent = titleText;
    this._applyCustomizations(title, this.#defaultConfig.titleConfig, options.titleConfig);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-bs-dismiss', 'modal');
    closeBtn.setAttribute('aria-label', 'Close');
    this._applyCustomizations(closeBtn, this.#defaultConfig.closeBtnConfig, options.closeBtnConfig);

    header.append(title, closeBtn);

    // Body
    const body = document.createElement('div');
    this._applyCustomizations(body, this.#defaultConfig.bodyConfig, options.bodyConfig);

    if (bodyContent instanceof Node) {
      body.appendChild(bodyContent);
    } else {
      body.textContent = bodyContent;
    }

    // Footer
    const footer = document.createElement('div');
    this._applyCustomizations(footer, this.#defaultConfig.footerConfig, options.footerConfig);

    if (showCancel) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.setAttribute('data-bs-dismiss', 'modal');
      cancelBtn.textContent = cancelText;
      this._applyCustomizations(
        cancelBtn,
        this.#defaultConfig.cancelBtnConfig,
        options.cancelBtnConfig,
      );
      footer.appendChild(cancelBtn);
    }

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.id = 'bs-modal-confirm';
    confirmBtn.textContent = confirmText;
    this._applyCustomizations(
      confirmBtn,
      this.#defaultConfig.confirmBtnConfig,
      options.confirmBtnConfig,
    );
    footer.appendChild(confirmBtn);

    content.append(header, body, footer);
    dialog.appendChild(content);
    modal.appendChild(dialog);

    return modal;
  }

  /**
   * Clean up any existing modal and resolve its promise.
   * @returns {void} - No return value.
   * @since — v1.28.19
   */
  static _cleanup() {
    if (this._activeKeydownHandler) {
      document.removeEventListener('keydown', this._activeKeydownHandler, true);
      this._activeKeydownHandler = null;
    }

    if (this._activeResolve) {
      /** @type {any} */
      let cancelValue;
      if (this._activeType === 'prompt') cancelValue = null;
      else if (this._activeType === 'confirm') cancelValue = false;
      else cancelValue = undefined;

      this._activeResolve(cancelValue);
      this._activeResolve = null;
    }

    if (this._activeInstance) {
      this._activeInstance.dispose();
      this._activeInstance = null;
    }

    if (this._modalElement) {
      this._modalElement.remove();
      this._modalElement = null;
    }

    this._restoreBody();
  }

  /**
   * Internal method to initialize the modal instance and handle lifecycle.
   * @param {string} title - The title text for the modal.
   * @param {HTMLElement|string} bodyContent - The content to be placed in the modal body.
   * @param {boolean} showCancel - Whether to include a cancel button.
   * @param {string} confirmText - The text for the confirmation button.
   * @param {string|null} [cancelText='Cancel'] - The text for the cancel button.
   * @param {'alert'|'confirm'|'prompt'} [type='alert'] - The type of dialog being shown.
   * @param {ModalOptions} [options={}] - Configuration options for customization.
   * @returns {Promise<any>} A promise that resolves with the user's action.
   * @since — v1.28.19
   */
  static _show(
    title,
    bodyContent,
    showCancel,
    confirmText,
    cancelText,
    type = 'alert',
    options = {},
  ) {
    this._validateOptions(options);
    this._cleanup();

    const closeOnEnter = options.closeOnEnter !== false;
    const closeOnEscape = options.closeOnEscape !== false;

    return new Promise((resolve) => {
      this._activeResolve = resolve;
      this._activeType = type;

      const modalElement = this._buildModalElement(
        title,
        bodyContent,
        showCancel,
        confirmText,
        cancelText,
        options,
      );
      this._modalElement = modalElement;
      document.body.appendChild(modalElement);

      const confirmBtn = modalElement.querySelector('#bs-modal-confirm');
      const inputField = modalElement.querySelector('#bs-prompt-input');

      if (!confirmBtn) {
        throw new Error('Critical Error: Confirm button not found in modal template.');
      }

      this._activeInstance = new BootstrapDialogs.Modal(modalElement, {
        keyboard: closeOnEscape,
      });

      /** @type {boolean} */
      let isConfirmed = false;

      /**
       * Handles the confirmation action.
       * @returns {void} - No return value.
       */
      const handleConfirm = () => {
        if (isConfirmed) return;
        isConfirmed = true;

        /** @type {any} */
        let value;
        if (type === 'prompt') {
          value = inputField instanceof HTMLInputElement ? inputField.value : null;
        } else {
          value = true;
        }

        this._activeInstance?.hide();
        resolve(value);
      };

      /**
       * Handles the keyboard shortcuts for confirming and cancelling the dialog.
       * @param {KeyboardEvent} event - The keyboard event dispatched on the document.
       * @returns {void} - No return value.
       */
      const handleKeydown = (event) => {
        if (event.key === 'Enter') {
          if (!closeOnEnter || event.isComposing || event.repeat) return;

          const target = event.target;
          if (target instanceof HTMLElement) {
            if (target.tagName === 'TEXTAREA' || target.isContentEditable) return;
            if (target.tagName === 'BUTTON') return;
          }

          event.preventDefault();
          handleConfirm();
          return;
        }

        if (event.key === 'Escape' && !closeOnEscape) {
          event.preventDefault();
          event.stopPropagation();
        }
      };

      confirmBtn.addEventListener('click', handleConfirm);
      document.addEventListener('keydown', handleKeydown, true);
      this._activeKeydownHandler = handleKeydown;

      // Handle cancel/close
      modalElement.addEventListener('hidden.bs.modal', () => {
        document.removeEventListener('keydown', handleKeydown, true);
        if (this._activeKeydownHandler === handleKeydown) {
          this._activeKeydownHandler = null;
        }

        if (this._activeResolve === resolve) {
          if (!isConfirmed) {
            /** @type {any} */
            let value;
            if (type === 'prompt') value = null;
            else if (type === 'confirm') value = false;
            else value = undefined;
            resolve(value);
          }
          this._activeResolve = null;
          this._activeInstance = null;
        }
        modalElement.remove();
        this._restoreBody();
      });

      this._activeInstance.show();

      if (type === 'prompt' && inputField) {
        modalElement.addEventListener('shown.bs.modal', () => {
          if (!(inputField instanceof HTMLInputElement)) return;
          inputField.focus();
          inputField.select();
        });
      }
    });
  }
}

export { BootstrapDialogs };

/**
 * Shows an alert dialog and resolves when it closes.
 *
 * @param {string} msg - The message to display.
 * @param {ModalOptions} [options] - Configuration options for the alert.
 * @returns {Promise<void>} - A promise that settles when `alert` completes.
 * @since — v1.28.19
 */
export const alert = (msg, options) => BootstrapDialogs.alert(msg, options);

/**
 * Shows a prompt dialog and resolves with the typed value.
 *
 * @param {string} msg - The message to display.
 * @param {string} [def] - The default value for the input field.
 * @param {ModalOptions} [options] - Configuration options for the prompt.
 * @returns {Promise<string|null>} - Response entered by the user.
 * @since — v1.28.19
 */
export const prompt = (msg, def, options) => BootstrapDialogs.prompt(msg, def, options);

/**
 * Shows a confirmation dialog and resolves with the answer.
 *
 * @param {string} msg - The message to display.
 * @param {ModalOptions} [options] - Configuration options for the confirmation.
 * @returns {Promise<boolean>} - Whether the user confirmed the request.
 * @since — v1.28.19
 */
export const confirm = (msg, options) => BootstrapDialogs.confirm(msg, options);

/**
 * Shows the loading overlay with an optional message.
 *
 * @param {string} msg - The message to display.
 * @param {CustomElementConfig} [config] - Customization for the loading message.
 * @returns {void} - No return value.
 * @since — v1.28.19
 */
export const showLoading = (msg, config) => BootstrapDialogs.showLoading(msg, config);

/**
 * Hides and destroys the active loading overlay.
 * @returns {void} - No return value.
 * @since — v1.28.19
 */
export const hideLoading = () => BootstrapDialogs.hideLoading();
