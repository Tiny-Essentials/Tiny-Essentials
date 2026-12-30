import { isJsonObject } from '../../../basics/objChecker.mjs';
/** @import TinyScrollbar from './TinyScrollbar.mjs' */
import { createCheckDestroyed } from '../../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyAfterScrollWatcher');

/** Report callback failures without interrupting other listeners on a shared emitter.
 * @param {()=>void} callback One user callback.
 */
function invoke(callback) {
  try {
    callback();
  } catch (error) {
    if (globalThis.reportError) globalThis.reportError(error);
    else
      queueMicrotask(() => {
        throw error;
      });
  }
}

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

    const options = isJsonObject(inactivityTime)
      ? /** @type {TinyAfterScrollWatcherOptions} */ (inactivityTime)
      : undefined;
    const delay = options ? options.inactivityTime : /** @type {number} */ (inactivityTime);
    this.inactivityTime = delay === undefined ? 100 : delay;
    this.#unwatch = options?.scrollbar?.watchDrag(scrollTarget, (active) => {
      this.#dragging = active;
      if (active) {
        if (this.#lastScrollTime !== null) clearTimeout(this.#lastScrollTime);
        this.#lastScrollTime = null;
      } else if (this.#pending) this._checkTimer();
    });
    // Each watcher owns a distinct DOM listener, even when callbacks are shared.
    /** @type {OnScrollFunc} */
    const dispatch = (event) => {
      if (this.#destroyed) return;
      this._checkTimer();
      for (const fn of [...this.#externalScrollListeners]) {
        if (this.#externalScrollListeners.has(fn)) invoke(() => fn.call(scrollTarget, event));
      }
    };
    if (options?.scrollbar) this.#unscroll = options.scrollbar.watchScroll(scrollTarget, dispatch);
    else {
      scrollTarget.addEventListener('scroll', dispatch);
      this.#unscroll = () => scrollTarget.removeEventListener('scroll', dispatch);
    }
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
   * @throws {TypeError} If value is not a positive number
   * @since — v1.16.1
   */
  set inactivityTime(value) {
    checkDestroy(this.#destroyed);
    if (!Number.isFinite(value) || value <= 0)
      throw new TypeError('inactivityTime must be a positive number in milliseconds.');
    this.#inactivityTime = value;
  }

  /**
   * Continuously checks whether the user has stopped scrolling,
   * and if so, runs all queued functions.
   * @since — v1.16.2
   */
  #checkQueue() {
    if (this.#destroyed) return;
    // A callback can synchronously scroll again or enqueue itself. Only drain
    // work that belonged to this stop, in the documented last-in-first-out order.
    const batch = this.#afterScrollQueue;
    this.#afterScrollQueue = [];
    for (const fn of [...this.#onStopListeners]) {
      if (this.#onStopListeners.has(fn)) invoke(fn);
    }
    for (let i = batch.length - 1; i >= 0 && !this.#destroyed; i--) invoke(batch[i]);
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
    this.#externalScrollListeners.delete(fn);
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
    this.#unscroll?.();
    this.#unscroll = undefined;
    this.#externalScrollListeners.clear();
    this.#onStopListeners.clear();
    this.#destroyed = true;
  }
}

export default TinyAfterScrollWatcher;
