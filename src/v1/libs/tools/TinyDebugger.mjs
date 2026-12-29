import { EventEmitter } from 'events';
import { isValidObj } from '../../basics/objChecker.mjs';
import { browserIs } from '../../basics/browserDetector.mjs';

/**
 * A function that renders the timestamp that is prepended to every log entry.
 *
 * It receives the `Date` of the log call and the default formatted value, so a custom
 * formatter can either build the whole string from scratch or just wrap the default
 * output (for example, to paint it with ANSI colors).
 *
 * @typedef {(date: Date, defaultFormatted: string) => string} LogTimestampFormatter
 */

/**
 * @typedef {Object} DebuggerConstructor
 * @property {Partial<Console>} logger - A custom logger (must implement Console methods).
 * @property {string} id - The unique identifier for this debugger instance.
 * @property {boolean} [autoHideId=false] - Whether to hide the instance id whenever a sub id is set.
 * @property {boolean} debugMode - Whether to enable internal debug logging.
 * @property {boolean} [canEmitLogs=false] - Whether to emit debug events to listeners.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {boolean} [logConfigChanges=false] - Log debugger initialization and setting changes in debug mode.
 * @property {boolean} [useLogTimestamp=false] - Whether to prepend a timestamp (local timezone) to every log entry.
 * @property {LogTimestampFormatter|null} [formatLogTimestamp=null] - Custom timestamp formatter used when `useLogTimestamp` is enabled.
 */

/**
 * A `console`-compatible facade. Every method delegates to a TinyDebugger instance.
 * @typedef {Object} ConsoleFacade
 * @property {(...data: any[]) => void} log - Writes a log message.
 * @property {(...data: any[]) => void} info - Writes an informational message.
 * @property {(...data: any[]) => void} warn - Writes a warning message.
 * @property {(...data: any[]) => void} error - Writes an error message.
 * @property {(...data: any[]) => void} debug - Writes a debug message.
 * @property {(...data: any[]) => void} dirxml - Writes an XML representation.
 * @property {(...data: any[]) => void} group - Starts a log group.
 * @property {(...data: any[]) => void} groupCollapsed - Starts a collapsed log group.
 * @property {(...data: any[]) => void} trace - Writes a stack trace.
 * @property {(condition: boolean, ...data: any[]) => void} assert - Logs when the condition is false.
 * @property {(item: any, options?: import('util').InspectOptions) => void} dir - Logs an object.
 * @property {(tabularData: any, properties?: string[]) => void} table - Logs a table.
 * @property {() => void} clear - Clears the console.
 * @property {() => void} groupEnd - Ends the current log group.
 * @property {(label?: string) => void} count - Logs the call count for a label.
 * @property {(label?: string) => void} countReset - Resets the counter for a label.
 * @property {(label?: string) => void} time - Starts a timer.
 * @property {(label?: string) => void} timeEnd - Stops a timer.
 * @property {(label?: string, ...data: any[]) => void} timeLog - Logs the current timer value.
 * @property {(label?: string) => void} timeStamp - Adds a timestamp marker.
 * @property {(label?: string) => void} profile - Starts a profiler.
 * @property {(label?: string) => void} profileEnd - Stops a profiler.
 */

/**
 * Event map for {@link TinyDebugger}.
 *
 * The `string & {}` key lets subclasses emit custom events while preserving
 * literal keys in `keyof TinyDebuggerEvents` for editor completion. A plain
 * string index would hide the built-in names from on() and emit().
 *
 * @typedef {{
 *   setLogSubId: (value: string) => void,
 *   setUseLogColors: (value: boolean) => void,
 *   setDebugMode: (value: boolean) => void,
 *   ['debug:clear']: () => void,
 *   ['debug:groupEnd']: () => void,
 *   ['debug:logLabel']: (logType: string, label?: string) => void,
 *   ['debug:timeLog']: (label?: string, ...args: any[]) => void,
 *   ['debug:assert']: (condition?: boolean, ...args: any[]) => void,
 *   ['debug:dir']: (item?: any, options?: any) => void,
 *   ['debug:table']: (tabularData?: any, properties?: string[]) => void,
 *   ['debug:log']: (prefix: string, message: string, ...args: any[]) => void,
 * }} DebuggerBuiltins
 * @typedef {DebuggerBuiltins & Record<string & {}, (...args: any[]) => void>} TinyDebuggerEvents
 */

