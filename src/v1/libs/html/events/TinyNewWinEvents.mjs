import { EventEmitter } from 'events';
import { createCheckDestroyed } from '../../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyNewWinEvents');

/**
 * Stores polling intervals associated with window references.
 * Used to detect when the window is closed.
 *
 * @type {WeakMap<Window, NodeJS.Timeout>}
 */
const pollClosedInterval = new WeakMap();

/**
 * @callback handler
 * A function to handle incoming event payloads.
 * @param {any} [payload] - The data sent by the emitter.
 * @param {MessageEvent<any>} [event] - Metadata about the message.
 */

/**
 * Event map for {@link TinyNewWinEvents}.
 * Routed events are prefixed with `win:` followed by the route name.
 * @typedef {Record<`win:${string}`, (payload: any, event: MessageEvent) => void> & {
 *   WINDOW_REF_CLOSED: () => void,
 * }} TinyNewWinEventsMap
 */

/** @type {new (settings?: { targetOrigin?: string, url?: string, name?: string, features?: string }) => import('../../../jsdoc/EventEmitter.mjs').ICustomEventEmitter<TinyNewWinEventsMap>} */
const TypedEventEmitter = /** @type {any} */ (EventEmitter);

/**
 * TinyNewWinEvents provides structured communication between a main window
 * and a child window (created using window.open) using postMessage.
 *
 * It supports routing, queuing messages until handshake is ready,
 * connection status checks, and close detection.
 *
 * @class
 * @since — v1.20.0
 */
class TinyNewWinEvents extends TypedEventEmitter {
  /** @type {Window|null} Reference to the opened or parent window */
  #windowRef;

  /** @type {string} Expected origin for postMessage communication */
  #targetOrigin;

  /** @type {{ route: string, payload: any }[]} Queue of messages emitted before connection is ready */
  #pendingQueue = [];

  /** @type {boolean} True if handshake between windows is complete */
  #ready = false;

  /** @type {boolean} True if this instance is the main window (host) */
  #isHost = false;

  /** @type {NodeJS.Timeout|null} Interval for polling child window closure */
  #pollClosedInterval = null;

  /** @type {string} Internal message type for handshake */
  #readyEventName = '__TNE_READY__';

  /** @type {string} Internal message type for routed communication */
  #routeEventName = '__TNE_ROUTE__';

  /**
   * Tracks whether the instance has been destroyed.
   * @type {boolean}
   */
  #destroyed = false;

