import { createCheckDestroyed } from '../../utils/tools.mjs';
import { EventEmitter } from 'events';
/** @import { ICustomEventEmitter } from '../../../jsdoc/EventEmitter.mjs' */
import { isValidObj } from '../../../basics/objChecker.mjs';

/**
 * @typedef {'horizontal'|'vertical'} TinyScrollbarAxis
 * @typedef {'bar'|'track'|'thumb'|'decrement'|'increment'|'corner'} TinyScrollbarPart
 * @typedef {Partial<Record<TinyScrollbarPart|'layer'|'panel'|'button',string>>} TinyScrollbarClassNames
 * @typedef {'classic'|'simple'|'minimal'} TinyScrollbarPreset
 * @typedef {Partial<Record<'thumb'|'track'|'hover'|'drag'|'radius'|'trackRadius'|'bar'|'barRadius'|'buttonBg'|'buttonColor'|'buttonRadius'|'corner'|'thumbShadow'|'trackShadow'|'transition',string>>} TinyScrollbarTheme
 * @typedef {object} TinyScrollbarSizing
 * @property {number|'auto'|`${number}%`} [thumbSize='auto'] Proportional length, CSS pixels or a percentage of the usable rail.
 * @property {number} [minThumb] Minimum length in pixels. Defaults to 17 for auto and 1 otherwise.
 * @property {number} [maxThumb] Maximum length in pixels.
 * @property {number} [thumbThickness] Visible thumb thickness in pixels.
 * @property {number} [trackThickness] Visible rail thickness in pixels.
 * @property {number} [trackInset=0] Space at each end of the rail in pixels.
 * @property {boolean} [buttons=true] Show directional buttons.
 * @property {number} [buttonSize] Button length, defaults to bar thickness.
 *
 * @typedef {object} TinyScrollbarSettings
 * @property {TinyScrollbarPreset} [preset='classic'] Visual defaults, overridable per option.
 * @property {TinyScrollbarTheme} [theme] Shared CSS values for the controls.
 * @property {TinyScrollbarSizing & {theme?:TinyScrollbarTheme}} [vertical] Override shared sizes and theme for the vertical bar.
 * @property {TinyScrollbarSizing & {theme?:TinyScrollbarTheme}} [horizontal] Override shared sizes and theme for the horizontal bar.
 * @property {number} [width=12] Vertical bar width in CSS pixels.
 * @property {number} [height] Horizontal thickness, defaults to width.
 * @property {'left'|'right'} [side='right'] Vertical edge.
 * @property {'top'|'bottom'} [horizontalSide='bottom'] Horizontal edge.
 * @property {boolean} [hideNative=true] Suppress native bars within the managed scope.
 * @property {boolean} [nested=true] Include descendant panels.
 * @property {string} [selector] CSS selector for descendants only.
 * @property {(element:HTMLElement)=>boolean} [filter] Additional predicate for descendant scroll containers.
 * @property {number} [step=40] Button and arrow key increment in pixels.
 * @property {number} [wheelSpeed=1] Wheel multiplier over the controls.
 * @property {'page'|'jump'|'none'} [trackClick='page'] Track click behavior.
 * @property {string} [background] CSS background shared by the bars and corner unless overridden by the theme.
 * @property {string} [thumbColor] CSS thumb background.
 * @property {string} [trackColor] CSS rail background.
 * @property {number|'auto'} [zIndex='auto'] Follow each target's stacking context or force one body layer.
 * @property {TinyScrollbarClassNames} [classNames] Override generated CSS classes per part. Empty strings omit classes.
 * @property {string} [className] Additional classes on the overlay for custom CSS.
 * @property {string} [nonce] Nonce for the component stylesheet.
 * @property {Partial<TinyScrollbarEvents>} [on] Listeners registered before an optional automatic mount.
 * @property {(element:HTMLElement,part:TinyScrollbarPart,axis:TinyScrollbarAxis|null,target:HTMLElement)=>void} [customize] Configure each new part. The corner has no axis.
 *
 * @typedef {TinyScrollbarSettings & TinyScrollbarSizing & {root?:Document|HTMLElement}} TinyScrollbarOptions
 *
 * @typedef {object} TinyScrollbarGroupOptions
 * @property {boolean} [strict=true] Reject conflicts with other installations. False skips occupied targets.
 *
 * @typedef {object} TinyScrollbarContext
 * @property {HTMLElement} root Effective scope element.
 * @property {number} dx Horizontal scroll range in pixels.
 * @property {number} dy Vertical scroll range in pixels.
 *
 * @typedef {object} TinyScrollbarCondition
 * @property {string} [selector] Match this CSS selector on the candidate itself.
 * @property {(element:HTMLElement,context:TinyScrollbarContext)=>boolean} [test] Custom predicate.
 * @property {readonly TinyScrollbarCondition[]} [all] Require every nested condition.
 * @property {readonly TinyScrollbarCondition[]} [any] Require at least one nested condition.
 * @property {TinyScrollbarCondition} [not] Exclude matches.
 *
 * @typedef {object} TinyScrollbarRule
 * @property {Document|HTMLElement} [root] Override the group's default root.
 * @property {TinyScrollbarCondition} [when] Match both the root and descendants.
 * @property {TinyScrollbarSettings & TinyScrollbarSizing | TinyScrollbarPreset} [options] Options for this instance. Set the root on the rule itself.
 *
 * @typedef {object} TinyScrollbarGroup
 * @property {readonly TinyScrollbar[]} instances Instances in declaration order.
 * @property {()=>void} refresh Recheck all mounted rules.
 * @property {()=>void} destroy Unmount the entire group.

 */

