/**
 * @typedef {'horizontal'|'vertical'} TinyScrollbarAxis
 * @typedef {'bar'|'track'|'thumb'|'decrement'|'increment'|'corner'} TinyScrollbarPart
 * @typedef {object} TinyScrollbarOptions
 * @property {number} [width=12] Vertical bar width in CSS pixels.
 * @property {number} [height] Horizontal thickness, defaults to width.
 * @property {number} [minThumb=32] Minimum thumb length when space permits.
 * @property {'left'|'right'} [side='right'] Vertical edge.
 * @property {'top'|'bottom'} [horizontalSide='bottom'] Horizontal edge.
 * @property {boolean} [hideNative=true] Suppress native bars within the managed scope.
 * @property {boolean} [nested=true] Include descendant panels.
 * @property {string} [selector] CSS selector for descendants only.
 * @property {(element:HTMLElement)=>boolean} [filter] Additional predicate for descendant scroll containers.
 * @property {boolean} [buttons=true] Show directional buttons.
 * @property {number} [buttonSize] Button length, defaults to bar thickness.
 * @property {number} [step=40] Button and arrow key increment in pixels.
 * @property {number} [wheelSpeed=1] Wheel multiplier over the controls.
 * @property {'page'|'jump'|'none'} [trackClick='page'] Track click behavior.
 * @property {string} [thumbColor] CSS thumb background.
 * @property {string} [trackColor] CSS rail background.
 * @property {number|'auto'} [zIndex='auto'] Follow each target's stacking context or force one body layer.
 * @property {string} [className] Additional classes on the overlay for custom CSS.
 * @property {string} [nonce] Nonce for the component stylesheet.
 * @property {(element:HTMLElement,part:TinyScrollbarPart,axis:TinyScrollbarAxis|null,target:HTMLElement)=>void} [customize] Configure each new part. The corner has no axis.
 */

let sequence = 0;

const css = `
:where(.tiny-scrollbar-layer){--ts-track:transparent;--ts-thumb:rgba(128,128,128,.8)}
:where(.tiny-scrollbar-layer){--ts-radius:999px;--ts-button-bg:transparent;--ts-button-color:currentColor;--ts-hover:var(--ts-thumb);--ts-drag:var(--ts-hover);--ts-corner:var(--ts-track)}
:where(.tiny-scrollbar,.tiny-scrollbar__corner){position:absolute;pointer-events:auto;box-sizing:border-box;background:var(--ts-track);touch-action:none;user-select:none}
:where(.tiny-scrollbar){display:flex}
:where(.tiny-scrollbar[data-axis=vertical]){flex-direction:column}
:where(.tiny-scrollbar__track){position:relative;flex:1;min-height:0;min-width:0}
:where(.tiny-scrollbar__thumb){position:absolute;box-sizing:border-box;inset:0;background:var(--ts-thumb);border-radius:var(--ts-radius)}
:where(.tiny-scrollbar__thumb:hover){background:var(--ts-hover)}
:where(.tiny-scrollbar__thumb[data-dragging]){background:var(--ts-drag)}
:where(.tiny-scrollbar__button){display:grid;place-items:center;box-sizing:border-box;min-height:0;min-width:0;padding:0;border:0;background:var(--ts-button-bg);color:var(--ts-button-color);font:10px/1 sans-serif;cursor:inherit}
:where(.tiny-scrollbar__corner){background:var(--ts-corner)}
.tiny-scrollbar-layer [hidden]{display:none!important}
`;

/** Measure only axes that the browser allows the user to scroll.
 * @param {HTMLElement} target Candidate container.
 * @param {CSSStyleDeclaration} style Computed style.
 */
function ranges(target, style) {
  const page = target === target.ownerDocument.scrollingElement;
  const allowed = page ? ['visible', 'auto', 'scroll', 'overlay'] : ['auto', 'scroll', 'overlay'];
  const horizontal = allowed.includes(style.overflowX);
  const vertical = allowed.includes(style.overflowY);
  const eligible = horizontal || vertical;
  if (!eligible || style.visibility === 'hidden' || !target.clientWidth || !target.clientHeight)
    return { eligible, dx: 0, dy: 0 };
  return {
    eligible,
    dx: horizontal ? Math.max(0, target.scrollWidth - target.clientWidth) : 0,
    dy: vertical ? Math.max(0, target.scrollHeight - target.clientHeight) : 0,
  };
}

