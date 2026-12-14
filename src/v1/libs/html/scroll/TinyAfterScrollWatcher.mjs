import { createCheckDestroyed } from '../../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyAfterScrollWatcher');

/**
 * @typedef {(() => void)} FnData - Function with no arguments and no return value
 */

/**
 * A function that handles a scroll event.
 * It receives a standard `Event` object when a scroll occurs.
 *
 * @typedef {(ev: Event) => void} OnScrollFunc
 */

/**
 * A scroll tracker that queues functions to be executed
 * after the user stops scrolling a specific element or the window.
 * @template {Element|Window} ScrollElement
 * @since — v1.16.1
 */
class TinyAfterScrollWatcher {
  /** @type {ScrollElement} */
  #scrollTarget;

  /**
   * Reads the scroll target.
   * @since — v1.27.0
   */
  get scrollTarget() {
    checkDestroy(this.#destroyed);
    return this.#scrollTarget;
  }

  /** @type {null|NodeJS.Timeout} */
  #lastScrollTime = null;

  /** @type {FnData[]} */
  #afterScrollQueue = [];

  /**
   * Reads the after scroll queue size.
   * @since — v1.27.0
   */
  get afterScrollQueueSize() {
    checkDestroy(this.#destroyed);
    return this.#afterScrollQueue.length;
  }

  /** @type {number} */
  #inactivityTime = 100;

  /** @type {Set<OnScrollFunc>} */
  #externalScrollListeners = new Set();

  /** @type {Set<FnData>} */
  #onStopListeners = new Set();

  /** @type {boolean} */
  #destroyed = false;

  /**
   * Reads the destroyed.
   * @since — v1.27.0
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Creates a new `TinyAfterScrollWatcher` instance.
   * @param {ScrollElement} scrollTarget - The element or window to track scrolling on
   * @param {number} [inactivityTime=100] - Time in milliseconds to wait after scroll ends before executing the queue
   * @throws {TypeError} If scrollTarget is not a valid Element or Window
   * @throws {TypeError} If inactivityTime is not a positive number
   */
  constructor(scrollTarget, inactivityTime = 100) {
    if (!(scrollTarget instanceof Element) && !(scrollTarget instanceof Window))
      throw new TypeError('scrollTarget must be an Element or the Window object.');
    this.#scrollTarget = scrollTarget;
    this._checkTimer = this._checkTimer.bind(this);

    this.#scrollTarget.addEventListener('scroll', this._checkTimer);
    this.#inactivityTime = inactivityTime;
  }

  /**
   * Checks the current timer state.
   * @private
   */
  _checkTimer = () => {
    if (this.#lastScrollTime) clearTimeout(this.#lastScrollTime);
    this.#lastScrollTime = setTimeout(() => {
      this.#lastScrollTime = null;
      this.#checkQueue();
    }, this.#inactivityTime);
  };

  /**
   * Gets the current inactivity time in milliseconds.
   * @returns {number} - Current value of the inactivity time.
   * @since — v1.16.1
   */
  get inactivityTime() {
    checkDestroy(this.#destroyed);
    return this.#inactivityTime;
  }

  /**
   * Sets a new inactivity time.
   * Must be a positive number (in milliseconds).
   * @param {number} value - New value for the inactivity time.
   * @throws {Error} If value is not a positive number
   * @since — v1.16.1
   */
  set inactivityTime(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number' || value <= 0 || !Number.isFinite(value))
      throw new Error('inactivityTime must be a positive number in milliseconds.');
    this.#inactivityTime = value;
  }

  /**
   * Continuously checks whether the user has stopped scrolling,
   * and if so, runs all queued functions.
   * @since — v1.16.2
   */
  #checkQueue() {
    if (this.#destroyed) return;
    // Runs all onStop first listeners
    for (const fn of this.#onStopListeners) {
      if (typeof fn === 'function') fn();
    }

    // Then execute the queue afterScrollQueue
    while (this.#afterScrollQueue.length) {
      const fn = this.#afterScrollQueue.pop();
      if (typeof fn === 'function') fn();
    }
  }

  /**
   * Adds a function to be executed after scroll has stopped.
   * The scroll is considered "stopped" after the configured inactivity time.
   *
   * @param {() => void} fn - A function to execute once scrolling has stopped.
   * @throws {TypeError} If the argument is not a function.
   * @since — v1.16.1
   */
  doAfterScroll(fn) {
    checkDestroy(this.#destroyed);
    if (typeof fn !== 'function') throw new TypeError('Argument must be a function.');
    this.lastScrollTime = Date.now();
    this.#afterScrollQueue.push(fn);
  }

  /**
   * Registers a function to run once after scrolling has stopped,
   * before any afterScrollQueue functions.
   *
   * @param {FnData} fn - A function to execute after scroll stop.
   * @throws {TypeError} If the argument is not a function.
   * @since — v1.16.2
   */
  onStop(fn) {
    checkDestroy(this.#destroyed);
    if (typeof fn !== 'function') throw new TypeError('Argument must be a function.');
    this.#onStopListeners.add(fn);
  }

  /**
   * Removes a previously registered onStop function.
   *
   * @param {FnData} fn - The function to remove.
   * @throws {TypeError} If the argument is not a function.
   * @since — v1.16.2
   */
  offStop(fn) {
    checkDestroy(this.#destroyed);
    if (typeof fn !== 'function') throw new TypeError('Argument must be a function.');
    this.#onStopListeners.delete(fn);
  }

  /**
   * Registers an external scroll listener on the tracked element.
   *
   * @param {OnScrollFunc} fn - The scroll listener to add
   * @throws {TypeError} If the argument is not a function.
   * @since — v1.16.1
   */
  onScroll(fn) {
    checkDestroy(this.#destroyed);
    if (typeof fn !== 'function') throw new TypeError('Argument must be a function.');
    this.#scrollTarget.addEventListener('scroll', fn);
    this.#externalScrollListeners.add(fn);
  }

  /**
   * Removes a previously registered scroll listener from the tracked element.
   *
   * @param {OnScrollFunc} fn - The scroll listener to remove
   * @throws {TypeError} If the argument is not a function.
   * @since — v1.16.1
   */
  offScroll(fn) {
    checkDestroy(this.#destroyed);
    if (typeof fn !== 'function') throw new TypeError('Argument must be a function.');
    if (this.#externalScrollListeners.has(fn)) {
      this.#scrollTarget.removeEventListener('scroll', fn);
      this.#externalScrollListeners.delete(fn);
    }
  }

  /**
   * Destroys the watcher by removing internal listeners and clearing data.
   * @since — v1.16.1
   */
  destroy() {
    if (this.#destroyed) return;

    this.#scrollTarget.removeEventListener('scroll', this._checkTimer);
    for (const fn of this.#externalScrollListeners)
      this.#scrollTarget.removeEventListener('scroll', fn);

    this.#externalScrollListeners.clear();
    this.#onStopListeners.clear();
    this.#destroyed = true;
  }
}

export default TinyAfterScrollWatcher;