/**
 * @typedef {{target:HTMLElement,axis:TinyScrollbarAxis,bar:HTMLDivElement,track:HTMLDivElement,thumb:HTMLDivElement,signal:AbortSignal}} TinyScrollbarControls
 * @typedef {TinyScrollbarControls & {source:'increment'|'decrement'|'keyboard'|'wheel'|'drag'|'track',event:Event,previous:number,value:number,max:number,cancel:boolean}} TinyScrollbarMove
 * @typedef {TinyScrollbarControls & {value:number,max:number,page:number,rail:number,extent:number,travel:number,rtl:boolean}} TinyScrollbarLayout
 * @typedef {object} TinyScrollbarEvents
 * @property {(root:Document|HTMLElement, layer:HTMLDivElement, signal:AbortSignal)=>void} mount Layer ready, before initial attachment.
 * @property {(root:Document|HTMLElement)=>void} unmount Mount released, including on remount.
 * @property {(root?:Document|HTMLElement)=>void} destroy Final disposal, with the current root if mounted.
 * @property {()=>void} hide Controls hidden.
 * @property {()=>void} show Controls shown.
 * @property {()=>void} refresh Rescan requested manually or by an observer.
 * @property {(targets:readonly HTMLElement[])=>void} scan Matching candidates in discovery order.
 * @property {(target:HTMLElement,owner:TinyScrollbar,strict:boolean)=>void} conflict Another installation owns this target.
 * @property {(target:HTMLElement,panel:HTMLDivElement)=>void} attach Target acquired.
 * @property {(target:HTMLElement)=>void} detach Target released or suspended.
 * @property {(target:HTMLElement|null,previous:HTMLElement|null)=>void} activeChange Interaction target changed.
 * @property {(element:HTMLElement,part:TinyScrollbarPart,axis:TinyScrollbarAxis|null,target:HTMLElement)=>void} part A part was created and customized.
 * @property {(controls:TinyScrollbarControls)=>void} axisCreate Axis controls ready.
 * @property {(controls:TinyScrollbarControls)=>void} axisRemove Axis controls removed.
 * @property {(layout:TinyScrollbarLayout)=>void} draw Visible axis measured and painted.
 * @property {(controls:TinyScrollbarControls,event:PointerEvent)=>void} dragStart Pointer captured.
 * @property {(controls:TinyScrollbarControls,pointerId:number)=>void} dragEnd Pointer released, including cancellation.
 * @property {(request:TinyScrollbarMove)=>void} beforeMove Set value or cancel before a control writes to the target.
 * @property {(result:Readonly<TinyScrollbarMove>)=>void} move Control wrote its clamped position.
 * @property {(target:HTMLElement,event:Event)=>void} scroll Native scroll on an owned target, including external changes.
 */

/** @type {new () => ICustomEventEmitter<TinyScrollbarEvents>} */
const ScrollbarEmitter = /** @type {any} */ (EventEmitter);

const checkDestroy = createCheckDestroyed('TinyScrollbar');
let sequence = 0;

/**
 * @param {Element|Window} target Native scroll event target.
 * @returns {Element} Matching TinyScrollbar panel.
 */
function scrollElement(target) {
  return 'document' in target
    ? (target.document.scrollingElement ?? target.document.documentElement)
    : target;
}

/**
 * @typedef {object} ScrollbarClaim
 * @property {TinyScrollbar} owner Instance that registered this match.
 * @property {number} order Construction order, independent of mounting and refresh.
 * @property {(element:HTMLElement)=>void} suspend Remove the current controls.
 * @property {(element:HTMLElement)=>boolean} resume Restore controls, or reject a stale match.
 */

/** @type {WeakMap<HTMLElement, ScrollbarClaim[]>} */
const claims = new WeakMap();

/**
 * @param {HTMLElement} element Matched target.
 * @param {ScrollbarClaim} claim New candidate.
 */
function register(element, claim) {
  const queue = claims.get(element) ?? [];
  const previous = queue[0];
  queue.push(claim);
  queue.sort((a, b) => b.order - a.order);
  claims.set(element, queue);
  if (queue[0] === claim) previous?.suspend(element);
}

/**
 * @param {HTMLElement} element Previously matched target.
 * @param {ScrollbarClaim} claim Departing candidate.
 */
function unregister(element, claim) {
  const queue = claims.get(element);
  if (!queue) return;
  const index = queue.indexOf(claim);
  if (index < 0) return;
  queue.splice(index, 1);
  if (index === 0) {
    claim.suspend(element);
    // Multiple rules can stop matching in one mutation batch.
    while (queue.length && !queue[0].resume(element)) queue.shift();
  }
  if (!queue.length) claims.delete(element);
}

/** Compile nested conditions once and validate even short-circuited selectors.
 * @param {TinyScrollbarCondition} condition A conjunction of matching criteria.
 * @param {HTMLElement} scope Selector validation context.
 * @returns {(element:HTMLElement,context:TinyScrollbarContext)=>boolean} Matching predicate.
 */
function compileCondition(condition, scope) {
  if (!isValidObj(condition)) throw new TypeError('Expected a scrollbar condition');
  const { selector, test, all, any, not } = condition;
  if (selector !== undefined) scope.matches(selector);
  const every = all?.map((child) => compileCondition(child, scope));
  const some = any?.map((child) => compileCondition(child, scope));
  const excluded = not === undefined ? undefined : compileCondition(not, scope);
  return (element, context) =>
    (selector === undefined || element.matches(selector)) &&
    (!every || every.every((match) => match(element, context))) &&
    (!some || some.some((match) => match(element, context))) &&
    (!excluded || !excluded(element, context)) &&
    (!test || test(element, context));
}

const defaultClasses = {
  layer: 'tiny-scrollbar-layer',
  panel: 'tiny-scrollbar__panel',
  track: 'tiny-scrollbar__track',
  thumb: 'tiny-scrollbar__thumb',
  button: 'tiny-scrollbar__button',
  increment: 'tiny-scrollbar__increment',
  decrement: 'tiny-scrollbar__decrement',
  corner: 'tiny-scrollbar__corner',
  bar: 'tiny-scrollbar',
};