/** @param {HTMLElement} target Scroll container.
 * @param {HTMLElement} layer Overlay host.
 * @param {TinyScrollbarOptions} options Appearance and behavior.
 * @param {()=>void} activate Mark the current interaction.
 */
function createPanel(target, layer, options, activate) {
  const doc = target.ownerDocument;
  const win = /** @type {Window & typeof globalThis} */ (doc.defaultView);
  const {
    width = 12,
    height = width,
    minThumb = 32,
    side,
    horizontalSide,
    buttons = true,
    step = 40,
    trackClick = 'page',
    wheelSpeed = 1,
    customize,
  } = options;
  let id = target.id;
  if (!id)
    do {
      id = 'tiny-scrollbar-target-' + ++sequence;
    } while (doc.getElementById(id));
  const assigned = !target.id;

  /** @type {HTMLDivElement|undefined} */
  let corner;
  /** @param {TinyScrollbarAxis} axis Direction. */
  function createBar(axis) {
    const controller = new win.AbortController();
    const { signal } = controller;
    const vertical = axis === 'vertical';
    const thickness = vertical ? width : height;
    const offset = vertical ? 'scrollTop' : 'scrollLeft';
    const coordinate = vertical ? 'clientY' : 'clientX';
    const dimension = vertical ? 'height' : 'width';
    const edge = vertical ? 'top' : 'left';
    const bar = doc.createElement('div');
    bar.className = 'tiny-scrollbar';
    bar.dataset.axis = axis;
    bar.style.direction = 'ltr';
    const track = doc.createElement('div');
    track.className = 'tiny-scrollbar__track';
    const thumb = doc.createElement('div');
    thumb.className = 'tiny-scrollbar__thumb';
    thumb.tabIndex = 0;
    thumb.setAttribute('role', 'scrollbar');
    thumb.setAttribute('aria-controls', id);
    thumb.setAttribute('aria-orientation', axis);
    thumb.setAttribute('aria-label', vertical ? 'Vertical scroll' : 'Horizontal scroll');
    thumb.setAttribute('aria-valuemin', '0');
    track.append(thumb);
    bar.append(track);
    layer.append(bar);
    let max = 0,
      travel = 0,
      page = 0,
      rtl = false;
    const position = () => (rtl ? max + target.scrollLeft : target[offset]);
    /** @param {number} value Physical position from the left or top. */
    const move = (value) => {
      activate();
      target[offset] = Math.max(0, Math.min(max, value)) - (rtl ? max : 0);
    };
    /** @param {boolean} forward Increasing physical coordinate. */
    function button(forward) {
      const node = doc.createElement('button');
      node.type = 'button';
      const name = forward ? 'increment' : 'decrement';
      node.className = 'tiny-scrollbar__button tiny-scrollbar__' + name;
      node.textContent = vertical ? (forward ? '▼' : '▲') : forward ? '▶' : '◀';
      node.setAttribute(
        'aria-label',
        'Scroll ' + (vertical ? (forward ? 'down' : 'up') : forward ? 'right' : 'left'),
      );
      node.setAttribute('aria-controls', id);
      node.addEventListener('click', () => move(position() + (forward ? step : -step)), { signal });
      if (forward) bar.append(node);
      else bar.prepend(node);
      customize?.(node, name, axis, target);
      return node;
    }
    const arrows = buttons ? [button(false), button(true)] : [];
    customize?.(bar, 'bar', axis, target);
    customize?.(track, 'track', axis, target);
    customize?.(thumb, 'thumb', axis, target);
    /** @type {{id:number,start:number,value:number}|null} */
    let drag = null;
    const release = () => {
      if (!drag) return;
      const { id } = drag;
      drag = null;
      delete thumb.dataset.dragging;
      if (thumb.hasPointerCapture(id)) thumb.releasePointerCapture(id);
    };
    thumb.addEventListener(
      'pointerdown',
      (e) => {
        if (drag || e.button !== 0 || !travel) return;
        e.preventDefault();
        activate();
        thumb.focus({ preventScroll: true });
        thumb.setPointerCapture(e.pointerId);
        thumb.dataset.dragging = '';
        drag = { id: e.pointerId, start: e[coordinate], value: position() };
      },
      { signal },
    );
    thumb.addEventListener(
      'pointermove',
      (e) => {
        if (drag?.id === e.pointerId && travel)
          move(drag.value + ((e[coordinate] - drag.start) * max) / travel);
      },
      { signal },
    );
    for (const event of /** @type {const} */ ([
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ])) {
      thumb.addEventListener(
        event,
        (e) => {
          if (e.pointerId === drag?.id) release();
        },
        { signal },
      );
    }
    track.addEventListener(
      'pointerdown',
      (e) => {
        if (
          thumb.contains(/** @type {Node} */ (e.target)) ||
          e.button !== 0 ||
          trackClick === 'none' ||
          !travel
        )
          return;
        e.preventDefault();
        const rect = thumb.getBoundingClientRect();
        const point = e[coordinate];
        if (trackClick === 'jump')
          move(
            ((point - track.getBoundingClientRect()[edge] - rect[dimension] / 2) * max) / travel,
          );
        else move(position() + (point < rect[edge] ? -page : page));
      },
      { signal },
    );
    thumb.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const current = position();
        const keys = new Map([
          ['Home', 0],
          ['End', max],
          ['PageUp', current - page],
          ['PageDown', current + page],
          [vertical ? 'ArrowUp' : 'ArrowLeft', current - step],
          [vertical ? 'ArrowDown' : 'ArrowRight', current + step],
        ]);
        const next = keys.get(e.key);
        if (next === undefined) return;
        e.preventDefault();
        move(next);
      },
      { signal },
    );
    bar.addEventListener(
      'wheel',
      (e) => {
        const delta = vertical ? e.deltaY : e.deltaX || e.deltaY;
        if (!delta || e.ctrlKey) return;
        e.preventDefault();
        move(
          position() + delta * wheelSpeed * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? page : 1),
        );
      },
      { signal, passive: false },
    );

    /** @param {number} x Left position.
     * @param {number} y Top position.
     * @param {number} length Outer length.
     * @param {number} viewport Visible length.
     * @param {number} range Scrollable distance.
     * @param {boolean} reversed RTL mode.
     */
    function draw(x, y, length, viewport, range, reversed) {
      bar.hidden = range <= 0 || length <= 1;
      if (bar.hidden) return release();
      max = range;
      page = viewport;
      rtl = reversed;
      Object.assign(bar.style, {
        left: x + 'px',
        top: y + 'px',
        width: (vertical ? thickness : length) + 'px',
        height: (vertical ? length : thickness) + 'px',
      });
      const size = Math.min(options.buttonSize ?? thickness, length / 4);
      for (const arrow of arrows) arrow.style.flex = '0 0 ' + size + 'px';
      const rail = vertical ? track.clientHeight : track.clientWidth;
      const extent = Math.max(
        0,
        Math.min(rail - 1, Math.max(minThumb, (rail * page) / (page + max))),
      );
      travel = Math.max(0, rail - extent);
      const value = Math.min(max, Math.max(0, position()));
      thumb.style[dimension] = extent + 'px';
      thumb.style[edge] = (value * travel) / max + 'px';
      thumb.setAttribute('aria-valuemax', String(max));
      thumb.setAttribute('aria-valuenow', String(Math.round(value)));
    }
    return {
      draw,
      release,
      destroy() {
        release();
        controller.abort();
        bar.remove();
      },
    };
  }
  /** @type {ReturnType<typeof createBar>|undefined} */
  let v;
  /** @type {ReturnType<typeof createBar>|undefined} */
  let h;
  if (assigned) target.id = id;
  const release = () => {
    v?.release();
    h?.release();
  };
  function render() {
    const page = target === doc.scrollingElement;
    const rect = target.getBoundingClientRect();
    const origin = layer.getBoundingClientRect();
    const x = (page ? 0 : rect.left + target.clientLeft) - origin.left;
    const y = (page ? 0 : rect.top + target.clientTop) - origin.top;
    const w = target.clientWidth,
      b = target.clientHeight;
    const style = win.getComputedStyle(target);
    const { dx, dy } = ranges(target, style);
    if (dy) v ??= createBar('vertical');
    else {
      v?.destroy();
      v = undefined;
    }
    if (dx) h ??= createBar('horizontal');
    else {
      h?.destroy();
      h = undefined;
    }
    const left = side === 'left',
      top = horizontalSide === 'top';
    const vx = left ? x : x + w - width,
      hy = top ? y : y + b - height;
    v?.draw(vx, y + (dx && top ? height : 0), b - (dx ? height : 0), b, dy, false);
    h?.draw(
      x + (dy && left ? width : 0),
      hy,
      w - (dy ? width : 0),
      w,
      dx,
      style.direction === 'rtl',
    );
    if (!dx || !dy) {
      corner?.remove();
      corner = undefined;
      return;
    }
    if (!corner) {
      corner = doc.createElement('div');
      corner.className = 'tiny-scrollbar__corner';
      layer.append(corner);
      customize?.(corner, 'corner', null, target);
    }
    Object.assign(corner.style, {
      left: vx + 'px',
      top: hy + 'px',
      width: width + 'px',
      height: height + 'px',
    });
  }
  return {
    render,
    setHidden(/** @type {boolean} */ hidden) {
      layer.hidden = hidden;
    },
    release,
    destroy() {
      v?.destroy();
      h?.destroy();
      corner?.remove();
      if (assigned && target.id === id) target.removeAttribute('id');
    },
  };
}

