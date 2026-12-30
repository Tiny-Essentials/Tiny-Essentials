import { EventEmitter } from 'events';
import TinyHtml from '../TinyHtml.mjs';
import * as TinyCollision from '../../../basics/collision.mjs';
import { createCheckDestroyed } from '../../utils/tools.mjs';

/** @import TinyScrollbar from './TinyScrollbar.mjs' */
const checkDestroy = createCheckDestroyed('TinySmartScroller');

/**
 * Represents the dimensions of a DOM element.
 *
 * @typedef {Object} NodeSizes
 * @property {number} height - The height of the element in pixels.
 * @property {number} width - The width of the element in pixels.
 */

/**
 * A callback function that receives node size change data and optionally returns a modified NodeSizes object.
 *
 * @callback NodeSizesEvent
 * @param {Element} elem - The DOM element whose size is being tracked.
 * @param {{ old: NodeSizes, now: NodeSizes }} sizes - The old and new size measurements of the element.
 * @param {{ old: number, now: number }} elemAmount - The number of matching elements before and after the update.
 * @returns {NodeSizes|undefined} A modified NodeSizes object to override the default measurement, or undefined to use the original.
 */

/**
 * A generic scroll-related event listener callback function.
 *
 * @callback ScrollListenersFunc
 * @param {any} payload - The data payload passed when the scroll event is triggered. The type may vary depending on the event.
 * @returns {void}
 */

/**
 * Event map for {@link TinySmartScroller}.
 * @typedef {Object} TinySmartScrollerEvents
 * @property {(data: any) => void} onScrollBoundary - Emitted when the scroll boundary state changes.
 * @property {(data: any) => void} onExtraScrollBoundary - Emitted when the custom scroll boundary state changes.
 * @property {(data: any) => void} onAutoScroll - Emitted when an auto-scroll occurs.
 * @property {(data: any) => void} onScrollPause - Emitted when auto-scroll is paused.
 */

/** @type {new (...args: any[]) => import('../../../jsdoc/EventEmitter.mjs').ICustomEventEmitter<TinySmartScrollerEvents>} */
const TypedEventEmitter = /** @type {any} */ (EventEmitter);

/**
 * TinySmartScroller is a utility class designed to enhance and manage scroll behaviors within containers or the window.
 *
 * It enables advanced scroll monitoring, auto-scrolling to bottom, preserving scroll position during DOM changes,
 * and detecting visibility changes of elements. This is particularly useful for dynamic UIs like chat applications,
 * feed viewers, or live content containers.
 *
 * Features:
 * - Detects when the scroll reaches the top, bottom, or custom boundaries
 * - Supports automatic scrolling to the bottom unless the user scrolls away
 * - Observes DOM mutations and resizes, and adapts scroll position accordingly
 * - Emits scroll-related events such as 'onScrollBoundary', 'onAutoScroll', and 'onScrollPause'
 * - Includes customizable scroll correction filters for layout shift mitigation
 * - Handles media element load events (e.g. `<img>`, `<iframe>`, `<video>`) to prevent sudden scroll jumps
 *
 * This class is **not framework-dependent** and works with vanilla DOM elements and the window object.
 * @template {Element|Window} HTMLTarget
 * @since — v1.17.0
 */
class TinySmartScroller extends TypedEventEmitter {
  static Utils = { ...TinyCollision, TinyHtml };

  /** @type {WeakMap<Element, NodeSizes>} */
  #oldSizes = new WeakMap();
  /** @type {WeakMap<Element, NodeSizes>} */
  #newSizes = new WeakMap();

  /** @type {WeakMap<Element, boolean>} */
  #newVisibles = new WeakMap();
  /** @type {WeakMap<Element, boolean>} */
  #oldVisibles = new WeakMap();
  /** @type {WeakMap<Element,boolean>} */
  #published = new WeakMap();
  /** @type {{node:Element, offset:number}|undefined} */
  #anchor;
  /** @type {'top-to-bottom'|'bottom-to-top'|'center'} */
  #correctionDirection = 'top-to-bottom';
  /** @type {Element | undefined} */
  #centerTarget;
  /** @type {number | undefined} */
  #clickY;
  #releaseCenter = () => {
    const item = this.#centerTarget;
    if (item && this.#querySelector && this.#geometryOnly.delete(item))
      this.#resizeObserver?.unobserve(item);
    this.#centerTarget = undefined;
    this.#clickY = undefined;
  };
  /** @type {EventListener} */
  #centerClick = (event) => {
    if (this.#destroyed || this.#dragging || !this.#preserveScrollOnLayoutShift) return;
    const panel = this.#targetElement;
    const clicked = /** @type {Element|null} */ (event.target);
    if (!clicked?.closest || clicked.closest('[data-tiny-scrollbar-part=layer]')) return;
    const item = this.#querySelector ? clicked.closest(this.#querySelector) : clicked;
    if (!item || item === panel || !panel.contains(item)) return;
    // The selector limits eligible subtrees. Measure the actual click target.
    this.#releaseCenter();
    this.#pendingPosition = undefined;
    this.#centerTarget = clicked;
    // A click covers mouse and completed taps without intercepting touch scrolling.
    // Older browsers deliver a MouseEvent. Keyboard activation has no coordinates.
    const pointer = /** @type {PointerEvent} */ (event);
    if (
      Number.isFinite(pointer.clientY) &&
      (pointer.pointerType || pointer.detail || pointer.clientY || pointer.clientX)
    )
      this.#clickY = pointer.clientY;
    if (this.#querySelector && !this.#observed.has(clicked) && this.#resizeObserver) {
      this.#geometryOnly.add(clicked);
      this.#resizeObserver.observe(clicked);
    }
    this.#sampleTop = panel.scrollTop;
    this._fixScroll();
  };
  #preservePositionOnly = false;
  #sampleTop = 0;
  #roundingError = 0;
  #sampleHeight = 0;
  /** @type {Map<Element, {height:number, visible:number}>} */
  #visibleBoxes = new Map();
  /** @type {Set<Element>} */
  #geometryOnly = new Set();
  /** @type {Set<Element>} */
  #observed = new Set();
  /** @type {Set<Element>} */
  #media = new Set();
  #loaded = () => {
    if (!this.#destroyed) this._fixScroll();
  };

  /** @type {WeakMap<Element, boolean>} */
  #newVisiblesByTime = new WeakMap();
  /** @type {WeakMap<Element, boolean>} */
  #oldVisiblesByTime = new WeakMap();

  /** @type {ResizeObserver|null} */
  #resizeObserver = null;
  /** @type {MutationObserver|null} */
  #mutationObserver = null;

  /** @type {Set<string>} */
  #loadTags = new Set(['IMG', 'IFRAME', 'VIDEO']);