/**
 * @param {HTMLElement} node Generated element.
 * @param {keyof TinyScrollbarClassNames} part Structural role.
 * @param {TinyScrollbarClassNames|undefined} classes Per-instance overrides.
 * @param {string} [extra] Additional theme classes.
 */
function setPart(node, part, classes, extra = '') {
  node.dataset.tinyScrollbarPart = part;
  node.className = [classes?.[part] ?? defaultClasses[part], extra].filter(Boolean).join(' ');
}

const css = `
:where([data-tiny-scrollbar-part=layer]){--ts-track:transparent;--ts-thumb:rgba(128,128,128,.8)}
:where([data-tiny-scrollbar-part=layer]){--ts-radius:999px;--ts-button-bg:transparent;--ts-button-color:currentColor;--ts-corner:var(--ts-track)}
:where([data-tiny-scrollbar-part=layer][data-preset=simple]){--ts-track:rgba(128,128,128,.18);--ts-track-radius:999px;--ts-thumb-thickness:8px;--ts-track-thickness:8px;--ts-corner:transparent}
:where([data-tiny-scrollbar-part=layer][data-preset=minimal]){--ts-thumb-thickness:4px;--ts-track-thickness:4px}
:where([data-tiny-scrollbar-part=layer][data-preset=minimal] [data-tiny-scrollbar-part=bar]:is(:hover,:focus-within)){--ts-thumb-thickness:7px}
:where([data-tiny-scrollbar-part=bar],[data-tiny-scrollbar-part=corner]){position:absolute;pointer-events:auto;box-sizing:border-box;touch-action:none;user-select:none}
:where([data-tiny-scrollbar-part=bar]){display:flex;background:var(--ts-bar,transparent);border-radius:var(--ts-bar-radius,0)}
:where([data-tiny-scrollbar-part=bar][data-axis=vertical]){flex-direction:column}
:where([data-tiny-scrollbar-part=track]){position:relative;flex:1;min-height:0;min-width:0}
:where([data-tiny-scrollbar-part=track])::before{content:"";position:absolute;inset:0;margin:auto;pointer-events:none;box-sizing:border-box;background:var(--ts-track);border-radius:var(--ts-track-radius,0);box-shadow:var(--ts-track-shadow,none)}
:where([data-tiny-scrollbar-part=thumb]){position:absolute;box-sizing:border-box;background:var(--ts-thumb);border-radius:var(--ts-radius);box-shadow:var(--ts-thumb-shadow,none);transition:var(--ts-transition,none)}
:where([data-tiny-scrollbar-part=bar][data-axis=vertical] [data-tiny-scrollbar-part=track])::before{width:min(100%,var(--ts-track-thickness,100%))}
:where([data-tiny-scrollbar-part=bar][data-axis=horizontal] [data-tiny-scrollbar-part=track])::before{height:min(100%,var(--ts-track-thickness,100%))}
:where([data-tiny-scrollbar-part=bar][data-axis=vertical] [data-tiny-scrollbar-part=thumb]){width:min(100%,var(--ts-thumb-thickness,100%));left:0;right:0;margin-inline:auto}
:where([data-tiny-scrollbar-part=bar][data-axis=horizontal] [data-tiny-scrollbar-part=thumb]){height:min(100%,var(--ts-thumb-thickness,100%));top:0;bottom:0;margin-block:auto}
:where([data-tiny-scrollbar-part=thumb])::after{content:"";position:absolute;inset:0}
:where([data-tiny-scrollbar-part=bar][data-axis=vertical] [data-tiny-scrollbar-part=thumb])::after{inset-inline:min(0px,calc((var(--ts-hit-width) - 100%) / -2))}
:where([data-tiny-scrollbar-part=bar][data-axis=horizontal] [data-tiny-scrollbar-part=thumb])::after{inset-block:min(0px,calc((var(--ts-hit-width) - 100%) / -2))}
:where([data-tiny-scrollbar-part=thumb]:hover){background:var(--ts-hover,var(--ts-thumb))}
:where([data-tiny-scrollbar-part=thumb][data-dragging]){background:var(--ts-drag,var(--ts-hover,var(--ts-thumb)))}
:where([data-tiny-scrollbar-part=button]){display:grid;place-items:center;box-sizing:border-box;min-height:0;min-width:0;padding:0;border:0;overflow:hidden;border-radius:var(--ts-button-radius,0);background:var(--ts-button-bg);color:var(--ts-button-color);font:10px/1 sans-serif;cursor:inherit}
:where([data-tiny-scrollbar-part=corner]){background:var(--ts-corner)}
[data-tiny-scrollbar-part=layer] [hidden]{display:none!important}
`;

// Use CSS properties so that descendants can inherit and selectively override a theme.
/**
 * @param {HTMLElement} element Layer or axis container.
 * @param {TinyScrollbarTheme} [theme] CSS values keyed by appearance option.
 */
function applyTheme(element, theme) {
  if (!theme) return;
  for (const [name, value] of Object.entries(theme)) {
    if (value === undefined) continue;
    const property = name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
    element.style.setProperty('--ts-' + property, value);
  }
}

/** Resolve per-axis sizing once, before any DOM changes.
 * @param {TinyScrollbarSizing} sizing Shared or merged sizing.
 */