/** @import { ICustomEventEmitter } from '../../jsdoc/EventEmitter.mjs' */
/**
 * Keep the built-in emit signatures available inside the generic base. The
 * open signature also carries the concrete subclass map, so its fallback
 * cannot accept invalid arguments for known subclass events.
 * @type {new <Extra = {}>() => {
 *   emit<K extends keyof DebuggerBuiltins>(event: K, ...args: Parameters<DebuggerBuiltins[K]>): boolean;
 * } & ICustomEventEmitter<Pick<Extra, Extract<keyof Extra, string>> & TinyDebuggerEvents>}
 */
const TypedEventEmitter = /** @type {any} */ (EventEmitter);

/**
 * A lightweight debugging utility that wraps console methods and provides event emission.
 * @template [Extra={}]
 * @extends {TypedEventEmitter<Extra>}
 * @since — v1.28.8
 */
class TinyDebugger extends TypedEventEmitter {
  /** @type {Partial<Console>} */
  #logger;

  /** @type {string} */
  #logId;

  /** @type {string|null} */
  #logSubId = null;

  /** @type {boolean} */
  #canEmitLogs;

  /** @type {boolean} */
  #logConfigChanges;

  /** @type {boolean} */
  #debugMode;

  /** @type {boolean} */
  #useLogColors;

  /** @type {boolean} */
  #autoHideId;

  /** @type {boolean} */
  #useLogTimestamp;

  /** @type {LogTimestampFormatter|null} */
  #formatLogTimestamp;

  /**
   * Colors (ANSI Escape Codes)
   * @type {Map<string, string>}
   */
  #colorMap = new Map([
    // Log types mapping (for automatic usage)
    ['log', '\x1b[37m'], // White
    ['info', '\x1b[36m'], // Cyan
    ['warn', '\x1b[33m'], // Yellow
    ['error', '\x1b[31m'], // Red
    ['debug', '\x1b[35m'], // Magenta
    ['main_class', '\x1b[34m'], // Blue
    ['sub_class', '\x1b[32m'], // Green
    ['reset', '\x1b[0m'], // Reset