/**
 * Custom horizontal and vertical scrollbars for a document or a subtree of scrollable panels.
 * @since — v1.31.0
 */
export default class TinyScrollbar {
  /** @type {TinyScrollbarOptions} */
  #options;
  /** @type {HTMLElement|null} */
  #active = null;
  /** @type {(()=>void)|undefined} */
  #cleanup;
  /** @type {(()=>void)|undefined} */
  #hide;
  /** @type {(()=>void)|undefined} */
  #show;
  /** @type {(()=>void)|undefined} */
  #refresh;

  /**
   * Configure the overlay without accessing the DOM.
   * @param {TinyScrollbarOptions} [options] Appearance and sizing.
   */
  constructor(options = {}) {
    const {
      width = 12,
      height = width,
      minThumb = 32,
      buttonSize = width,
      step = 40,
      wheelSpeed = 1,
      side = 'right',
      horizontalSide = 'bottom',
      trackClick = 'page',
      zIndex = 'auto',
    } = options;
    if (
      ![width, height, minThumb, buttonSize, step, wheelSpeed].every(
        (n) => Number.isFinite(n) && n > 0,
      )
    )
      throw new RangeError('Sizes, step and wheelSpeed must be positive finite numbers');
    if (!['left', 'right'].includes(side) || !['top', 'bottom'].includes(horizontalSide))
      throw new RangeError('Invalid scrollbar side');
    if (!['page', 'jump', 'none'].includes(trackClick)) throw new RangeError('Invalid trackClick');
    if (zIndex !== 'auto' && !Number.isSafeInteger(zIndex))
      throw new RangeError('Expected auto or an integer zIndex');
    this.#options = { ...options };
  }