function resolveSizing(sizing) {
  const {
    thumbSize = 'auto',
    minThumb,
    maxThumb,
    thumbThickness,
    trackThickness,
    buttonSize,
    trackInset = 0,
    buttons = true,
  } = sizing;
  for (const n of [minThumb, maxThumb, thumbThickness, trackThickness, buttonSize]) {
    if (n !== undefined && (!Number.isFinite(n) || n <= 0))
      throw new RangeError('Scrollbar sizes must be positive finite numbers');
  }
  if (!Number.isFinite(trackInset) || trackInset < 0) throw new RangeError('Invalid trackInset');
  if (minThumb !== undefined && maxThumb !== undefined && minThumb > maxThumb)
    throw new RangeError('minThumb exceeds maxThumb');
  const percent = /^(?:\d+|\d*\.\d+)%$/.test(String(thumbSize));
  const size = percent ? Number.parseFloat(String(thumbSize)) / 100 : Number(thumbSize);
  if (
    thumbSize !== 'auto' &&
    (!(size > 0) || !Number.isFinite(size) || (percent ? size > 1 : !Number.isFinite(thumbSize)))
  )
    throw new RangeError('Expected auto, positive pixels or a percentage up to 100%');
  return {
    thumbThickness,
    trackThickness,
    buttonSize,
    trackInset,
    buttons,
    /**
     * @param {number} rail Measured length.
     * @param {number} ratio Visible content fraction.
     */
    extent(rail, ratio) {
      if (thumbSize === 'auto') {
        // Round the visible fraction of the usable rail. Keep a pixel of
        // travel when rounding or the preferred minimum would fill it.
        const proportional = Math.round(rail * ratio);
        const available = Math.max(0, rail - 1);
        return Math.min(available, maxThumb ?? Infinity, Math.max(minThumb ?? 17, proportional));
      }
      const requested = percent ? rail * size : size;
      const minimum = minThumb ?? 1;
      // Explicit sizes retain the larger drag allowance on short tracks.
      const limit = Math.max(0, rail - Math.min(8, Math.max(1, rail * 0.1)));
      return Math.min(limit, maxThumb ?? Infinity, Math.max(minimum, requested));
    },
  };
}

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

/**
 * @param {HTMLElement} target Scroll container.
 * @param {HTMLElement} layer Overlay host.
 * @param {TinyScrollbarOptions} options Appearance and behavior.
 * @param {TinyScrollbar} owner Event source.
 * @param {Set<TinyScrollbarControls>} dragging Active controls, including simultaneous pointers.
 * @param {(notify:()=>void)=>void} removing Defer listener failures during teardown.
 * @param {()=>void} activate Mark the current interaction.
 */