    // Color names mapping (for manual usage via _color_)
    ['black', '\x1b[30m'],
    ['red', '\x1b[31m'],
    ['green', '\x1b[32m'],
    ['yellow', '\x1b[33m'],
    ['blue', '\x1b[34m'],
    ['magenta', '\x1b[35m'],
    ['cyan', '\x1b[36m'],
    ['white', '\x1b[37m'],
    ['gray', '\x1b[90m'],
  ]);

  /**
   * Prefixes
   * @type {Map<string, string>}
   */
  #prefixMap = new Map([
    ['log', '[_log_LOG_reset_]'],
    ['info', '[_info_INFO_reset_]'],
    ['warn', '[_warn_WARN_reset_]'],
    ['error', '[_error_ERROR_reset_]'],
    ['debug', '[_debug_DEBUG_reset_]'],
  ]);

  /**
   * Creates an instance of TinyDebugger.
   * @param {DebuggerConstructor} config - The configuration object.
   * @throws {TypeError} If parameters do not match the required types.
   */
  constructor({
    logger,
    id,
    debugMode,
    canEmitLogs = false,
    useLogColors = false,
    autoHideId = false,
    logConfigChanges = false,
    useLogTimestamp = false,
    formatLogTimestamp = null,
  }) {
    super();
    if (!isValidObj(logger)) {
      throw new TypeError('Logger must be an object that implements the Console interface.');
    }
    if (typeof id !== 'string') {
      throw new TypeError('Logger instance id must be a string.');
    }
    if (typeof debugMode !== 'boolean') {
      throw new TypeError('debugMode must be a boolean.');
    }
    if (typeof canEmitLogs !== 'boolean') {
      throw new TypeError('canEmitLogs must be a boolean.');
    }
    if (typeof useLogColors !== 'boolean') {
      throw new TypeError('useLogColors must be a boolean.');
    }
    if (typeof autoHideId !== 'boolean') {
      throw new TypeError('autoHideId must be a boolean.');
    }
    if (typeof useLogTimestamp !== 'boolean') {
      throw new TypeError('useLogTimestamp must be a boolean.');
    }
    if (formatLogTimestamp !== null && typeof formatLogTimestamp !== 'function') {
      throw new TypeError('formatLogTimestamp must be a function or null.');
    }

    if (logConfigChanges !== true && logConfigChanges !== false) {
      throw new TypeError('logConfigChanges must be a boolean.');
    }

    this.#logConfigChanges = logConfigChanges;
    this.#logId = id;
    this.#logger = logger;
    this.#debugMode = debugMode;
    this.#canEmitLogs = canEmitLogs;
    this.#autoHideId = autoHideId;
    this.#useLogColors = browserIs() !== 'firefox' ? useLogColors : false;
    this.#useLogTimestamp = useLogTimestamp;
    this.#formatLogTimestamp = formatLogTimestamp;

    if (this.#logConfigChanges) {
      this.log('info', `Emit logs of debug mode set to: ${this.#debugMode ? 'ON' : 'OFF'}`);
      this.log('info', 'Custom logger assigned.');
    }
  }

  /**
   * Reads the log id.
   * @returns {string} The instance debug id.
   * @since — v1.28.8
   */
  get logId() {
    return this.#logId;
  }

  /**
   * Reads the log sub id.
   * @returns {string} The instance debug sub id.
   * @since — v1.29.0
   */
  get logSubId() {
    if (typeof this.#logSubId !== 'string') {
      throw new Error(
        'logSubId has not been set yet. Assign a string to "logSubId" before reading it.',
      );
    }
    return this.#logSubId;
  }

  /**
   * Updates the log sub id.
   * @param {string} value - The new instance debug sub id.
   * @throws {Error} If the sub id has not been set yet.
   * @since — v1.29.0
   */
  set logSubId(value) {
    if (typeof value !== 'string') {
      throw new TypeError(`logSubId must be a string. Received: ${typeof value}.`);
    }
    if (this.#logSubId !== null) {
      throw new Error(`logSubId is already set to "${this.#logSubId}" and cannot be reassigned.`);
    }
    this.#logSubId = value;
    this.emit('setLogSubId', value);
  }

  /**
   * Reports whether the instance can emit logs.
   * @returns {boolean} Whether event emission is enabled.
   * @since — v1.28.8
   */
  get canEmitLogs() {
    return this.#canEmitLogs;
  }

  /**
   * Reads the use log colors.
   * @returns {boolean} True if log colors mode is enabled.
   * @since — v1.28.8
   */
  get useLogColors() {
    return this.#useLogColors;
  }

  /**
   * Updates the use log colors.
   * @param {boolean} value - Enables or disables log colors mode.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.28.8
   */
  set useLogColors(value) {
    if (typeof value !== 'boolean') {
      throw new TypeError('useLogColors must be a boolean.');
    }
    this.#useLogColors = value;
    if (this.#logConfigChanges)
      this.log('info', `Log Colors usage mode set to: ${this.#useLogColors ? 'ON' : 'OFF'}`);
    this.emit('setUseLogColors', value);
  }

  /**
   * Reads the debug mode.
   * @returns {boolean} True if debug mode is enabled.
   * @since — v1.28.8
   */
  get debugMode() {
    return this.#debugMode;
  }

  /**
   * Updates the debug mode.
   * @param {boolean} value - Enables or disables debug mode.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.28.8
   */
  set debugMode(value) {
    if (typeof value !== 'boolean') {
      throw new TypeError('debugMode must be a boolean.');
    }
    this.#debugMode = value;
    if (this.#logConfigChanges)
      this.log('info', `Debug mode set to: ${this.#debugMode ? 'ON' : 'OFF'}`);
    this.emit('setDebugMode', value);
  }

  /**
   * Reads the use log timestamp.
   * @returns {boolean} True if the timestamp prefix is enabled.
   * @since — v1.30.0
   */
  get useLogTimestamp() {
    return this.#useLogTimestamp;
  }

  /**
   * Updates the use log timestamp.
   * @param {boolean} value - Enables or disables the timestamp prefix.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.30.0
   */
  set useLogTimestamp(value) {
    if (typeof value !== 'boolean') {
      throw new TypeError('useLogTimestamp must be a boolean.');
    }
    this.#useLogTimestamp = value;
    if (this.#logConfigChanges)
      this.log('info', `Log timestamp usage mode set to: ${this.#useLogTimestamp ? 'ON' : 'OFF'}`);
  }

  /**
   * Reads the format log timestamp.
   * @returns {LogTimestampFormatter|null} The custom timestamp formatter, if any.
   * @since — v1.30.0
   */
  get formatLogTimestamp() {
    return this.#formatLogTimestamp;
  }

  /**
   * Updates the format log timestamp.
   * @param {LogTimestampFormatter|null} value - The custom timestamp formatter.
   * @throws {TypeError} If the value is neither a function nor null.
   * @since — v1.30.0
   */
  set formatLogTimestamp(value) {
    if (value !== null && typeof value !== 'function') {
      throw new TypeError('formatLogTimestamp must be a function or null.');
    }
    this.#formatLogTimestamp = value;
  }

  /**
   * Formats a `Date` using the local timezone of the runtime.
   * @param {Date} date - The date to format.
   * @returns {string} The `YYYY-MM-DD HH:mm:ss.SSS` representation in local time.
   * @since — v1.30.0
   */
  #formatLocalTimestamp(date) {
    /**
     * Pads the value to the requested width.
     * @param {number} value - The number to pad.
     * @param {number} [size=2] - The target length.
     * @returns {string} The padded value.
     */
    const pad = (value, size = 2) => String(value).padStart(size, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    const millis = pad(date.getMilliseconds(), 3);
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${millis}`;
  }

  /**
   * Builds the timestamp prefix that is prepended to every log entry.
   * @returns {string} The formatted timestamp, or an empty string when disabled.
   * @since — v1.30.0
   */
  #buildTimestampPrefix() {
    if (!this.#useLogTimestamp) return '';

    const now = new Date();
    const formatted = this.#formatLocalTimestamp(now);
    const value = this.#formatLogTimestamp ? this.#formatLogTimestamp(now, formatted) : formatted;

    return typeof value === 'string' ? value : String(value);
  }

  /**
   * Adds a new color shortcut.
   * @param {string} id - The shortcut ID (e.g., 'red').
   * @param {string} code - The replacement string (e.g., ANSI code).
   * @since — v1.28.8
   */
  _addLogColor(id, code) {
    this.#colorMap.set(id, code);
  }

  /**
   * Removes a color shortcut.
   * @param {string} id - The shortcut ID to remove.
   * @since — v1.28.8
   */
  _removeLogColor(id) {
    this.#colorMap.delete(id);
  }

  /**
   * Adds a new prefix shortcut.
   * @param {string} id - The shortcut ID (e.g., 'info').
   * @param {string} text - The text to insert (e.g., '[INFO]').
   * @since — v1.28.8
   */
  _addLogPrefix(id, text) {
    this.#prefixMap.set(id, text);
  }

  /**
   * Removes a prefix shortcut.
   * @param {string} id - The shortcut ID to remove.
   * @since — v1.28.8
   */
  _removeLogPrefix(id) {
    this.#prefixMap.delete(id);
  }

  /**
   * Internal method to apply prefix and color replacements.
   * @param {string} text - The text to format.
   * @returns {string} The formatted text.
   * @since — v1.28.8
   */
  #applyFormatting(text) {
    if (typeof text !== 'string') return text;
    let result = text;

    // 1. Apply Prefixes first
    for (const [id, value] of this.#prefixMap) {
      const regex = new RegExp(`\\:${id}\\:`, 'g');
      result = result.replace(regex, value);
    }

    // 2. Apply Color shortcuts second
    for (const [id, value] of this.#colorMap) {
      const regex = new RegExp(`\\_${id}\\_`, 'g');
      result = result.replace(regex, this.#useLogColors ? value : '');
    }

    return result;
  }

  /**
   * Internal method to apply prefix and color replacements.
   * @param {string} text - The text to format.
   * @returns {string} The formatted text.
   * @since — v1.29.0
   */
  _applyLogFormatting(text) {
    return this.#applyFormatting(text);
  }

  /**
   * Clears the console.
   * @returns {void|undefined} - No return value.
   * @since — v1.28.8
   */
  logClear() {
    if (!this.#debugMode) return;
    if (this.#canEmitLogs) this.emit('debug:clear');
    return this.#logger.clear ? this.#logger.clear() : console.clear();
  }

  /**
   * Ends the current console group.
   * @returns {void|undefined} - No return value.
   * @since — v1.28.8
   */
  logGroupEnd() {
    if (!this.#debugMode) return;
    if (this.#canEmitLogs) this.emit('debug:groupEnd');
    return this.#logger.groupEnd ? this.#logger.groupEnd() : console.groupEnd();
  }

  /**
   * Logs a specific console type with an optional label.
   * @param {'count' | 'countReset' | 'time' | 'timeEnd' | 'profile' | 'profileEnd' | 'timeStamp'} logType - The console method to use.
   * @param {string} [label] - The label to associate with the log.
   * @throws {TypeError} If the specified logType is not supported or label is not a string.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  logLabel(logType, label) {
    if (!this.#debugMode) return;

    const validTypes = [
      'count',
      'countReset',
      'time',
      'timeEnd',
      'profile',
      'profileEnd',
      'timeStamp',
    ];
    if (!validTypes.includes(logType)) {
      throw new TypeError(`Invalid logType. Expected one of: ${validTypes.join(', ')}`);
    }

    if (label !== undefined && typeof label !== 'string') {
      throw new TypeError('The label must be a string.');
    }

    const log = this.#logger[logType] ? this.#logger[logType] : console[logType];
    if (!log)
      throw new TypeError(
        `The log type "${logType}" is not supported by the provided logger or console.`,
      );

    if (this.#canEmitLogs) this.emit('debug:logLabel', logType, label);
    return log(label);
  }

  /**
   * Starts a timer with a label.
   * @param {string} [label] - The label for the timer.
   * @param {...any} args - Additional arguments for the timer.
   * @throws {TypeError} If label is not a string.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  logTimeLabel(label, ...args) {
    if (!this.#debugMode) return;
    if (this.#canEmitLogs) this.emit('debug:timeLog', label, ...args);
    return this.#logger.timeLog
      ? this.#logger.timeLog(label, ...args)
      : console.timeLog(label, ...args);
  }

  /**
   * Asserts a condition and logs a message if the condition is false.
   * @param {boolean} [condition] - The condition to evaluate.
   * @param {...any} args - Arguments to log if the condition is false.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  logAssert(condition, ...args) {
    if (!this.#debugMode) return;
    if (this.#canEmitLogs) this.emit('debug:assert', condition, ...args);
    return this.#logger.assert
      ? this.#logger.assert(condition, ...args)
      : console.assert(condition, ...args);
  }

  /**
   * Logs an element as a JavaScript object.
   * @param {any} [item] - The object to inspect.
   * @param {import('util').InspectOptions} [options] - Inspection options.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  logDir(item, options) {
    if (!this.#debugMode) return;
    if (this.#canEmitLogs) this.emit('debug:dir', item, options);
    return this.#logger.dir ? this.#logger.dir(item, options) : console.dir(item, options);
  }

  /**
   * Displays a table of objects.
   * @param {any} [tabularData] - The data to be displayed in a table.
   * @param {string[]} [properties] - The properties (columns) to display.
   * @throws {TypeError} If properties is provided but is not an array of strings.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  logTable(tabularData, properties) {
    if (!this.#debugMode) return;
    if (properties !== undefined) {
      if (!Array.isArray(properties) || !properties.every((p) => typeof p === 'string')) {
        throw new TypeError('Properties must be an array of strings.');
      }
    }

    if (this.#canEmitLogs) this.emit('debug:table', tabularData, properties);
    return this.#logger.table
      ? this.#logger.table(tabularData, properties)
      : console.table(tabularData, properties);
  }

  /**
   * Internal helper to handle debug logging.
   * @param {'log' | 'info' | 'warn' | 'error' | 'debug' | 'dirxml' | 'group' | 'groupCollapsed' | 'trace'} logType - The console method to use.
   * @param {string} message - The message to log.
   * @param {...any} args - Additional arguments to pass to the logger.
   * @throws {TypeError} If logType is invalid or message is not a string.
   * @returns {void} - No return value.
   * @since — v1.28.8
   */
  log(logType, message, ...args) {
    if (!this.#debugMode) return;

    const validTypes = [
      'log',
      'info',
      'warn',
      'error',
      'debug',
      'dirxml',
      'group',
      'groupCollapsed',
      'trace',
    ];
    if (!validTypes.includes(logType)) {
      throw new TypeError(`Invalid logType. Expected one of: ${validTypes.join(', ')}`);
    }
    if (typeof message !== 'string') {
      throw new TypeError('The message must be a string.');
    }

    let prefix = this.#logId;
    let subPrefix = this.#logSubId ?? '';
    let formattedMessage = message;
    const showId = !this.#autoHideId || typeof this.#logSubId !== 'string';

    prefix = showId ? this.#applyFormatting(prefix) : '';
    if (subPrefix) subPrefix = this.#applyFormatting(subPrefix);
    formattedMessage = this.#applyFormatting(formattedMessage);
    const idPrefix = `${prefix}${subPrefix ? (showId ? ` ${subPrefix}` : subPrefix) : ''}`;

    const timestamp = this.#applyFormatting(this.#buildTimestampPrefix());
    const fullPrefix = timestamp ? (idPrefix ? `${timestamp} ${idPrefix}` : timestamp) : idPrefix;

    const logFunc = this.#logger[logType] ? this.#logger[logType] : console[logType];

    if (logFunc) {
      if (this.#canEmitLogs) this.emit('debug:log', fullPrefix, formattedMessage, ...args);
      return logFunc(fullPrefix, formattedMessage, ...args);
    } else {
      if (this.#canEmitLogs) this.emit('debug:log', fullPrefix, formattedMessage, ...args);
      return console.log(fullPrefix, formattedMessage, ...args);
    }
  }

  /**
   * Forwards a `console`-style call to the internal `log` method.
   * @param {'log' | 'info' | 'warn' | 'error' | 'debug' | 'dirxml' | 'group' | 'groupCollapsed' | 'trace'} logType - The console method to use.
   * @param {any[]} data - The arguments forwarded to the logger.
   * @returns {void} - No return value.
   * @since — v1.29.0
   */
  #forwardLog(logType, data) {
    const [message = '', ...rest] = data;
    return typeof message === 'string'
      ? this.log(logType, message, ...rest)
      : this.log(logType, '', message, ...rest);
  }

  /**
   * Builds a `console`-compatible facade bound to this instance.
   * Every call is routed through the existing logging methods, so formatting,
   * debug mode and event emission keep working without extra code.
   * @returns {ConsoleFacade} A `console`-compatible object bound to this instance.
   * @since — v1.29.0
   */
  toConsole() {
    return {
      log: (...data) => this.#forwardLog('log', data),
      info: (...data) => this.#forwardLog('info', data),
      warn: (...data) => this.#forwardLog('warn', data),
      error: (...data) => this.#forwardLog('error', data),
      debug: (...data) => this.#forwardLog('debug', data),
      dirxml: (...data) => this.#forwardLog('dirxml', data),
      group: (...data) => this.#forwardLog('group', data),
      groupCollapsed: (...data) => this.#forwardLog('groupCollapsed', data),
      trace: (...data) => this.#forwardLog('trace', data),
      assert: (condition, ...data) => this.logAssert(condition, ...data),
      dir: (item, options) => this.logDir(item, options),
      table: (tabularData, properties) => this.logTable(tabularData, properties),
      clear: () => this.logClear(),
      groupEnd: () => this.logGroupEnd(),
      count: (label) => this.logLabel('count', label),
      countReset: (label) => this.logLabel('countReset', label),
      time: (label) => this.logLabel('time', label),
      timeEnd: (label) => this.logLabel('timeEnd', label),
      timeLog: (label, ...data) => this.logTimeLabel(label, ...data),
      timeStamp: (label) => this.logLabel('timeStamp', label),
      profile: (label) => this.logLabel('profile', label),
      profileEnd: (label) => this.logLabel('profileEnd', label),
    };
  }
}

export default TinyDebugger;