  /**
   * Gets the current destruction status of the instance.
   *
   * @returns {boolean} True if the instance is destroyed, false otherwise.
   * @since — v1.28.1
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Gets the internal handshake event name.
   * @returns {string} - Current value of the ready event name.
   * @since — v1.20.0
   */
  get readyEventName() {
    checkDestroy(this.#destroyed);
    return this.#readyEventName;
  }

  /**
   * Sets the internal handshake event name.
   * @param {string} name - New value for the ready event name.
   * @throws {TypeError} If the value is not a string.
   * @since — v1.20.0
   */
  set readyEventName(name) {
    checkDestroy(this.#destroyed);
    if (typeof name !== 'string')
      throw new TypeError('TinyNewWinEvents: readyEventName must be a string.');
    this.#readyEventName = name;
  }

  /**
   * Gets the internal route event name.
   * @returns {string} - Current value of the route event name.
   * @since — v1.20.0
   */
  get routeEventName() {
    checkDestroy(this.#destroyed);
    return this.#routeEventName;
  }

  /**
   * Sets the internal route event name.
   * @param {string} name - New value for the route event name.
   * @throws {TypeError} If the value is not a string.
   * @since — v1.20.0
   */
  set routeEventName(name) {
    checkDestroy(this.#destroyed);
    if (typeof name !== 'string')
      throw new TypeError('TinyNewWinEvents: routeEventName must be a string.');
    this.#routeEventName = name;
  }

  /**
   * Initializes a TinyNewWinEvents instance for communication.
   *
   * @param {Object} [settings={}] Configuration object.
   * @param {string} [settings.targetOrigin] Origin to enforce in postMessage.
   * @param {string} [settings.url] URL string to open.
   * @param {string} [settings.name] Window name (required if opening a new window).
   * @param {string} [settings.features] Features string for `window.open`.
   *
   * @throws {Error} If `name` is "_blank", which is not allowed.
   * @throws {TypeError} If `targetOrigin`, `url`, or `features` are not strings (when provided).
   * @throws {Error} If the window reference is invalid or already being tracked.
   */
  constructor({ targetOrigin, url, name, features } = {}) {
    super();
    if (typeof name === 'string' && name === '_blank')
      throw new Error(
        'TinyNewWinEvents: The window name "_blank" is not supported. Please use a custom name to allow tracking.',
      );
    if (typeof targetOrigin !== 'undefined' && typeof targetOrigin !== 'string')
      throw new TypeError('TinyNewWinEvents: The "targetOrigin" option must be a string.');
    if (typeof url !== 'undefined' && typeof url !== 'string')
      throw new TypeError('TinyNewWinEvents: The "url" option must be a string.');
    if (typeof features !== 'undefined' && typeof features !== 'string')
      throw new TypeError('TinyNewWinEvents: The "features" option must be a string if provided.');

    // Open Page
    if (typeof url === 'undefined') this.#windowRef = window.opener;
    // Main Page
    else {
      this.#windowRef = typeof url === 'string' ? window.open(url, name, features) : url;
      this.#isHost = true;
    }

    if (!this.#windowRef || pollClosedInterval.has(this.#windowRef))
      throw new Error('Invalid or duplicate window reference.');
    this.#targetOrigin = targetOrigin ?? window.location.origin;
    this._handleMessage = this.#handleMessage.bind(this);
    window.addEventListener('message', this._handleMessage, false);

    // Sends handshake if it is host (main window)
    if (!this.#isHost) {
      this.#postRaw(this.#readyEventName, null);
      this.#startCloseWatcher();
    }
  }

  /**
   * Returns the internal window reference.
   *
   * @returns {Window|null} - The internal window reference.
   * @since — v1.20.0
   */
  getWin() {
    checkDestroy(this.#destroyed);
    return this.#windowRef;
  }

  /**
   * Internal message handler.
   *
   * @param {MessageEvent} event - Event for `handleMessage`.
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  #handleMessage(event) {
    if (!event.source || (this.#windowRef && event.source !== this.#windowRef)) return;
    const { type, route, payload } = event.data || {};

    if (type === this.#readyEventName) {
      this.#ready = true;
      this.#flushQueue();
      this.#startCloseWatcher(); // start watcher after handshake (for child window)
      if (this.#isHost) this.#postRaw(this.#readyEventName, null);
      return;
    }

    if (type === this.#routeEventName) this.emit(`win:${route}`, payload, event);
  }

  /**
   * Sends all pending messages queued before handshake completion.
   *
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  #flushQueue() {
    while (this.#pendingQueue.length) {
      const data = this.#pendingQueue.shift();
      if (data) {
        const { route, payload } = data;
        this.winEmit(route, payload);
      }
    }
  }

  /**
   * Sends a raw postMessage with given type and payload.
   *
   * @param {string} type Internal message type
   * @param {any} payload Data to send
   * @param {string} [route=''] Optional route name
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  #postRaw(type, payload, route = '') {
    if (this.#windowRef && this.#windowRef.closed) return;
    this.#windowRef?.postMessage({ type, route, payload }, this.#targetOrigin);
  }

  /**
   * Closes the child window (only allowed from the host).
   *
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  close() {
    checkDestroy(this.#destroyed);
    if (!this.#isHost) throw new Error('Only host can close the window.');
    if (this.#windowRef && !this.#windowRef.closed) this.#windowRef.close();
  }

  /**
   * Emits a message to the other window on a specific route.
   * If the handshake is not yet complete, the message is queued.
   * Throws an error if the instance has already been destroyed.
   *
   * @param {string} route - Route name used to identify the message handler.
   * @param {any} payload - Data to send along with the message.
   * @throws {Error} If the instance is already destroyed.
   * @returns {void} - No return value.
   * @since — v1.28.0
   */
  winEmit(route, payload) {
    checkDestroy(this.#destroyed);
    if (typeof route !== 'string') throw new TypeError('Event name must be a string.');
    if (this.isDestroyed()) throw new Error('Cannot emit: instance has been destroyed.');
    if (!this.#ready) {
      this.#pendingQueue.push({ route, payload });
      return;
    }
    this.#postRaw(this.#routeEventName, payload, route);
  }

  /**
   * Checks if the connection is active and the window is still open.
   *
   * @returns {boolean} - Whether the connection is active and the window is still open.
   * @since — v1.20.0
   */
  isConnected() {
    checkDestroy(this.#destroyed);
    return this.#ready && this.#windowRef && !this.#windowRef.closed ? true : false;
  }

  /**
   * Starts polling to detect when the window is closed.
   *
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  #startCloseWatcher() {
    if (!this.#windowRef || this.#pollClosedInterval) return;
    this.#pollClosedInterval = setInterval(() => {
      if (this.#windowRef?.closed) {
        this.emit('WINDOW_REF_CLOSED');
        this.destroy();
      }
    }, 500);
    pollClosedInterval.set(this.#windowRef, this.#pollClosedInterval);
  }

  /**
   * Registers a callback for when the window is closed.
   *
   * @param {handler} callback Callback to run on close
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  onClose(callback) {
    checkDestroy(this.#destroyed);
    this.on('WINDOW_REF_CLOSED', callback);
  }

  /**
   * Unregisters a previously registered close callback.
   *
   * @param {handler} callback Callback to remove
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  offClose(callback) {
    checkDestroy(this.#destroyed);
    this.off('WINDOW_REF_CLOSED', callback);
  }

  /**
   * Checks if the communication instance has been destroyed.
   *
   * @returns {boolean} - Whether the communication instance has been destroyed.
   * @since — v1.20.0
   */
  isDestroyed() {
    return !this.#windowRef;
  }

  /**
   * Destroys the communication instance, cleaning up all resources and listeners.
   *
   * @returns {void} - No return value.
   * @since — v1.20.0
   */
  destroy() {
    if (!this.#windowRef) return;
    if (this.#pollClosedInterval) {
      clearInterval(this.#pollClosedInterval);
      this.#pollClosedInterval = null;
      pollClosedInterval.delete(this.#windowRef);
    }
    window.removeEventListener('message', this._handleMessage);
    this.#pendingQueue = [];
    this.#ready = false;
    this.#windowRef = null;
    this.removeAllListeners();
    this.#destroyed = true;
  }
}

export default TinyNewWinEvents;