function createPanel(target, layer, options, owner, dragging, removing, activate) {
  const doc = target.ownerDocument;
  const win = /** @type {Window & typeof globalThis} */ (doc.defaultView);
  const {
    width = 12,
    height = width,
    side,
    horizontalSide,
    step = 40,
    trackClick = 'page',
    wheelSpeed = 1,
  } = options;
  /** @type {NonNullable<TinyScrollbarOptions['customize']>} */
  const customize = (element, part, axis, target) => {
    options.customize?.(element, part, axis, target);
    owner.emit('part', element, part, axis, target);
  };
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
    const sizing = resolveSizing({ ...options, ...options[axis] });
    const offset = vertical ? 'scrollTop' : 'scrollLeft';
    const coordinate = vertical ? 'clientY' : 'clientX';
    const dimension = vertical ? 'height' : 'width';
    const edge = vertical ? 'top' : 'left';
    const bar = doc.createElement('div');
    setPart(bar, 'bar', options.classNames);
    bar.dataset.axis = axis;
    applyTheme(bar, options[axis]?.theme);
    bar.style.direction = 'ltr';
    if (sizing.thumbThickness !== undefined)
      bar.style.setProperty('--ts-thumb-thickness', sizing.thumbThickness + 'px');
    if (sizing.trackThickness !== undefined)
      bar.style.setProperty('--ts-track-thickness', sizing.trackThickness + 'px');
    const track = doc.createElement('div');
    setPart(track, 'track', options.classNames);
    const thumb = doc.createElement('div');
    setPart(thumb, 'thumb', options.classNames);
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
    const controls = Object.freeze({ target, axis, bar, track, thumb, signal });
    /**
     * @param {number} value Physical position from the left or top.
     * @param {TinyScrollbarMove['source']} source Control producing the request.
     * @param {Event} event Original input.
     */
    const move = (value, source, event) => {
      const request = {
        ...controls,
        previous: position(),
        value,
        max,
        source,
        event,
        cancel: false,
      };
      owner.emit('beforeMove', request);
      if (request.cancel || !Number.isFinite(request.value) || signal.aborted) return;
      activate();
      if (signal.aborted) return;
      target[offset] = Math.max(0, Math.min(max, request.value)) - (rtl ? max : 0);
      owner.emit('move', { ...request, value: position() });
    };
    /** @param {boolean} forward Increasing physical coordinate. */
    function button(forward) {
      const node = doc.createElement('button');
      node.type = 'button';
      const name = forward ? 'increment' : 'decrement';
      setPart(
        node,
        'button',
        options.classNames,
        options.classNames?.[name] ?? defaultClasses[name],
      );
      node.textContent = vertical ? (forward ? '▼' : '▲') : forward ? '▶' : '◀';
      node.setAttribute(
        'aria-label',
        'Scroll ' + (vertical ? (forward ? 'down' : 'up') : forward ? 'right' : 'left'),
      );
      node.setAttribute('aria-controls', id);
      node.addEventListener('click', (e) => move(position() + (forward ? step : -step), name, e), {
        signal,
      });
      if (forward) bar.append(node);
      else bar.prepend(node);
      customize(node, name, axis, target);
      return node;
    }
    const arrows = sizing.buttons ? [button(false), button(true)] : [];
    customize(bar, 'bar', axis, target);
    customize(track, 'track', axis, target);
    customize(thumb, 'thumb', axis, target);
    /** @type {{id:number,start:number,value:number}|null} */
    let drag = null;
    const release = () => {
      if (!drag) return;
      const { id } = drag;
      drag = null;
      delete thumb.dataset.dragging;
      if (thumb.hasPointerCapture(id)) thumb.releasePointerCapture(id);
      dragging.delete(controls);
      removing(() => owner.emit('dragEnd', controls, id));
    };
    thumb.addEventListener(
      'pointerdown',
      (e) => {
        if (drag || e.button !== 0 || !travel) return;
        e.preventDefault();
        activate();
        if (signal.aborted) return;
        thumb.focus({ preventScroll: true });
        thumb.setPointerCapture(e.pointerId);
        thumb.dataset.dragging = '';
        drag = { id: e.pointerId, start: e[coordinate], value: position() };
        dragging.add(controls);
        owner.emit('dragStart', controls, e);
      },
      { signal },
    );
    thumb.addEventListener(
      'pointermove',
      (e) => {
        if (drag?.id === e.pointerId && travel)
          move(drag.value + ((e[coordinate] - drag.start) * max) / travel, 'drag', e);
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
            ((point -
              track.getBoundingClientRect()[edge] -
              (vertical ? track.clientTop : track.clientLeft) -
              rect[dimension] / 2) *
              max) /
              travel,
            'track',
            e,
          );
        else move(position() + (point < rect[edge] ? -page : page), 'track', e);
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
        move(next, 'keyboard', e);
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
          'wheel',
          e,
        );
      },
      { signal, passive: false },
    );

    /**
     * @param {number} x Left position.
     * @param {number} y Top position.
     * @param {number} length Outer length.
     * @param {number} viewport Visible length.
     * @param {number} range Scrollable distance.
     * @param {number} thickness Available cross-axis space.
     * @param {boolean} reversed RTL mode.
     */
    function draw(x, y, length, viewport, range, thickness, reversed) {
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
      const size = Math.min(sizing.buttonSize ?? thickness, length / 4);
      for (const arrow of arrows) arrow.style.flex = '0 0 ' + size + 'px';
      const inset = Math.min(sizing.trackInset, (length - arrows.length * size) / 4);
      track.style[vertical ? 'marginBlock' : 'marginInline'] = inset + 'px';
      const bounds = track.getBoundingClientRect();
      const computed = win.getComputedStyle(track);
      const start = vertical ? computed.borderTopWidth : computed.borderLeftWidth;
      const end = vertical ? computed.borderBottomWidth : computed.borderRightWidth;
      const rail = Math.max(
        0,
        bounds[dimension] - (parseFloat(start) || 0) - (parseFloat(end) || 0),
      );
      const extent = sizing.extent(rail, page / (page + max));
      track.style.setProperty(
        '--ts-hit-width',
        (vertical ? track.clientWidth : track.clientHeight) + 'px',
      );
      travel = Math.max(0, rail - extent);
      const value = Math.min(max, Math.max(0, position()));
      bar.style.setProperty('--ts-progress', (value / max) * 100 + '%');
      thumb.style[dimension] = extent + 'px';
      thumb.style[edge] = (value * travel) / max + 'px';
      thumb.setAttribute('aria-valuemax', String(max));
      thumb.setAttribute('aria-valuenow', String(Math.round(value)));
      if (owner.listenerCount('draw'))
        owner.emit('draw', { ...controls, value, max, page, rail, extent, travel, rtl });
    }
    return {
      controls,
      draw,
      release,
      destroy() {
        release();
        controller.abort();
        bar.remove();
        removing(() => owner.emit('axisRemove', controls));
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
  let disposed = false;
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
    if (dy && !v) {
      v = createBar('vertical');
      if (disposed) return v.destroy();
      owner.emit('axisCreate', v.controls);
    } else if (!dy && v) {
      const removed = v;
      v = undefined;
      removed.destroy();
    }
    if (disposed) return;
    if (dx && !h) {
      h = createBar('horizontal');
      if (disposed) return h.destroy();
      owner.emit('axisCreate', h.controls);
    } else if (!dx && h) {
      const removed = h;
      h = undefined;
      removed.destroy();
    }
    if (disposed) return;
    const left = side === 'left',
      top = horizontalSide === 'top';
    const vw = Math.min(width, dx ? w / 2 : w),
      hh = Math.min(height, dy ? b / 2 : b);
    const vx = left ? x : x + w - vw,
      hy = top ? y : y + b - hh;
    v?.draw(vx, y + (dx && top ? hh : 0), b - (dx ? hh : 0), b, dy, vw, false);
    if (disposed) return;
    h?.draw(x + (dy && left ? vw : 0), hy, w - (dy ? vw : 0), w, dx, hh, style.direction === 'rtl');
    if (disposed) return;
    if (!dx || !dy) {
      corner?.remove();
      corner = undefined;
      return;
    }
    if (!corner) {
      corner = doc.createElement('div');
      setPart(corner, 'corner', options.classNames);
      layer.append(corner);
      customize(corner, 'corner', null, target);
    }
    Object.assign(corner.style, {
      left: vx + 'px',
      top: hy + 'px',
      width: vw + 'px',
      height: hh + 'px',
    });
  }
  return {
    render,
    setHidden(/** @type {boolean} */ hidden) {
      layer.hidden = hidden;
    },
    release,
    destroy() {
      disposed = true;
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
export default class TinyScrollbar extends ScrollbarEmitter {
  /** @type {Set<TinyScrollbarControls>} */
  #dragging = new Set();
  #destroyed = false;
  /** @type {Document|HTMLElement|undefined} */
  #root;
  #order = ++sequence;
  #installation = Symbol();
  #strict = true;
  /** @type {TinyScrollbarCondition|undefined} */
  #condition;

  /**
   * Create and mount one instance per rule. Later matches take precedence per element.
   * @param {readonly TinyScrollbarRule[]} rules Rules from lowest to highest priority.
   * @param {Document|HTMLElement} [root] Shared root, defaults to the current document.
   * @param {TinyScrollbarGroupOptions} [settings] Conflict handling across installations.
   * @returns {TinyScrollbarGroup} Instances and group lifecycle controls.
   * @throws {Error} A matching element already belongs to a different installation in strict mode.
   * @since — v1.31.0
   */
  static create(rules, root = globalThis.document, settings = {}) {
    const { strict = true } = settings;
    if (strict !== true && strict !== false) throw new TypeError('strict must be a boolean');
    const installation = Symbol();

    const instances = Object.freeze(
      rules.map((rule) => {
        if (Object.hasOwn(Object(rule.options), 'root'))
          throw new TypeError('Set root on the rule, not its options');
        const instance = new TinyScrollbar(rule.options);
        instance.#installation = installation;
        instance.#strict = strict;
        instance.#condition = rule.when;
        return instance;
      }),
    );
    const destroy = () => {
      const errors = [];
      for (const instance of instances) {
        try {
          instance.destroy();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, 'TinyScrollbar group cleanup failed');
    };
    try {
      // Mount winners first so lower priority matches do not build temporary panels.
      for (let i = instances.length - 1; i >= 0; i--) instances[i].mount(rules[i].root ?? root);
    } catch (error) {
      destroy();
      throw error;
    }
    return {
      instances,
      destroy,
      refresh() {
        for (const instance of instances) if (!instance.destroyed) instance.refresh();
      },
    };
  }

  /**
   * Return the current owner, including when its controls are temporarily hidden.
   * @param {HTMLElement} element Exact scroll target.
   * @returns {TinyScrollbar|null} Highest-priority matching mounted instance.
   * @since — v1.31.0
   */
  static ownerOf(element) {
    return claims.get(element)?.[0]?.owner ?? null;
  }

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
   * Configure the overlay. Supplying a root installs it immediately.
   * @throws {Error} The supplied scope contains an already managed scroll target.
   * @param {TinyScrollbarOptions|TinyScrollbarPreset} [input] Options or a preset name.
   */
  constructor(input = {}) {
    super();
    /** @type {TinyScrollbarOptions} */
    const supplied =
      input === 'classic' || input === 'minimal' || input === 'simple' ? { preset: input } : input;
    if (!isValidObj(supplied)) throw new TypeError('Expected scrollbar options or a preset name');
    const { root, on, ...configuration } = supplied;
    const preset = supplied.preset ?? 'classic';
    if (!['classic', 'simple', 'minimal'].includes(preset))
      throw new RangeError('Unknown scrollbar preset');
    const options = {
      ...configuration,
      preset,
      buttons: supplied.buttons ?? preset === 'classic',
      trackInset: supplied.trackInset ?? (preset === 'classic' ? 0 : 2),
    };
    const {
      width = 12,
      height = width,
      step = 40,
      wheelSpeed = 1,
      side = 'right',
      horizontalSide = 'bottom',
      trackClick = 'page',
      zIndex = 'auto',
    } = options;
    if (![width, height, step, wheelSpeed].every((n) => Number.isFinite(n) && n > 0))
      throw new RangeError('Sizes, step and wheelSpeed must be positive finite numbers');
    if (!['left', 'right'].includes(side) || !['top', 'bottom'].includes(horizontalSide))
      throw new RangeError('Invalid scrollbar side');
    if (!['page', 'jump', 'none'].includes(trackClick)) throw new RangeError('Invalid trackClick');
    if (zIndex !== 'auto' && !Number.isSafeInteger(zIndex))
      throw new RangeError('Expected auto or an integer zIndex');
    resolveSizing(options);
    for (const axis of [options.vertical, options.horizontal])
      if (axis) resolveSizing({ ...options, ...axis });
    if (options.classNames !== undefined) {
      if (!isValidObj(options.classNames)) throw new TypeError('Expected a classNames object');
      for (const [key, value] of Object.entries(options.classNames)) {
        if (!Object.hasOwn(defaultClasses, key) || String(value) !== value)
          throw new TypeError('Invalid scrollbar classNames entry: ' + key);
      }
    }
    this.#options = {
      ...options,
      classNames: { ...options.classNames },
      theme: { ...options.theme },
      vertical: { ...options.vertical, theme: { ...options.vertical?.theme } },
      horizontal: { ...options.horizontal, theme: { ...options.horizontal?.theme } },
    };
    if (on) {
      for (const name of /** @type {(keyof TinyScrollbarEvents)[]} */ (Object.keys(on))) {
        const listener = on[name];
        if (listener !== undefined) this.on(name, listener);
      }
    }
    if (root !== undefined) this.mount(root);
  }

  /**
   * @returns {boolean} Whether this instance has been permanently disposed.
   * @since — v1.31.0
   */
  get destroyed() {
    return this.#destroyed;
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
    checkDestroy(this.#destroyed);
    return this.#active;
  }

  /**
   * Subscribe to scroll events from one panel or viewport. Use the native
   * event target while this instance does not own the panel.
   * @param {Element|Window} target Native event target.
   * @param {(event:Event)=>void} listener Receives the original scroll event.
   * @returns {()=>void} Remove the subscription and any fallback listener.
   * @since — v1.31.0
   */
  watchScroll(target, listener) {
    checkDestroy(this.#destroyed);
    const element = scrollElement(target);
    /** @param {Event} event Original native fallback event. */
    const fallback = (event) => listener.call(target, event);
    const native = () => target.addEventListener('scroll', fallback, { passive: true });
    const release = () => target.removeEventListener('scroll', fallback);
    /** @type {TinyScrollbarEvents['scroll']} */
    const scroll = (panel, event) => {
      if (panel === element) listener.call(target, event);
    };
    /** @type {TinyScrollbarEvents['attach']} */
    const attach = (panel) => {
      if (panel === element) release();
    };
    /** @type {TinyScrollbarEvents['detach']} */
    const detach = (panel) => {
      if (panel === element) native();
    };
    if (TinyScrollbar.ownerOf(/** @type {HTMLElement} */ (element)) !== this) native();
    this.on('scroll', scroll).on('attach', attach).on('detach', detach);
    return () => {
      release();
      this.off('scroll', scroll).off('attach', attach).off('detach', detach);
    };
  }

  /**
   * Observe the first thumb press and last release for one scroll container.
   * Subscribing during a drag immediately reports the active state.
   * @param {Element|Window} target Container or viewport to monitor.
   * @param {(active:boolean)=>void} listener Called on drag state transitions.
   * @returns {()=>void} Unsubscribe without unmounting the scrollbar.
   * @since — v1.31.0
   */
  watchDrag(target, listener) {
    checkDestroy(this.#destroyed);
    const element = scrollElement(target);
    const axes = new Set(
      [...this.#dragging]
        .filter((control) => control.target === element)
        .map((control) => control.axis),
    );
    if (axes.size) listener(true);
    /** @type {TinyScrollbarEvents['dragStart']} */
    const start = (control) => {
      if (control.target !== element || axes.has(control.axis)) return;
      axes.add(control.axis);
      if (axes.size === 1) listener(true);
    };
    /** @type {TinyScrollbarEvents['dragEnd']} */
    const end = (control) => {
      if (control.target === element && axes.delete(control.axis) && !axes.size) listener(false);
    };
    this.on('dragStart', start).on('dragEnd', end);
    return () => {
      this.off('dragStart', start).off('dragEnd', end);
    };
  }

  /**
   * Listen within a root, including its descendants. Safe to call during server rendering.
   * @param {Document|HTMLElement} [root] Defaults to the current document.
   * @returns {this} This instance.
   * @throws {Error} A matching element already has a different installation in strict mode.
   * @since — v1.31.0
   */
  mount(root = globalThis.document) {
    checkDestroy(this.#destroyed);
    const doc = root?.ownerDocument ?? /** @type {Document} */ (root);
    const win = doc?.defaultView;
    if (!win || !doc.body) return this;
    const options = this.#options;
    const scope = /** @type {HTMLElement} */ (
      root === doc ? (doc.scrollingElement ?? doc.documentElement) : root
    );
    if (options.nested !== false && options.selector !== undefined)
      scope.querySelector(options.selector);
    const matches =
      this.#condition === undefined ? undefined : compileCondition(this.#condition, scope);
    // Rules in one group compete by creation order. Independent installations
    // never take over each other's targets, including during live DOM updates.
    let installing = true;
    /** @param {HTMLElement} el Eligible target. */
    const available = (el) => {
      const owner = TinyScrollbar.ownerOf(el);
      if (!owner || owner.#installation === this.#installation) return true;
      this.emit('conflict', el, owner, installing && this.#strict);
      if (installing && this.#strict) {
        const target = el.id ? '#' + el.id : el.localName;
        throw new Error('TinyScrollbar is already installed on ' + target, { cause: el });
      }
      return false;
    };
    const marker = 'data-tiny-scrollbar-' + ++sequence;
    const layer = doc.createElement('div');
    setPart(layer, 'layer', options.classNames, options.className);
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    const automatic = options.zIndex === undefined || options.zIndex === 'auto';
    layer.style.zIndex = String(options.zIndex ?? 'auto');
    layer.dataset.preset = options.preset;
    if (options.background) {
      layer.style.setProperty('--ts-bar', options.background);
      layer.style.setProperty('--ts-corner', options.background);
    }
    applyTheme(layer, options.theme);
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
      this.emit('refresh');
    };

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
            return !element?.closest('[data-tiny-scrollbar-part=layer]');
          })
        )
          refresh();
      });
    /** @type {Set<HTMLElement>} */
    // A throwing plugin must not strand another panel, marker or ownership claim.
    /** @type {unknown[]|undefined} */
    let failures;
    /** @param {()=>void} notify Listener dispatch. */
    const removing = (notify) => {
      try {
        notify();
      } catch (error) {
        if (!failures) throw error;
        failures.push(error);
      }
    };
    /** @param {HTMLElement|null} target Current interaction target. */
    const activate = (target) => {
      const previous = this.#active;
      if (previous === target) return;
      this.#active = target;
      removing(() => this.emit('activeChange', target, previous));
    };
    const matched = new Set();
    /** @param {HTMLElement} el Exclusive owner target. */
    const attach = (el) => {
      const host = doc.createElement('div');
      setPart(host, 'panel', options.classNames);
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
        const level = topLayer || (style.position === 'static' && !item) ? 'auto' : style.zIndex;
        wrapper.style.zIndex = level;
        wrapper.style.order = item ? style.order : '';
      };
      /** @type {ReturnType<typeof createPanel>} */
      let panel;
      try {
        panel = createPanel(el, host, options, this, this.#dragging, removing, () => activate(el));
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
      this.emit('attach', el, host);
    };
    /** @type {ScrollbarClaim} */
    const claim = {
      owner: this,
      order: this.#order,
      suspend: (el) => {
        const panel = panels.get(el);
        if (!panel) return;
        panels.delete(el);
        panel.destroy();
        if (this.#active === el) activate(null);
        removing(() => this.emit('detach', el));
      },
      resume(el) {
        const inScope =
          el === scope ||
          (scope.contains(el) &&
            (options.selector === undefined ||
              Array.from(scope.querySelectorAll(options.selector)).includes(el)));
        if (!signal.aborted && el.isConnected && inScope) {
          const { dx, dy } = ranges(el, win.getComputedStyle(el));
          if ((dx || dy) && accepts(el, dx, dy)) {
            attach(el);
            if (!layer.hidden) panels.get(el)?.render();
            return true;
          }
        }
        matched.delete(el);
        return false;
      },
    };
    /**
     * @param {HTMLElement} el Candidate.
     * @param {number} dx Horizontal range.
     * @param {number} dy Vertical range.
     */
    const accepts = (el, dx, dy) => {
      if (el !== scope && options.filter && !options.filter(el)) return false;
      return !matches || matches(el, { root: scope, dx, dy });
    };
    const discover = () => {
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

        watch.add(el);
        // A fixed-size viewport can start overflowing when only its contents resize.
        for (const child of el.children) {
          if (
            !child.hasAttribute('data-tiny-scrollbar-part') &&
            child.namespaceURI === 'http://www.w3.org/1999/xhtml'
          )
            watch.add(/** @type {HTMLElement} */ (child));
        }
        if ((dx || dy) && accepts(el, dx, dy) && available(el)) targets.add(el);
      };
      inspect(scope);
      if (options.nested !== false) {
        for (const el of scope.querySelectorAll(options.selector ?? '*')) {
          if (
            el.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
            el.closest('[data-tiny-scrollbar-part=layer]')
          )
            continue;
          inspect(/** @type {HTMLElement} */ (el));
        }
      }
      return { targets, watch };
    };
    // Validate the whole scope before replacing an existing mount or writing to the DOM.
    const initial = discover();
    this.unmount();
    checkDestroy(this.#destroyed);
    this.#root = root;
    doc.head.append(stylesheet);
    doc.body.append(layer);
    this.#refresh = refresh;
    /** @param {ReturnType<typeof discover>} selection Eligible targets and resize dependencies. */
    const scan = ({ targets, watch }) => {
      if (this.listenerCount('scan')) this.emit('scan', [...targets]);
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
      for (const el of matched) {
        if (targets.has(el)) continue;
        matched.delete(el);
        unregister(el, claim);
      }
      for (const el of targets) {
        if (signal.aborted) return;
        if (!matched.has(el)) {
          if (!available(el)) continue;
          matched.add(el);
          register(el, claim);
        }
        if (claims.get(el)?.[0] === claim && !panels.has(el)) attach(el);
      }
    };
    function render() {
      frame = 0;
      if (dirty) scan(discover());
      if (!layer.hidden) for (const panel of panels.values()) panel.render();
    }
    const release = () => {
      for (const panel of panels.values()) panel.release();
    };
    this.#hide = () => {
      if (layer.hidden) return;
      layer.hidden = true;
      release();
      for (const panel of panels.values()) panel.setHidden(true);
      activate(null);
      this.emit('hide');
    };
    this.#show = () => {
      if (!layer.hidden) return;
      layer.hidden = false;
      for (const panel of panels.values()) panel.setHidden(false);
      schedule();
      this.emit('show');
    };
    doc.addEventListener(
      'pointermove',
      (e) => {
        if (layer.hidden) this.show();
        const node = /** @type {HTMLElement} */ (e.target);
        if (node.closest?.('[data-tiny-scrollbar-part=layer]')) return;
        let next = null;
        for (let el = /** @type {HTMLElement|null} */ (node); el; el = el.parentElement) {
          if (
            panels.has(el) &&
            (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
          ) {
            next = el;
            break;
          }
        }
        activate(next);
      },
      { capture: true, signal },
    );
    doc.addEventListener(
      'scroll',
      (event) => {
        schedule();
        const target = event.target === doc ? doc.scrollingElement : event.target;
        if (target && panels.has(/** @type {HTMLElement} */ (target)))
          this.emit('scroll', /** @type {HTMLElement} */ (target), event);
      },
      { capture: true, passive: true, signal },
    );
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
      failures = [];
      controller.abort();
      win.cancelAnimationFrame(frame);
      mutations?.disconnect();
      resize?.disconnect();
      for (const el of matched) unregister(el, claim);
      matched.clear();

      stylesheet.remove();
      layer.remove();
      activate(null);
      removing(() => this.emit('unmount', root));
      if (failures.length) throw new AggregateError(failures, 'TinyScrollbar cleanup failed');
    };
    try {
      this.emit('mount', root, layer, signal);
      if (signal.aborted) return this;
      scan(initial);
      render();
      installing = false;
    } catch (error) {
      if (!this.#destroyed) this.unmount();
      throw error;
    }
    return this;
  }

  /**
   * @returns {void} Recheck panels and geometry on the next animation frame.
   * @since — v1.31.0
   */
  refresh() {
    checkDestroy(this.#destroyed);
    this.#refresh?.();
  }

  /**
   * @returns {void} Reveal the custom controls after hide().
   * @since — v1.31.0
   */
  show() {
    checkDestroy(this.#destroyed);
    this.#show?.();
  }
  /**
   * @returns {void} Hide the overlay until the next pointer movement.
   * @since — v1.31.0
   */
  hide() {
    checkDestroy(this.#destroyed);
    this.#hide?.();
  }

  /**
   * Release the current installation and keep subscriptions for a later mount.
   * @returns {void}
   * @since — v1.31.0
   */
  unmount() {
    checkDestroy(this.#destroyed);
    this.#release();
  }

  /**
   * @returns {void} Permanently dispose this instance. Safe to call repeatedly.
   * @since — v1.31.0
   */
  destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;
    const root = this.#root;
    try {
      try {
        this.#release();
      } finally {
        this.emit('destroy', root);
      }
    } finally {
      this.removeAllListeners();
    }
  }

  /**
   * @since — v1.31.0
   */
  #release() {
    this.#root = undefined;
    const cleanup = this.#cleanup;
    this.#cleanup = undefined;
    this.#hide = undefined;
    this.#show = undefined;
    this.#refresh = undefined;
    cleanup?.();
  }
}