  /** @type {null|EventListenerOrEventListenerObject} */
  #handler = null;
  #dragging = false;
  /** @type {(()=>void)|undefined} */
  #unwatch;
  /** @type {(()=>void)|undefined} */
  #unscroll;
  /** @type {NodeJS.Timeout|undefined} */
  #timeout;

  #isPastAtBottom = false;
  #isPastAtTop = false;
  #isPastAtCustomTop = false;
  #isPastAtCustomBottom = false;

  #isAtBottom = false;
  #isAtTop = false;
  #isAtCustomTop = false;
  #isAtCustomBottom = false;

  #querySelector = '';
  #useWindow = false;
  #destroyed = false;
  #scrollPaused = false;
  #autoScrollBottom = false;
  /** @type {'top'|'bottom'|undefined} */
  #pendingPosition;
  #initializePosition = () => {
    const panel = this.#targetElement;
    const position = this.#pendingPosition;
    // Keep the request until an empty or hidden panel has a usable scroll range.
    if (position && panel.clientHeight > 0 && panel.scrollHeight > panel.clientHeight) {
      const top = position === 'bottom' ? panel.scrollHeight - panel.clientHeight : 0;
      if (panel.scrollTop !== top) {
        if (panel.scrollTo) panel.scrollTo({ top, behavior: 'instant' });
        else panel.scrollTop = top;
      }
      this.#pendingPosition = undefined;
    }
    this.#measureBounds();
    this.#scrollPaused = !this.#autoScrollBottom || position === 'top' || !this.#isAtBottom;
  };
  #observeMutations = false;
  #preserveScrollOnLayoutShift = false;
  #debounceTime = 0;
  #elemAmount = 0;
  #elemOldAmount = 0;
  #lastKnownScrollBottomOffset = 0;
  #extraScrollBoundary = 0;

  /** @type {Set<string>} */
  #attributeFilter;

  /** @type {Element} */
  #targetElement;

  /** @type {HTMLTarget} */
  #target;

  /** @type {Set<NodeSizesEvent>} */
  #sizeFilter = new Set();
  /** @type {WeakSet<NodeSizesEvent>} */
  #simpleHeightFilters = new WeakSet();

  /**
   * Creates a new instance of TinySmartScroller, attaching scroll and resize observers to manage
   * automatic scroll behaviors, layout shift correction, and visibility tracking.
   *
   * @param {HTMLTarget} target - The scroll container to monitor. Can be an element or `window`.
   * @param {Object} [options={}] - Optional settings to configure scroll behavior.
   * @param {TinyScrollbar} [options.scrollbar] Receive the target’s scroll events through this instance and pause corrections during drags.
   * @param {number} [options.extraScrollBoundary=0] - Extra margin in pixels to extend scroll boundary detection.
   * @param {'top'|'bottom'|'preserve'} [options.initialPosition='top'] - Starting vertical position, independent of subsequent bottom following.
   * @param {boolean} [options.autoScrollBottom=true] - Whether to auto-scroll to bottom on layout updates.
   * @param {boolean} [options.observeMutations=true] - Enables MutationObserver to detect DOM changes.
   * @param {boolean} [options.preserveScrollOnLayoutShift=true] - Prevents scroll jumps when layout changes.
   * @param {'top-to-bottom'|'bottom-to-top'|'center'} [options.correctionDirection='top-to-bottom'] - Reading edge or clicked item for layout corrections.
   * @param {boolean} [options.preservePositionOnly=false] - Preserve the reading offset without fitting resized items into view.
   * @param {number} [options.debounceTime=100] - Debounce time in milliseconds for scroll events.
   * @param {string|null} [options.querySelector=null] - Optional CSS selector to filter observed child nodes.
   * @param {string[]|Set<string>|null} [options.attributeFilter=['class', 'style', 'src', 'data-*', 'height', 'width']]
   *     - Which attributes to observe for changes.
   */
  constructor(
    target,
    {
      scrollbar,
      extraScrollBoundary = 0,
      initialPosition = 'top',
      autoScrollBottom = true,
      observeMutations = true,
      preserveScrollOnLayoutShift = true,
      correctionDirection = 'top-to-bottom',
      preservePositionOnly = false,
      debounceTime = 100,
      querySelector = null,
      attributeFilter = ['class', 'style', 'src', 'data-*', 'height', 'width'],
    } = {},
  ) {
    super();
    // === target ===
    if (!(
      target instanceof Element ||
      // @ts-ignore
      target === window
    ))
      throw new TypeError(
        `TinySmartScroller: 'target' must be a DOM Element or 'window', but got ${typeof target}`,
      );
    // === extraScrollBoundary ===
    if (typeof extraScrollBoundary !== 'number' || Number.isNaN(extraScrollBoundary))
      throw new TypeError(
        `TinySmartScroller: 'extraScrollBoundary' must be a valid number, received ${extraScrollBoundary}`,
      );
    if (initialPosition !== 'top' && initialPosition !== 'bottom' && initialPosition !== 'preserve')
      throw new TypeError("initialPosition must be 'top', 'bottom' or 'preserve'");
    // === autoScrollBottom ===
    if (typeof autoScrollBottom !== 'boolean')
      throw new TypeError(
        `TinySmartScroller: 'autoScrollBottom' must be a boolean, received ${typeof autoScrollBottom}`,
      );
    // === observeMutations ===
    if (typeof observeMutations !== 'boolean')
      throw new TypeError(
        `TinySmartScroller: 'observeMutations' must be a boolean, received ${typeof observeMutations}`,
      );
    // === preserveScrollOnLayoutShift ===
    if (typeof preserveScrollOnLayoutShift !== 'boolean')
      throw new TypeError(
        `TinySmartScroller: 'preserveScrollOnLayoutShift' must be a boolean, received ${typeof preserveScrollOnLayoutShift}`,
      );
    // === debounceTime ===
    if (typeof debounceTime !== 'number' || debounceTime < 0 || Number.isNaN(debounceTime))
      throw new TypeError(
        `TinySmartScroller: 'debounceTime' must be a non-negative number, received ${debounceTime}`,
      );
    // === querySelector ===
    if (querySelector !== null && typeof querySelector !== 'string')
      throw new TypeError(
        `TinySmartScroller: 'querySelector' must be a string or null, received ${typeof querySelector}`,
      );
    // === attributeFilter ===
    const isValidAttrList =
      attributeFilter === null || Array.isArray(attributeFilter) || attributeFilter instanceof Set;
    if (!isValidAttrList)
      throw new TypeError(
        `TinySmartScroller: 'attributeFilter' must be an array, Set, or null. Got ${typeof attributeFilter}`,
      );

    // Start values
    this.#target = target;
    this.#targetElement =
      target instanceof Window ? (document.scrollingElement ?? document.documentElement) : target;
    this.#useWindow = target instanceof Window;
    this.#autoScrollBottom = autoScrollBottom;
    this.#observeMutations = observeMutations;
    this.#preserveScrollOnLayoutShift = preserveScrollOnLayoutShift;
    this.correctionDirection = correctionDirection;
    this.preservePositionOnly = preservePositionOnly;
    this.#debounceTime = debounceTime;
    this.#extraScrollBoundary = extraScrollBoundary;
    this.#querySelector = querySelector || '';
    this.#attributeFilter = new Set(attributeFilter ?? ['*']);
    for (const name of this.#attributeFilter)
      if (String(name) !== name) throw new TypeError('Attribute names must be strings');

    this.#unwatch = scrollbar?.watchDrag(target, (active) => {
      this.#dragging = active;
      if (active) {
        this.#pendingPosition = undefined;
        this.#releaseCenter();
      }
      if (!active) {
        const el = this.#targetElement;
        this.#scrollPaused =
          !this.#autoScrollBottom || el.scrollTop + el.clientHeight < el.scrollHeight - 1;
        this.#roundingError = 0;
        this._scrollDataUpdater();
      }
    });
    // Bind scroll
    this.#handler = () => {
      if (this.#destroyed) return;
      if (this.#targetElement.scrollTop !== this.#sampleTop) {
        this.#pendingPosition = undefined;
        this.#releaseCenter();
      }
      // Layout changes can arrive before the debounced boundary notification.
      const el = this.#targetElement;
      this.#scrollPaused =
        !this.#autoScrollBottom || el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      this._scrollDataUpdater();
      clearTimeout(this.#timeout);
      this.#timeout = setTimeout(() => this._onScroll(), this.#debounceTime);
    };
    try {
      if (this.#correctionDirection === 'center')
        this.#targetElement.addEventListener('click', this.#centerClick, true);
      if (scrollbar) this.#unscroll = scrollbar.watchScroll(target, this.#handler);
      else target.addEventListener('scroll', this.#handler, { passive: true });

      // Mutations
      if (this.#observeMutations) {
        this._observeMutations();
        this.#syncTargets();
      }

      if (initialPosition !== 'preserve') this.#pendingPosition = initialPosition;
      this.#initializePosition();
      this._scrollDataUpdater();
      this.#published = this.#newVisibles;
    } catch (error) {
      this.destroy();
      throw error;
    }
  }

  /**
   * Returns a size difference callback that only reacts when height changes, filtered by tag name.
   *
   * @param {string[]} filter - List of tag names to allow. If empty, all tags are accepted.
   * @returns {NodeSizesEvent} A function that compares previous and current height, returning height delta.
   * @since — v1.17.0
   */
  getSimpleOnHeight(filter = []) {
    checkDestroy(this.#destroyed);
    if (!Array.isArray(filter))
      throw new TypeError('getSimpleOnHeight(filter): filter must be an array of tag names');
    /** @type {NodeSizesEvent} */
    const handler = (elem, sizes, amounts) => {
      if ((filter.length > 0 && !filter.includes(elem.tagName)) || amounts.now !== amounts.old)
        return;
      const oldSize = sizes.old;
      const newSize = sizes.now;
      const height = newSize.height - oldSize.height;
      return { height, width: 0 };
    };
    this.#simpleHeightFilters.add(handler);
    return handler;
  }

  /**
   * Adds a height difference callback to the size filter system.
   *
   * @param {string[]} filter - List of tag names to allow.
   * @returns {NodeSizesEvent} The added size difference callback.
   * @since — v1.17.0
   */
  addSimpleOnHeight(filter) {
    checkDestroy(this.#destroyed);
    if (!Array.isArray(filter))
      throw new TypeError('addSimpleOnHeight(filter): filter must be an array of tag names');
    const result = this.getSimpleOnHeight(filter);
    this.onSize(result);
    return result;
  }

  /**
   * Returns a list of all currently tracked load tags.
   *
   * @returns {string[]} Array of tag names.
   * @since — v1.17.0
   */
  getLoadTags() {
    checkDestroy(this.#destroyed);
    return Array.from(this.#loadTags);
  }

  /**
   * Adds a new tag to the set of load tags.
   *
   * @param {string} tag - The tag name to add (e.g., 'IMG').
   * @since — v1.17.0
   */
  addLoadTag(tag) {
    checkDestroy(this.#destroyed);
    if (typeof tag !== 'string') throw new TypeError('addLoadTag(tag): tag must be a string');
    this.#loadTags.add(tag.toUpperCase());
    if (this.#mutationObserver) this.#syncTargets();
  }

  /**
   * Removes a tag from the set of load tags.
   *
   * @param {string} tag - The tag name to remove.
   * @since — v1.17.0
   */
  removeLoadTag(tag) {
    checkDestroy(this.#destroyed);
    if (typeof tag !== 'string') throw new TypeError('removeLoadTag(tag): tag must be a string');
    this.#loadTags.delete(tag.toUpperCase());
    if (this.#mutationObserver) this.#syncTargets();
  }

  /**
   * Checks whether a tag is tracked as a load tag.
   *
   * @param {string} tag - The tag name to check.
   * @returns {boolean} True if the tag is being tracked.
   * @since — v1.17.0
   */
  hasLoadTag(tag) {
    checkDestroy(this.#destroyed);
    if (typeof tag !== 'string') throw new TypeError('hasLoadTag(tag): tag must be a string');
    return this.#loadTags.has(tag.toUpperCase());
  }

  /**
   * Clears the set of load tags. If `addDefault` is true, it will reset to the default tags: 'IMG', 'IFRAME', and 'VIDEO'.
   *
   * @param {boolean} [addDefault=false] - Whether to restore the default tags after clearing.
   * @throws {TypeError} If `addDefault` is not a boolean.
   * @since — v1.17.0
   */
  resetLoadTags(addDefault = false) {
    checkDestroy(this.#destroyed);
    if (typeof addDefault !== 'boolean')
      throw new TypeError('resetLoadTags(addDefault): addDefault must be a boolean');
    this.#loadTags.clear();
    if (addDefault) {
      this.#loadTags.add('IMG');
      this.#loadTags.add('IFRAME');
      this.#loadTags.add('VIDEO');
    }
    if (this.#mutationObserver) this.#syncTargets();
  }

  /**
   * Returns a list of all currently tracked attribute filters.
   *
   * @returns {string[]} Array of attribute names.
   * @since — v1.17.0
   */
  getAttributeFilters() {
    checkDestroy(this.#destroyed);
    return Array.from(this.#attributeFilter);
  }

  /**
   * Adds an attribute to the filter list.
   *
   * @param {string} attr - The attribute name to add.
   * @since — v1.17.0
   */
  addAttributeFilter(attr) {
    checkDestroy(this.#destroyed);
    if (typeof attr !== 'string')
      throw new TypeError('addAttributeFilter(attr): attr must be a string');
    this.#attributeFilter.add(attr);
  }

  /**
   * Removes an attribute from the filter list.
   *
   * @param {string} attr - The attribute name to remove.
   * @since — v1.17.0
   */
  removeAttributeFilter(attr) {
    checkDestroy(this.#destroyed);
    if (typeof attr !== 'string')
      throw new TypeError('removeAttributeFilter(attr): attr must be a string');
    this.#attributeFilter.delete(attr);
  }

  /**
   * Checks whether a specific attribute is being filtered.
   *
   * @param {string} attr - The attribute name to check.
   * @returns {boolean} True if the attribute is being filtered.
   * @since — v1.17.0
   */
  hasAttributeFilter(attr) {
    checkDestroy(this.#destroyed);
    if (typeof attr !== 'string')
      throw new TypeError('hasAttributeFilter(attr): attr must be a string');
    return this.#attributeFilter.has(attr);
  }

  /**
   * Clears the set of observed attribute filters. If `addDefault` is true, it will reset to the default attributes:
   * 'class', 'style', 'src', 'data-*', 'height', and 'width'.
   *
   * @param {boolean} [addDefault=false] - Whether to restore the default attribute filters after clearing.
   * @throws {TypeError} If `addDefault` is not a boolean.
   * @since — v1.17.0
   */
  resetAttributeFilters(addDefault = false) {
    checkDestroy(this.#destroyed);
    if (typeof addDefault !== 'boolean')
      throw new TypeError('resetAttributeFilters(addDefault): addDefault must be a boolean');
    this.#attributeFilter.clear();
    if (!addDefault) return;
    ['class', 'style', 'src', 'data-*', 'height', 'width'].forEach((attr) =>
      this.#attributeFilter.add(attr),
    );
  }

  /**
   * Registers a custom node size change handler to the internal size filter set.
   *
   * @param {NodeSizesEvent} handler - Function that compares old and new sizes.
   * @since — v1.17.0
   */
  onSize(handler) {
    checkDestroy(this.#destroyed);
    if (typeof handler !== 'function')
      throw new TypeError('onSize(handler): handler must be a function');
    this.#sizeFilter.add(handler);
  }

  /**
   * Unregisters a previously registered size handler from the internal filter set.
   *
   * @param {NodeSizesEvent} handler - The handler function to remove.
   * @since — v1.17.0
   */
  offSize(handler) {
    checkDestroy(this.#destroyed);
    if (typeof handler !== 'function')
      throw new TypeError('offSize(handler): handler must be a function');
    this.#sizeFilter.delete(handler);
  }

  /**
   * Checks which elements inside the target are currently visible and updates internal maps.
   *
   * @returns {Map<Element, { oldIsVisible: boolean; isVisible: boolean }>} Visibility comparison results.
   * @private
   * @since — v1.17.0
   */
  _scrollDataUpdater() {
    const results = new Map();
    if (this.#destroyed) return results;
    const panel = this.#targetElement;
    const bounds = panel.getBoundingClientRect();
    const top = this.#useWindow ? 0 : bounds.top + (panel.clientTop || 0);
    const left = this.#useWindow ? 0 : bounds.left + (panel.clientLeft || 0);
    const bottom = top + panel.clientHeight;
    const right = left + panel.clientWidth;
    const reverse = this.#correctionDirection === 'bottom-to-top';
    if (panel.scrollTop !== this.#sampleTop) this.#roundingError = 0;
    this.#sampleTop = panel.scrollTop;
    this.#sampleHeight = panel.clientHeight;
    this.#visibleBoxes.clear();
    this.#anchor = undefined;
    this.#newVisibles = new WeakMap();
    panel.querySelectorAll(this.#querySelector || '*').forEach((target) => {
      if (this.#unwatch && target.closest('[data-tiny-scrollbar-part=layer]')) return;
      const oldIsVisible = this.#published.get(target) ?? false;
      const rect = target.getBoundingClientRect();
      const isVisible =
        rect.bottom > top &&
        rect.top < bottom &&
        rect.right > left &&
        rect.left < right &&
        rect.width > 0 &&
        rect.height > 0;
      this.#oldVisibles.set(target, oldIsVisible);
      this.#newVisibles.set(target, isVisible);
      results.set(target, { oldIsVisible, isVisible });
      // Only the fitting pass needs individual box measurements.
      if (isVisible && !this.#preservePositionOnly)
        this.#visibleBoxes.set(target, {
          height: rect.height,
          visible: Math.min(bottom, rect.bottom) - Math.max(top, rect.top),
        });
      // Keep the row crossing the preferred edge even if the next row starts closer.
      const offset = reverse ? bottom - rect.bottom : rect.top - top;
      const anchor = this.#anchor;
      if (
        isVisible &&
        (!anchor ||
          (offset <= 0 && (anchor.offset > 0 || offset > anchor.offset)) ||
          (offset > 0 && offset < anchor.offset) ||
          (offset === anchor.offset && anchor.node.contains(target)))
      )
        this.#anchor = { node: target, offset };
    });
    return results;
  }

  /**
   * Handles scroll events, calculates position-related statuses, and emits appropriate events.
   * @private
   * @since — v1.17.0
   */
  _onScroll() {
    if (this.#destroyed) return;
    const scrollCache = this._scrollDataUpdater();
    this.#published = this.#newVisibles;
    const { scrollResult, atResult, atCustomResult } = this.#measureBounds();
    this.#scrollPaused = !(this.#autoScrollBottom && this.#isAtBottom);
    // Send results
    this.emit('onScrollBoundary', { status: atResult, ...scrollResult, scrollCache });
    if (this.#destroyed) return;
    this.emit('onExtraScrollBoundary', { status: atCustomResult, ...scrollResult, scrollCache });

    if (this.#destroyed) return;
    if (!this.isScrollPaused()) {
      this.emit('onAutoScroll', { ...scrollResult, scrollCache });
    } else {
      this.emit('onScrollPause', { ...scrollResult, scrollCache });
    }
  }

  /**
   * Snapshot position and boundary flags without dispatching events.
   * @since — v1.31.0
   */
  #measureBounds() {
    const el = this.#targetElement;
    const scrollTop = el.scrollTop;
    const scrollHeight = el.scrollHeight;
    const clientHeight = el.clientHeight;

    // Physical and custom boundary snapshots.
    const scrollResult = { scrollTop, scrollHeight, clientHeight };
    let atResult = null;
    let atCustomResult = null;

    const atTop = scrollTop === 0;
    const atBottom = scrollTop + clientHeight >= scrollHeight - 1;

    const atCustomTop = scrollTop <= 0 + this.#extraScrollBoundary;
    const atCustomBottom = scrollTop + clientHeight >= scrollHeight - 1 - this.#extraScrollBoundary;

    // Scroll results
    if (atTop && atBottom) atResult = 'all';
    else if (atTop) atResult = 'top';
    else if (atBottom) atResult = 'bottom';

    if (atCustomTop && atCustomBottom) atCustomResult = 'all';
    else if (atCustomTop) atCustomResult = 'top';
    else if (atCustomBottom) atCustomResult = 'bottom';

    this.#isPastAtTop = this.#isAtTop ?? false;
    this.#isPastAtBottom = this.#isAtBottom ?? false;

    this.#isPastAtCustomTop = this.#isAtCustomTop ?? false;
    this.#isPastAtCustomBottom = this.#isAtCustomBottom ?? false;

    this.#isAtTop = atTop;
    this.#isAtBottom = atBottom;

    this.#isAtCustomTop = atCustomTop;
    this.#isAtCustomBottom = atCustomBottom;

    this.#lastKnownScrollBottomOffset = Math.max(0, scrollHeight - scrollTop - clientHeight);

    return { scrollResult, atResult, atCustomResult };
  }

  /**
   * Attempts to correct the scroll position when layout shifts happen, preserving the user position if needed.
   *
   * @param {Element[]} [targets=[]] - List of elements involved in the size change.
   * @private
   * @since — v1.17.0
   */
  _fixScroll(targets = []) {
    if (this.#destroyed) return;
    if (this.#dragging) return;
    if (!Array.isArray(targets))
      throw new TypeError('_fixScroll: targets must be an array of Elements');

    const panel = this.#targetElement;
    const anchor = this.#anchor;
    const scrollTop = panel.scrollTop;
    const top = this.#useWindow ? 0 : panel.getBoundingClientRect().top + (panel.clientTop || 0);
    const anchored = anchor && panel.contains(anchor.node);
    const reverse = this.#correctionDirection === 'bottom-to-top';
    let drift = 0;
    if (anchored) {
      const rect = anchor.node.getBoundingClientRect();
      drift = reverse
        ? rect.bottom - top - panel.clientHeight + anchor.offset
        : rect.top - top - anchor.offset;
    }
    // Native anchoring may already have compensated. A changed offset with
    // residual drift can also be an input whose scroll event has not fired yet.
    const moved = scrollTop !== this.#sampleTop;
    // Native anchoring rounds a fractional layout change to a scroll pixel.
    // A pure input moves the anchor by exactly the opposite scroll distance.
    const nativeAdjustment =
      moved && anchored && Math.abs(drift) < 1 && drift + (scrollTop - this.#sampleTop) !== 0;
    if (moved && !nativeAdjustment) {
      this.#pendingPosition = undefined;
      this.#releaseCenter();
      this.#scrollPaused =
        !this.#autoScrollBottom || scrollTop + panel.clientHeight < panel.scrollHeight - 1;
    }
    let height = 0,
      width = 0;
    for (const target of targets) {
      const old = this.#oldSizes.get(target);
      const now = this.#newSizes.get(target) ?? { height: 0, width: 0 };
      let delta;
      let simpleHeight = false;
      for (const filter of this.#sizeFilter) {
        const value = filter(
          target,
          { old: old ?? { height: 0, width: 0 }, now },
          { old: this.#elemOldAmount, now: this.#elemAmount },
        );
        if (this.#destroyed) return;
        if (value === undefined) continue;
        if (!Number.isFinite(value?.height) || !Number.isFinite(value?.width))
          throw new TypeError('onSize must return finite height and width deltas or undefined');
        delta = value;
        simpleHeight = this.#simpleHeightFilters.has(filter);
      }
      // The first ResizeObserver delivery is a baseline, not a change.
      if (old && delta && (this.#newVisibles.get(target) || this.#newVisiblesByTime.get(target))) {
        // A load event may already have settled the anchor before ResizeObserver.
        // Zero drift is meaningful even when a newly visible image grew from zero.
        if (!anchored || !simpleHeight) height += delta.height;
        width += delta.width;
      }
      this.#oldVisiblesByTime.set(target, this.#newVisiblesByTime.get(target) ?? false);
      this.#newVisiblesByTime.set(target, this.#newVisibles.get(target) ?? false);
    }
    let remainder = 0;
    // An explicit selection takes priority over fitting siblings or following the feed.
    const item = this.#centerTarget;
    if (item) {
      const scope = this.#querySelector ? item.closest(this.#querySelector) : item;
      if (!scope || scope === panel || !panel.contains(scope)) this.#releaseCenter();
    }
    const center = this.#centerTarget?.getBoundingClientRect();
    if (this.#pendingPosition) {
      this.#initializePosition();
    } else if (center && center.height > 0 && center.width > 0) {
      const referenceY = this.#clickY ?? top + panel.clientHeight / 2;
      const delta = center.top + center.height / 2 - referenceY;
      const next = Math.max(
        0,
        Math.min(panel.scrollHeight - panel.clientHeight, scrollTop + delta),
      );
      if (next !== scrollTop) {
        if (panel.scrollTo) panel.scrollTo({ top: next, behavior: 'instant' });
        else panel.scrollTop = next;
      }
      this.#scrollPaused =
        !this.#autoScrollBottom || panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1;
    } else if (!this.#scrollPaused && this.#autoScrollBottom) {
      // CSS smooth scrolling would leave the next measurement mid-animation.
      if (panel.scrollTo) panel.scrollTo({ top: panel.scrollHeight, behavior: 'instant' });
      else this.scrollToBottom();
    } else if (this.#preserveScrollOnLayoutShift && (!moved || nativeAdjustment)) {
      // A measured anchor shift and a filter may describe the same resize.
      // Layout can advance in fractions of a pixel even when the browser rounds
      // scrollTop. Carry the unapplied fraction across duplicate notifications.
      const preferred =
        reverse || scrollTop > 0 ? (drift || (moved ? 0 : height)) + this.#roundingError : 0;
      let correction = preferred;
      // Load, mutation and resize notifications can arrive in any order. Compare
      // against the last viewport sample, including items that have just moved out.
      const viewport = panel.clientHeight;
      let best = 0;
      /** @type {Element | undefined} */
      let selected;
      for (const [node, before] of this.#visibleBoxes) {
        if (!panel.contains(node)) continue;
        const rect = node.getBoundingClientRect();
        if (rect.height <= 0 || rect.width <= 0) continue;
        if (
          rect.height === before.height &&
          !(viewport !== this.#sampleHeight && node === anchor?.node)
        )
          continue;
        if (
          (before.visible < best || (!reverse && before.visible === best)) &&
          !selected?.contains(node)
        )
          continue;
        selected = node;
        best = before.visible;
        // Either fit the item inside the viewport or fit the viewport inside
        // an oversized item. Choose the nearest offset in that interval.
        const start = rect.top - top;
        const end = rect.bottom - top - viewport;
        correction = Math.max(Math.min(start, end), Math.min(Math.max(start, end), preferred));
      }
      const targetTop = scrollTop + correction;
      const horizontal = moved ? 0 : width;
      if (correction || horizontal) {
        if (panel.scrollTo)
          panel.scrollTo({
            top: targetTop,
            left: panel.scrollLeft + horizontal,
            behavior: 'instant',
          });
        else {
          if (correction) panel.scrollTop = targetTop;
          if (horizontal) panel.scrollLeft += horizontal;
        }
        const residual = targetTop - panel.scrollTop;
        if (
          Math.abs(residual) < 1 &&
          targetTop >= 0 &&
          targetTop <= panel.scrollHeight - panel.clientHeight
        )
          remainder = residual;
      }
    }
    this._scrollDataUpdater();
    this.#roundingError = remainder;
  }
  /**
   * Sets up a MutationObserver to watch for DOM changes and react accordingly to maintain scroll consistency.
   * @private
   * @since — v1.17.0
   */
  _observeMutations() {
    this.#mutationObserver = new MutationObserver((mutations) => {
      if (this.#destroyed) return;
      // Read the live filter set. MutationObserver's attributeFilter option
      // takes a static list and does not support prefix patterns.
      const relevant = mutations.some((record) => {
        if (
          this.#unwatch &&
          /** @type {Element} */ (record.target).closest?.('[data-tiny-scrollbar-part=layer]')
        )
          return false;
        if (record.type === 'attributes') {
          const attr = record.attributeName ?? '';
          if (this.#attributeFilter.has(attr)) return true;
          for (const pattern of this.#attributeFilter) {
            if (pattern.endsWith('*') && attr.startsWith(pattern.slice(0, -1))) return true;
          }
          return false;
        }
        return (
          !this.#unwatch ||
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              !(/** @type {Element} */ (node).matches?.('[data-tiny-scrollbar-part=layer]')),
          )
        );
      });
      if (!relevant) return;
      this.#syncTargets();
      this._fixScroll();
    });
    this.#mutationObserver.observe(this.#targetElement, {
      childList: true,
      subtree: true,
      attributes: true,
    });
  }

  /**
   * Reconcile resize and load subscriptions after structural or selector changes.
   * @since — v1.31.0
   */
  #syncTargets() {
    const panel = this.#targetElement;
    const matches = Array.from(panel.querySelectorAll(this.#querySelector || '*')).filter(
      (el) => !this.#unwatch || !el.closest('[data-tiny-scrollbar-part=layer]'),
    );
    const next = new Set(
      this.#querySelector ? matches : matches.filter((el) => el.parentElement === panel),
    );
    this.#elemOldAmount = this.#elemAmount;
    this.#elemAmount = next.size;
    for (const el of this.#observed) {
      if (next.has(el)) continue;
      this.#resizeObserver?.unobserve(el);
      this.#observed.delete(el);
      this.#oldSizes.delete(el);
      this.#newSizes.delete(el);
    }
    // Nested changes can move siblings without resizing their parent. Keep
    // these observations separate from public item counts and size callbacks.
    const geometry = new Set([panel, ...matches.filter((el) => !next.has(el))]);
    if (this.#centerTarget && !next.has(this.#centerTarget)) geometry.add(this.#centerTarget);
    for (const el of this.#geometryOnly) {
      if (!geometry.has(el)) this.#resizeObserver?.unobserve(el);
    }
    this._observeResizes([...next]);
    for (const el of geometry) {
      if (!this.#geometryOnly.has(el)) this.#resizeObserver?.observe(el);
    }
    this.#geometryOnly = geometry;
    const media = new Set(matches.filter((el) => this.#loadTags.has(el.tagName)));
    for (const el of this.#media) {
      if (media.has(el)) continue;
      el.removeEventListener('load', this.#loaded);
      if (el.tagName === 'VIDEO') el.removeEventListener('loadedmetadata', this.#loaded);
      this.#media.delete(el);
    }
    for (const el of media) this._listenLoadEvents(el);
  }

  /**
   * Adds a ResizeObserver to monitor elements' size changes and trigger layout adjustments.
   *
   * @param {NodeListOf<Element>|Element[]|HTMLCollection} elements - Elements to observe.
   * @private
   * @since — v1.17.0
   */
  _observeResizes(elements) {
    // Add resize observer
    if (!this.#resizeObserver) {
      this.#resizeObserver = new ResizeObserver((entries) => {
        if (this.#destroyed) return;
        /** @type {Element[]} */
        const targets = [];
        let geometryChanged = false;
        for (const entry of entries) {
          // Target
          const target = entry.target;
          if (!this.#observed.has(target)) {
            if (this.#geometryOnly.has(target)) geometryChanged = true;
            continue;
          }

          // Update old size
          const oldSize = this.#newSizes.get(target);
          if (oldSize) this.#oldSizes.set(target, oldSize);

          // Set new size
          const { width, height } = entry.contentRect;
          this.#newSizes.set(target, { width, height });
          targets.push(target);
        }

        if (targets.length || geometryChanged) this._fixScroll(targets);
      });
    }

    // Execute observer
    Array.from(elements).forEach((el) => {
      if (!this.#resizeObserver)
        throw new Error('_observeResizes: ResizeObserver instance is not initialized');
      if (this.#unwatch && el.closest('[data-tiny-scrollbar-part=layer]')) return;
      if (this.#observed.has(el)) return;
      this.#observed.add(el);
      this.#resizeObserver.observe(el);
    });
  }

  /**
   * Listens for media/content load events (e.g., images, iframes, videos) to trigger scroll updates.
   *
   * @param {NodeListOf<Element>|Element} elements - Target element(s) to listen on.
   * @private
   * @since — v1.17.0
   */
  _listenLoadEvents(elements) {
    if (this.#destroyed) return;
    const list = 'tagName' in elements ? [elements] : Array.from(elements);
    for (const el of list) {
      if (this.#media.has(el) || !this.#loadTags.has(el.tagName)) continue;
      el.addEventListener('load', this.#loaded);
      if (el.tagName === 'VIDEO') el.addEventListener('loadedmetadata', this.#loaded);
      this.#media.add(el);
    }
  }

  /**
   * Reads the target.
   * @since — v1.17.0
   */
  get target() {
    return this.#target;
  }

  /**
   * Returns the internal scroll container element being monitored.
   * @since — v1.27.0
   */
  get targetElement() {
    return this.#targetElement;
  }

  /**
   * Returns the previous size of a given element, or undefined if not tracked.
   *
   * @param {Element} el - The DOM element to query.
   * @returns {NodeSizes|null} The old size, or undefined.
   * @since — v1.17.0
   */
  getOldSize(el) {
    checkDestroy(this.#destroyed);
    return this.#oldSizes.get(el) ?? null;
  }

  /**
   * Returns the current size of a given element, or undefined if not tracked.
   *
   * @param {Element} el - The DOM element to query.
   * @returns {NodeSizes|null} The new size, or undefined.
   * @since — v1.17.0
   */
  getNewSize(el) {
    checkDestroy(this.#destroyed);
    return this.#newSizes.get(el) ?? null;
  }

  /**
   * Returns whether the given element was visible in the last scroll update.
   *
   * @param {Element} el - The DOM element to check.
   * @returns {boolean} True if visible, false if not, or undefined if not tracked.
   * @since — v1.17.0
   */
  wasVisible(el) {
    checkDestroy(this.#destroyed);
    return this.#oldVisibles.get(el) ?? false;
  }

  /**
   * Returns whether the given element is currently visible.
   *
   * @param {Element} el - The DOM element to check.
   * @returns {boolean} True if visible, false if not, or undefined if not tracked.
   * @since — v1.17.0
   */
  isVisible(el) {
    checkDestroy(this.#destroyed);
    return this.#newVisibles.get(el) ?? false;
  }

  /**
   * Returns whether the element was visible in the last time-based visibility check.
   *
   * @param {Element} el - The DOM element to check.
   * @returns {boolean} Visibility state from the previous timed check.
   * @since — v1.17.0
   */
  wasTimedVisible(el) {
    checkDestroy(this.#destroyed);
    return this.#oldVisiblesByTime.get(el) ?? false;
  }

  /**
   * Returns whether the element is currently visible in the time-based check.
   *
   * @param {Element} el - The DOM element to check.
   * @returns {boolean} Visibility state from the current timed check.
   * @since — v1.17.0
   */
  isTimedVisible(el) {
    checkDestroy(this.#destroyed);
    return this.#newVisiblesByTime.get(el) ?? false;
  }

  /**
   * Sets the extra scroll boundary margin used when determining if the user is at a "custom" bottom or top.
   *
   * @param {number} value - Pixels of additional margin to use.
   * @since — v1.17.0
   */
  setExtraScrollBoundary(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number' || Number.isNaN(value))
      throw new TypeError('setExtraScrollBoundary(value): value must be a valid number');
    this.#extraScrollBoundary = value;
  }

  /**
   * Returns the current extra scroll boundary setting.
   *
   * @returns {number} - The current extra scroll boundary setting.
   * @since — v1.17.0
   */
  getExtraScrollBoundary() {
    checkDestroy(this.#destroyed);
    return this.#extraScrollBoundary;
  }

  /**
   * Returns the last known distance (in pixels) from the bottom of the scroll container.
   *
   * @returns {number} - The last known distance (in pixels) from the bottom of the scroll container.
   * @since — v1.17.0
   */
  getLastKnownScrollBottomOffset() {
    checkDestroy(this.#destroyed);
    return this.#lastKnownScrollBottomOffset;
  }

  /**
   * Forces the scroll position to move to the very bottom of the target.
   * @since — v1.17.0
   */
  scrollToBottom() {
    checkDestroy(this.#destroyed);
    this.#targetElement.scrollTop = this.#targetElement.scrollHeight;
  }

  /**
   * Forces the scroll position to move to the very top of the target.
   * @since — v1.17.0
   */
  scrollToTop() {
    checkDestroy(this.#destroyed);
    this.#targetElement.scrollTop = 0;
  }

  /**
   * Checks if the user is within the defined extra scroll boundary from the bottom.
   *
   * @returns {boolean} - Whether the user is within the defined extra scroll boundary from the bottom.
   * @since — v1.20.3
   */
  isAtCustomBottom() {
    checkDestroy(this.#destroyed);
    return this.#isAtCustomBottom;
  }

  /**
   * Checks if the user is within the defined extra scroll boundary from the top.
   *
   * @returns {boolean} - Whether the user is within the defined extra scroll boundary from the top.
   * @since — v1.20.3
   */
  isAtCustomTop() {
    checkDestroy(this.#destroyed);
    return this.#isAtCustomTop;
  }

  /**
   * Returns true if the user is currently scrolled to the bottom of the element.
   *
   * @returns {boolean} - Whether the user is currently scrolled to the bottom of the element.
   * @since — v1.20.3
   */
  isAtBottom() {
    checkDestroy(this.#destroyed);
    return this.#isAtBottom;
  }

  /**
   * Returns true if the user is currently scrolled to the top of the element.
   *
   * @returns {boolean} - Whether the user is currently scrolled to the top of the element.
   * @since — v1.20.3
   */
  isAtTop() {
    checkDestroy(this.#destroyed);
    return this.#isAtTop;
  }

  /**
   * Returns true if the user has already passed beyond the bottom boundary at some point.
   *
   * @returns {boolean} - Whether the user has already passed beyond the bottom boundary at some point.
   * @since — v1.20.3
   */
  isPastAtBottom() {
    checkDestroy(this.#destroyed);
    return this.#isPastAtBottom;
  }

  /**
   * Returns true if the user has already passed beyond the top boundary at some point.
   *
   * @returns {boolean} - Whether the user has already passed beyond the top boundary at some point.
   * @since — v1.20.3
   */
  isPastAtTop() {
    checkDestroy(this.#destroyed);
    return this.#isPastAtTop;
  }

  /**
   * Returns true if the user has passed beyond the defined extra scroll boundary from the top at some point.
   *
   * @returns {boolean} - Whether the user has passed beyond the defined extra scroll boundary from the top at some point.
   * @since — v1.20.3
   */
  isPastAtCustomTop() {
    checkDestroy(this.#destroyed);
    return this.#isPastAtCustomTop;
  }

  /**
   * Returns true if the user has passed beyond the defined extra scroll boundary from the bottom at some point.
   *
   * @returns {boolean} - Whether the user has passed beyond the defined extra scroll boundary from the bottom at some point.
   * @since — v1.20.3
   */
  isPastAtCustomBottom() {
    checkDestroy(this.#destroyed);
    return this.#isPastAtCustomBottom;
  }

  /**
   * Returns true if automatic scrolling is currently paused.
   *
   * @returns {boolean} - Whether automatic scrolling is currently paused.
   * @since — v1.17.0
   */
  isScrollPaused() {
    checkDestroy(this.#destroyed);
    return this.#dragging || !!this.#centerTarget || this.#scrollPaused;
  }

  /**
   * Returns whether the target is the window object.
   *
   * @returns {boolean} True if the scroll target is window, false otherwise.
   * @since — v1.17.0
   */
  isWindow() {
    checkDestroy(this.#destroyed);
    return this.#useWindow;
  }

  /**
   * Returns whether the instance has been destroyed.
   *
   * @returns {boolean} True if the instance is destroyed, false otherwise.
   * @since — v1.17.0
   */
  isDestroyed() {
    return this.#destroyed;
  }

  /**
   * Returns whether auto-scroll-to-bottom is enabled.
   *
   * @returns {boolean} True if auto-scroll is active, false otherwise.
   * @since — v1.17.0
   */
  getAutoScrollBottom() {
    checkDestroy(this.#destroyed);
    return this.#autoScrollBottom;
  }

  /**
   * Returns whether MutationObserver is enabled.
   *
   * @returns {boolean} True if mutation observation is active, false otherwise.
   * @since — v1.17.0
   */
  getObserveMutations() {
    checkDestroy(this.#destroyed);
    return this.#observeMutations;
  }

  /**
   * Whether resize corrections skip fitting visible items into the viewport.
   * @returns {boolean}
   * @since — v1.31.0
   */
  get preservePositionOnly() {
    checkDestroy(this.#destroyed);
    return this.#preservePositionOnly;
  }

  /**
   * Switches between preserving the reading offset alone and fitting resized items.
   * @param {boolean} value - Skip fitting when true.
   * @since — v1.31.0
   */
  set preservePositionOnly(value) {
    checkDestroy(this.#destroyed);
    if (value !== true && value !== false)
      throw new TypeError('preservePositionOnly must be a boolean');
    if (value === this.#preservePositionOnly) return;
    this.#preservePositionOnly = value;
    this.#roundingError = 0;
    if (this.#handler) this._scrollDataUpdater();
  }

  /**
   * Reads the preferred direction for layout corrections.
   * @returns {'top-to-bottom'|'bottom-to-top'|'center'}
   * @since — v1.31.0
   */
  get correctionDirection() {
    checkDestroy(this.#destroyed);
    return this.#correctionDirection;
  }

  /**
   * Changes the correction direction without moving the viewport.
   * @param {'top-to-bottom'|'bottom-to-top'|'center'} value - Direction for subsequent corrections.
   * @since — v1.31.0
   */
  set correctionDirection(value) {
    checkDestroy(this.#destroyed);
    if (value !== 'top-to-bottom' && value !== 'bottom-to-top' && value !== 'center')
      throw new TypeError(
        "correctionDirection must be 'top-to-bottom', 'bottom-to-top' or 'center'",
      );
    if (this.#correctionDirection === value) return;
    this.#releaseCenter();
    if (this.#handler) {
      if (value === 'center')
        this.#targetElement.addEventListener('click', this.#centerClick, true);
      else this.#targetElement.removeEventListener('click', this.#centerClick, true);
    }
    this.#correctionDirection = value;
    // Construction takes its first sample after installing the scroll handler.
    this.#roundingError = 0;
    if (this.#handler) this._scrollDataUpdater();
  }

  /**
   * Returns whether layout shift protection is enabled.
   *
   * @returns {boolean} True if scroll preservation is active, false otherwise.
   * @since — v1.17.0
   */
  getPreserveScrollOnLayoutShift() {
    checkDestroy(this.#destroyed);
    return this.#preserveScrollOnLayoutShift;
  }

  /**
   * Returns the debounce delay in milliseconds used for scroll events.
   *
   * @returns {number} Debounce delay time.
   * @since — v1.17.0
   */
  getDebounceTime() {
    checkDestroy(this.#destroyed);
    return this.#debounceTime;
  }

  /**
   * Returns the current number of matching elements observed inside the scroll target.
   *
   * @returns {number} Current count of matching elements.
   * @since — v1.17.0
   */
  getElemAmount() {
    checkDestroy(this.#destroyed);
    return this.#elemAmount;
  }

  /**
   * Returns the previous known count of matching elements from the last update.
   *
   * @returns {number} Previous count of matching elements.
   * @since — v1.17.0
   */
  getPrevElemAmount() {
    checkDestroy(this.#destroyed);
    return this.#elemOldAmount;
  }

  /**
   * Returns the query selector string used to filter observed elements.
   *
   * @returns {string} The CSS selector string, or an empty string if none was provided.
   * @since — v1.17.0
   */
  getQuerySelector() {
    checkDestroy(this.#destroyed);
    return this.#querySelector;
  }

  /**
   * Disconnects all listeners, observers, and clears memory structures.
   * Once destroyed, this instance should no longer be used.
   * @since — v1.17.0
   */
  destroy() {
    if (this.#destroyed) return;

    this.#targetElement.removeEventListener('click', this.#centerClick, true);
    this.#releaseCenter();
    this.#unwatch?.();
    this.#unwatch = undefined;
    clearTimeout(this.#timeout);
    for (const el of this.#media) {
      el.removeEventListener('load', this.#loaded);
      if (el.tagName === 'VIDEO') el.removeEventListener('loadedmetadata', this.#loaded);
    }
    this.#visibleBoxes.clear();
    this.#geometryOnly.clear();
    this.#media.clear();
    this.#observed.clear();
    this.#anchor = undefined;
    this.#published = new WeakMap();
    // Disconnects MutationObserver
    if (this.#mutationObserver) {
      this.#mutationObserver.disconnect();
      this.#mutationObserver = null;
    }

    // Disconnect ResizeObserver
    if (this.#resizeObserver) {
      this.#resizeObserver.disconnect();
      this.#resizeObserver = null;
    }

    // Removes scroll listener
    const target = this.#useWindow ? window : this.#targetElement;
    if (this.#unscroll) this.#unscroll();
    else if (this.#handler) target.removeEventListener('scroll', this.#handler);
    this.#unscroll = undefined;

    // Clean the WeakMaps
    this.#oldSizes = new WeakMap();
    this.#newSizes = new WeakMap();
    this.#newVisibles = new WeakMap();
    this.#oldVisibles = new WeakMap();
    this.#newVisiblesByTime = new WeakMap();
    this.#oldVisiblesByTime = new WeakMap();

    // Cleans listeners and filters
    this.removeAllListeners();
    this.#sizeFilter.clear();
    this.#loadTags.clear();
    this.#destroyed = true;
  }
}

export default TinySmartScroller;
