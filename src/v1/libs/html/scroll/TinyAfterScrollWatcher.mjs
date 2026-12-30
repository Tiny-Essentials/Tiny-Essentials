import { isValidObj } from '../../../basics/objChecker.mjs';
/** @import TinyScrollbar from './TinyScrollbar.mjs' */
import { createCheckDestroyed } from '../../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyAfterScrollWatcher');

/**
 * @typedef {object} TinyAfterScrollWatcherOptions
 * @property {number} [inactivityTime=100] Delay in milliseconds.
 * @property {TinyScrollbar} [scrollbar] Shared instance whose thumb drags extend scroll activity.
 *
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
  #dragging = false;
  #pending = false;
  /** @type {(()=>void)|undefined} */
  #unwatch;
  /** @type {(()=>void)|undefined} */
  #unscroll;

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
   * @param {number|TinyAfterScrollWatcherOptions} [inactivityTime=100] Delay or watcher settings.
   * @throws {TypeError} If scrollTarget is not a valid Element or Window
   * @throws {TypeError} If inactivityTime is not a positive number
   */
  constructor(scrollTarget, inactivityTime = 100) {
    if (!(scrollTarget instanceof Element) && !(scrollTarget instanceof Window))
      throw new TypeError('scrollTarget must be an Element or the Window object.');
    this.#scrollTarget = scrollTarget;
    this._checkTimer = this._checkTimer.bind(this);

    const options = isValidObj(inactivityTime)
      ? /** @type {TinyAfterScrollWatcherOptions} */ (inactivityTime)
      : undefined;
    if (options) this.inactivityTime = options.inactivityTime ?? 100;
    else this.#inactivityTime = /** @type {number} */ (inactivityTime);
    this.#unwatch = options?.scrollbar?.watchDrag(scrollTarget, (active) => {
      this.#dragging = active;
      if (active) {
        if (this.#lastScrollTime !== null) clearTimeout(this.#lastScrollTime);
        this.#lastScrollTime = null;
      } else if (this.#pending) this._checkTimer();
    });
    if (options?.scrollbar) {
      this.#unscroll = options.scrollbar.watchScroll(scrollTarget, (event) => {
        if (this.#destroyed) return;
        this._checkTimer();
        for (const fn of [...this.#externalScrollListeners]) {
          if (this.#externalScrollListeners.has(fn)) fn.call(scrollTarget, event);
        }
      });
    } else this.#scrollTarget.addEventListener('scroll', this._checkTimer);
  }

  /**
   * Checks the current timer state.
   * @private
   */
  _checkTimer = () => {
    this.#pending = true;
    if (this.#dragging) return;
    if (this.#lastScrollTime) clearTimeout(this.#lastScrollTime);
    this.#lastScrollTime = setTimeout(() => {
      this.#lastScrollTime = null;
      this.#pending = false;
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
    if (!this.#unscroll) this.#scrollTarget.addEventListener('scroll', fn);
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
      if (!this.#unscroll) this.#scrollTarget.removeEventListener('scroll', fn);
      this.#externalScrollListeners.delete(fn);
    }
  }

  /**
   * Destroys the watcher by removing internal listeners and clearing data.
   * @since — v1.16.1
   */
  destroy() {
    if (this.#destroyed) return;

    this.#unwatch?.();
    this.#unwatch = undefined;
    if (this.#lastScrollTime !== null) clearTimeout(this.#lastScrollTime);
    this.#lastScrollTime = null;
    this.#afterScrollQueue.length = 0;
    if (this.#unscroll) {
      this.#unscroll();
      this.#unscroll = undefined;
    } else {
      this.#scrollTarget.removeEventListener('scroll', this._checkTimer);
      for (const fn of this.#externalScrollListeners)
        this.#scrollTarget.removeEventListener('scroll', fn);
    }
    this.#externalScrollListeners.clear();
    this.#onStopListeners.clear();
    this.#destroyed = true;
  }
}

export default TinyAfterScrollWatcher;