  /**
   * @returns {boolean} Whether listeners are installed.
   * @since — v1.31.0
   */
  get mounted() {
    return !!this.#cleanup;
  }

  /**
   * @returns {HTMLElement|null} Current scroll target, or null while hidden.
   * @since — v1.31.0
   */
  get activeElement() {
    return this.#active;
  }

  /**
   * Listen within a root, including its descendants. Safe to call during server rendering.
   * @param {Document|HTMLElement} [root] Defaults to the current document.
   * @returns {this} This instance.
   * @since — v1.31.0
   */
  mount(root = globalThis.document) {
    const doc = root?.ownerDocument ?? /** @type {Document} */ (root);
    const win = doc?.defaultView;
    if (!win || !doc.body) return this;
    this.destroy();
    const options = this.#options;
    const scope = /** @type {HTMLElement} */ (
      root === doc ? (doc.scrollingElement ?? doc.documentElement) : root
    );
    if (options.nested !== false && options.selector !== undefined)
      scope.querySelector(options.selector);
    const marker = 'data-tiny-scrollbar-' + ++sequence;
    const layer = doc.createElement('div');
    layer.className = 'tiny-scrollbar-layer ' + (options.className ?? '');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    const automatic = options.zIndex === undefined || options.zIndex === 'auto';
    layer.style.zIndex = String(options.zIndex ?? 'auto');
    if (options.thumbColor) layer.style.setProperty('--ts-thumb', options.thumbColor);
    if (options.trackColor) layer.style.setProperty('--ts-track', options.trackColor);
    const stylesheet = doc.createElement('style');
    if (options.nonce) stylesheet.nonce = options.nonce;
    const selector = '[' + marker + ']';
    stylesheet.textContent =
      css +
      (options.hideNative === false
        ? ''
        : selector +
          '{scrollbar-width:none!important}' +
          selector +
          '::-webkit-scrollbar{display:none!important}');
    doc.head.append(stylesheet);
    doc.body.append(layer);
    const controller = new win.AbortController();
    const { signal } = controller;
    /** @type {Map<HTMLElement,ReturnType<typeof createPanel>>} */
    const panels = new Map();
    /** @type {Set<HTMLElement>} */
    const observed = new Set();
    let frame = 0,
      dirty = true;
    const schedule = () => {
      if (!signal.aborted && !frame) frame = win.requestAnimationFrame(render);
    };
    const refresh = () => {
      dirty = true;
      schedule();
    };
    this.#refresh = refresh;
    const resize = win.ResizeObserver && new win.ResizeObserver(refresh);
    const mutations =
      win.MutationObserver &&
      new win.MutationObserver((records) => {
        // Ignore paints from every instance, including sibling overlays.
        if (
          records.some(({ target, attributeName }) => {
            if (attributeName === marker || layer.contains(target)) return false;
            const element =
              target.nodeType === 1 ? /** @type {Element} */ (target) : target.parentElement;
            return !element?.closest('.tiny-scrollbar-layer');
          })
        )
          refresh();
      });
    const scan = () => {
      dirty = false;
      /** @type {Set<HTMLElement>} */
      const targets = new Set();
      /** @type {Set<HTMLElement>} */
      const watch = new Set();
      /** @param {HTMLElement} el Potential scroll container. */
      const inspect = (el) => {
        if (!el.isConnected) return;
        const { eligible, dx, dy } = ranges(el, win.getComputedStyle(el));
        if (!eligible) return;
        if (el !== scope && options.filter && !options.filter(el)) return;
        watch.add(el);
        // A fixed-size viewport can start overflowing when only its contents resize.
        for (const child of el.children) {
          if (
            !child.classList.contains('tiny-scrollbar-layer') &&
            child.namespaceURI === 'http://www.w3.org/1999/xhtml'
          )
            watch.add(/** @type {HTMLElement} */ (child));
        }
        if (dx || dy) targets.add(el);
      };
      inspect(scope);
      if (options.nested !== false) {
        for (const el of scope.querySelectorAll(options.selector ?? '*')) {
          if (
            el.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
            el.closest('.tiny-scrollbar-layer')
          )
            continue;
          inspect(/** @type {HTMLElement} */ (el));
        }
      }
      for (const el of observed) {
        if (watch.has(el)) continue;
        resize?.unobserve(el);
        observed.delete(el);
      }
      for (const el of watch) {
        if (observed.has(el)) continue;
        resize?.observe(el);
        observed.add(el);
      }
      for (const el of targets) {
        if (!panels.has(el)) {
          const host = doc.createElement('div');
          host.className = 'tiny-scrollbar__panel';
          host.style.cssText = 'position:absolute;inset:0;pointer-events:none';
          // A sibling shares the target's ancestors and paint order, even when
          // an ancestor isolates its children from higher z-indices outside it.
          const local = automatic && el !== doc.scrollingElement && el !== doc.body;
          const wrapper = local ? /** @type {HTMLDivElement} */ (layer.cloneNode(false)) : layer;
          wrapper.append(host);
          const place = () => {
            if (!local) return;
            const style = win.getComputedStyle(el);
            const parent = el.parentElement;
            const item = parent && /flex|grid/.test(win.getComputedStyle(parent).display);
            const topLayer = el.localName === 'dialog' || el.hasAttribute('popover');
            if (topLayer) {
              if (wrapper.parentElement !== el) el.append(wrapper);
            } else if (el.nextSibling !== wrapper) el.after(wrapper);
            const level =
              topLayer || (style.position === 'static' && !item) ? 'auto' : style.zIndex;
            wrapper.style.zIndex = level;
            wrapper.style.order = item ? style.order : '';
          };
          /** @type {ReturnType<typeof createPanel>} */
          let panel;
          try {
            panel = createPanel(el, host, options, () => {
              this.#active = el;
            });
          } catch (error) {
            host.remove();
            if (local) wrapper.remove();
            throw error;
          }
          el.setAttribute(marker, '');
          panels.set(el, {
            ...panel,
            setHidden(hidden) {
              if (local) wrapper.hidden = hidden;
              panel.setHidden(hidden);
            },
            destroy() {
              panel.destroy();
              el.removeAttribute(marker);
              host.remove();
              if (local) wrapper.remove();
            },
            render() {
              place();
              let l = 0,
                t = 0,
                r = win.innerWidth,
                b = win.innerHeight;
              if (el !== doc.scrollingElement) {
                for (
                  let parent = el.parentElement;
                  parent && parent !== doc.documentElement;
                  parent = parent.parentElement
                ) {
                  const computed = win.getComputedStyle(parent);
                  const rect = parent.getBoundingClientRect();
                  if (computed.overflowX !== 'visible') {
                    l = Math.max(l, rect.left + parent.clientLeft);
                    r = Math.min(r, rect.left + parent.clientLeft + parent.clientWidth);
                  }
                  if (computed.overflowY !== 'visible') {
                    t = Math.max(t, rect.top + parent.clientTop);
                    b = Math.min(b, rect.top + parent.clientTop + parent.clientHeight);
                  }
                }
              }
              // Translated ancestors can establish the fixed containing block.
              const bounds = host.getBoundingClientRect();
              host.style.clipPath =
                'inset(' +
                (t - bounds.top) +
                'px ' +
                (bounds.right - r) +
                'px ' +
                (bounds.bottom - b) +
                'px ' +
                (l - bounds.left) +
                'px)';
              panel.render();
            },
          });
        }
      }
      for (const [el, panel] of panels) {
        if (targets.has(el)) continue;
        panel.destroy();
        panels.delete(el);
        if (this.#active === el) this.#active = null;
      }
    };
    function render() {
      frame = 0;
      if (dirty) scan();
      if (!layer.hidden) for (const panel of panels.values()) panel.render();
    }
    const release = () => {
      for (const panel of panels.values()) panel.release();
    };
    this.#hide = () => {
      release();
      layer.hidden = true;
      for (const panel of panels.values()) panel.setHidden(true);
      this.#active = null;
    };
    this.#show = () => {
      layer.hidden = false;
      for (const panel of panels.values()) panel.setHidden(false);
      schedule();
    };
    doc.addEventListener(
      'pointermove',
      (e) => {
        if (layer.hidden) this.show();
        const node = /** @type {HTMLElement} */ (e.target);
        if (node.closest?.('.tiny-scrollbar-layer')) return;
        this.#active = null;
        for (let el = /** @type {HTMLElement|null} */ (node); el; el = el.parentElement) {
          if (
            panels.has(el) &&
            (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
          ) {
            this.#active = el;
            break;
          }
        }
      },
      { capture: true, signal },
    );
    doc.addEventListener('scroll', schedule, { capture: true, passive: true, signal });
    doc.addEventListener('input', refresh, { capture: true, signal });
    doc.addEventListener('load', refresh, { capture: true, signal });
    win.addEventListener('resize', refresh, { signal });
    win.addEventListener('blur', release, { signal });
    win.addEventListener('pagehide', release, { signal });
    mutations?.observe(doc.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    this.#cleanup = () => {
      controller.abort();
      win.cancelAnimationFrame(frame);
      mutations?.disconnect();
      resize?.disconnect();
      for (const panel of panels.values()) panel.destroy();

      stylesheet.remove();
      layer.remove();
      this.#active = null;
    };
    try {
      render();
    } catch (error) {
      this.destroy();
      throw error;
    }
    return this;
  }

  /**
   * @returns {void} Recheck panels and geometry on the next animation frame.
   * @since — v1.31.0
   */
  refresh() {
    this.#refresh?.();
  }

  /**
   * @returns {void} Reveal the custom controls after hide().
   * @since — v1.31.0
   */
  show() {
    this.#show?.();
  }
  /**
   * @returns {void} Hide the overlay until the next pointer movement.
   * @since — v1.31.0
   */
  hide() {
    this.#hide?.();
  }

  /**
   * @returns {void} Release listeners, pointer capture and overlay. Allows mounting again.
   * @since — v1.31.0
   */
  destroy() {
    this.#cleanup?.();
    this.#cleanup = undefined;
    this.#hide = undefined;
    this.#show = undefined;
    this.#refresh = undefined;
  }
}
