# TinyScrollbar

> 🏷️ **Since v1.31.0**

TinyScrollbar replaces the visible native controls on both axes. Each scrollable panel gets independent controls as soon as it overflows. Content stays in its original container, so native touch scrolling, focus navigation and scrollIntoView still work.

```js
import TinyScrollbar from 'tiny-essentials/libs/html/scroll/TinyScrollbar';

const bars = new TinyScrollbar('minimal').mount();
```

## EventEmitter plugins

Each instance extends EventEmitter from `events`. Its listener contract is `ICustomEventEmitter<TinyScrollbarEvents>` from the shared `jsdoc/EventEmitter` types. Import `TinyScrollbarEvents`, `TinyScrollbarControls`, `TinyScrollbarMove` and `TinyScrollbarLayout` as types from the scrollbar subpath. For direct browser ESM, map `events` to a browser-compatible module before importing TinyScrollbar. The playground uses `https://esm.sh/events@3.3.0`. The standalone webpack bundle includes its browser implementation.

Register listeners through the constructor's `on` option to catch initial events with `root` or `TinyScrollbar.create()`. Each rule accepts its own `options.on`. For reusable plugins, call `on`, `once` or `prependListener` before mounting. Keep the instance separately because the typed listener methods return the emitter interface.

```js
function snapToRows(bar, rowHeight) {
  const snap = (request) => {
    if (request.axis !== 'vertical' || request.source !== 'wheel') return;
    const direction = Math.sign(request.value - request.previous);
    request.value = (Math.round(request.previous / rowHeight) + direction) * rowHeight;
  };
  bar.on('beforeMove', snap);
  return () => bar.off('beforeMove', snap);
}

const bar = new TinyScrollbar({
  on: {
    axisCreate({ thumb, signal }) {
      thumb.addEventListener('focus', () => thumb.classList.add('visited'), { signal });
    },
    draw({ thumb, value, max }) {
      thumb.title = Math.round((100 * value) / max) + '%';
    },
  },
});
const uninstall = snapToRows(bar, 36);
bar.mount(document.querySelector('#files'));

// During teardown
uninstall();
bar.destroy();
```

| Event                      | Listener arguments                                              | When it runs                                                                                               |
| -------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `mount`                    | `root, layer, signal`                                           | After validation and layer creation, before the first scan is applied                                      |
| `refresh`                  | none                                                            | A manual request or observer schedules discovery. Multiple requests can share a scan                       |
| `scan`                     | `targets`                                                       | A snapshot of eligible matches before ownership changes                                                    |
| `conflict`                 | `target, owner, strict`                                         | Another installation owns the element. Initial strict conflicts throw after notification                   |
| `attach`, `detach`         | `target, panel` on attach, `target` on detach                   | A panel gains or loses controls, including rule handoffs                                                   |
| `part`                     | `element, part, axis, target`                                   | Immediately after the existing `customize` callback. The corner has a null axis                            |
| `axisCreate`, `axisRemove` | `controls`                                                      | A vertical or horizontal bar is built or removed                                                           |
| `draw`                     | `layout`                                                        | A visible axis is painted. Includes controls, `value`, `max`, `page`, `rail`, `extent`, `travel` and `rtl` |
| `activeChange`             | `target, previous`                                              | Pointer or control activity changes the active element. Either element can be null                         |
| `dragStart`, `dragEnd`     | `controls, pointerEvent` at start, `controls, pointerId` at end | Capture begins or ends, including cancellation, blur and teardown                                          |
| `beforeMove`, `move`       | `request` before the write, `result` afterwards                 | A button, key, wheel, track or drag requests a new position                                                |
| `scroll`                   | `target, event`                                                 | Native scroll on an owned element, including touch and script changes                                      |
| `hide`, `show`             | none                                                            | Visibility actually changes, including automatic show on pointer movement                                  |
| `unmount`                  | `root`                                                          | The current mount is released, including during remount                                                    |
| `destroy`                  | `root` if mounted                                               | Final disposal before removing emitter listeners                                                           |

Controls expose `target`, `axis`, `bar`, `track`, `thumb` and an axis-specific `signal`. Use that signal for DOM listeners tied to a single axis. Use the mount signal for listeners that survive changes in overflow. Calling `unmount()` aborts mount signals and keeps emitter subscriptions for reuse. Calling `destroy()` permanently disposes the instance. Unsubscribe plugin handlers with `off` when retiring the plugin. Teardown collects listener failures and throws an `AggregateError` after releasing resources.

Movement payloads add `source` (`increment`, `decrement`, `keyboard`, `wheel`, `track` or `drag`), the original `event`, `previous`, `value`, `max` and `cancel`. In a synchronous `beforeMove` listener, set `cancel = true` to skip the write or assign a finite `value` in pixels. Positions run from the physical top or left, including RTL. TinyScrollbar clamps the final request and reads back the position for `move`. The native `scroll` event can arrive later or be coalesced. External changes bypass `beforeMove`. Keep `draw` handlers lightweight and avoid triggering unconditional refreshes from scan or paint listeners.

## Sharing a scrollbar with scroll observers

Pass one instance to [TinySmartScroller](./TinySmartScroller.md) and [TinyAfterScrollWatcher](./TinyAfterScrollWatcher.md) to coordinate automatic positioning and inactivity detection with thumb drags.

```js
import TinySmartScroller from 'tiny-essentials/libs/html/scroll/TinySmartScroller';
import TinyAfterScrollWatcher from 'tiny-essentials/libs/html/scroll/TinyAfterScrollWatcher';

const panel = document.querySelector('#feed');
const scrollbar = new TinyScrollbar({ root: panel, nested: false });
const smart = new TinySmartScroller(panel, { scrollbar });
const watcher = new TinyAfterScrollWatcher(panel, { scrollbar, inactivityTime: 150 });
watcher.onStop(() => console.log('Reading position', panel.scrollTop));

const unsubscribe = scrollbar.watchDrag(panel, (active) => {
  panel.classList.toggle('dragging', active);
});

// When the view closes
unsubscribe();
watcher.destroy();
smart.destroy();
scrollbar.destroy();
```

`watchDrag(target, listener)` accepts an element or window. It reports `true` when the first thumb is captured and `false` when the last thumb is released, including cancellation or unmount. Joining during a drag immediately reports `true`. The returned function stops the subscription. For a viewport use `window` with a scrollbar mounted on `document`.

Both observers use `scrollbar.watchScroll(target, listener)`. While the instance owns the target, its `scroll` event supplies the original Event to the watcher and triggers the scroller's normal debounced calculation. The target element remains the source of position and size measurements. For example, `smart.scrollToTop()` updates the element and the thumb follows it. A movement request alone does not count as a scroll.

The subscription switches to a native listener when the target is released and back to the emitter when reacquired. Call the returned unsubscribe function to remove both paths. After final scrollbar disposal, a surviving observer continues using native scroll until that observer is destroyed.

Both observers borrow the instance. The caller mounts and destroys it. Subscriptions survive remounts and are scoped to the exact target. For rule groups pass the instance that manages that target. Native scroll notifications remain available even while the scrollbar is unmounted.

## Custom CSS class names

Use `classNames` to replace any generated class independently. Omitted names keep their defaults. Multiple space-separated classes are allowed. An empty string removes that part's class. The optional `className` still adds theme classes to the layer.

```js
const scrollbar = new TinyScrollbar({
  root: document.querySelector('#feed'),
  className: 'ocean',
  classNames: {
    layer: 'feed-layer',
    panel: 'feed-panel',
    bar: 'feed-bar',
    track: 'feed-track',
    thumb: 'feed-thumb',
    button: 'feed-button',
    decrement: 'feed-back',
    increment: 'feed-next',
    corner: 'feed-corner',
  },
});
```

The forward button receives both `feed-button` and `feed-next`. Geometry, pointer handling, discovery and integration with TinySmartScroller use internal attributes independently of these names. Keep `data-tiny-scrollbar-part` intact when customizing the generated DOM.

## Choose a starting style

| Preset    | Appearance                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------- |
| `classic` | Default for `new TinyScrollbar()`. Full-width thumb, transparent track and directional buttons. |
| `simple`  | Rounded 8 px thumb and subtle rail, no arrows.                                                  |
| `minimal` | Transparent rail and 4 px thumb that grows to 7 px on hover or keyboard focus. No arrows.       |

Simple and minimal keep the 12 px interaction area and add 2 px of space at each end. An explicit thumbThickness keeps the chosen thickness on hover.

For a single accent color, pass a preset with a color override.

```js
new TinyScrollbar({ preset: 'simple', thumbColor: '#6355ce' }).mount();
```

### Backgrounds for every preset

Use `background` with `classic`, `simple` or `minimal` to paint the entire bar and the shared corner. The track sits above this background. Set it to transparent to show the base through the rail.

```js
new TinyScrollbar({
  preset: 'minimal',
  background: 'linear-gradient(135deg, #232342, #12444b)',
  thumbColor: '#b8f6ee',
  theme: { track: 'transparent', corner: '#12444b' },
  horizontal: { theme: { bar: '#232342' } },
}).mount();
```

Use `theme.bar`, `theme.track`, `theme.buttonBg` and `theme.corner` for independent CSS backgrounds, including colors, gradients and images. Shared theme values override the background shortcut. Axis themes take precedence on their own bar. Enable `buttons: true` to see button backgrounds on simple and minimal. The corner appears only when both axes scroll.

The playground keeps separate settings for each style until reload. Choose a part, pick a color or enter CSS. Restore default clears just the selected part.

### Per-axis themes

For independent axis styling, share a theme and override only the differences. Each theme key sets a CSS custom property, for example `thumbShadow` sets `--ts-thumb-shadow`.

```js
const theme = {
  thumb: 'linear-gradient(#5eead4, #0f766e)',
  hover: '#14b8a6',
  drag: '#0d9488',
  thumbShadow: '0 1px 4px #0003',
  radius: '6px',
};

new TinyScrollbar({
  preset: 'simple',
  theme,
  vertical: { buttons: true, thumbThickness: 10 },
  horizontal: { thumbSize: '20%', theme: { thumb: '#6366f1', hover: '#818cf8' } },
}).mount();
```

Theme values are CSS strings. Available keys are `bar`, `barRadius`, `track`, `trackRadius`, `trackShadow`, `thumb`, `radius`, `thumbShadow`, `hover`, `drag`, `transition`, `buttonBg`, `buttonColor`, `buttonRadius` and `corner`. The shared corner uses the layer theme. The shared thumbColor and trackColor shortcuts override the matching shared theme values. Per-axis themes override inherited values. Use className for external CSS or customize for individual elements.

```js
const bars = new TinyScrollbar({
  className: 'ocean',
  width: 16,
  height: 12,
  step: 48,
  trackClick: 'jump',
  customize(element, part, axis, target) {
    if (part === 'thumb') element.title = target.getAttribute('aria-label') || axis;
    if (part === 'increment') element.textContent = axis === 'vertical' ? '↓' : '→';
  },
}).mount();
```

## Automatic discovery and scope

The default watches the page and all scrollable descendants, including panels inserted later.

```js
const bars = new TinyScrollbar().mount();
```

To manage only one element, disable descendant discovery.

```js
const panel = document.querySelector('#results');
if (panel) new TinyScrollbar({ nested: false }).mount(panel);
```

Use `new TinyScrollbar().mount(panel)` for the entire subtree. To narrow discovery, use a CSS selector, a predicate or both.

```js
const parent = document.querySelector('#workspace');
if (parent) {
  new TinyScrollbar({
    selector: '.list, [data-scroll]',
    filter: (element) => !element.closest('[data-native]'),
  }).mount(parent);
}
```

The root is always eligible. Both filters apply only to descendants. A rejected element does not exclude its children. Use `closest()` as above to exclude a branch. Keep predicates free of side effects. Call `refresh()` when a predicate depends on external state.

DOM changes, resizing, input and resource loads trigger checks on the next animation frame. Only overflowing axes get controls. When the last axis stops overflowing or a target leaves the scope, TinyScrollbar removes its panel and restores native styling. The same target can qualify again later.

## Strict installation and rule groups

Each scrollable element has one owner for both axes. An independent installation cannot replace that owner. Passing `root` to the constructor installs immediately. Without it the same check runs when you call `mount(root)`. An existing owner causes a synchronous error whose `cause` is the conflicting element. A rejected remount leaves the instance's previous scope intact.

```js
const panel = document.querySelector('#results');
if (panel) {
  const local = new TinyScrollbar({ root: panel, preset: 'minimal', nested: false });
  // A second new TinyScrollbar({ root: panel }) would throw.
  const rest = TinyScrollbar.create([{ options: 'simple' }], document, { strict: false });
  // The local instance keeps the panel. The group manages other free targets.
  console.log(TinyScrollbar.ownerOf(panel) === local);
}
```

Use `TinyScrollbar.create(rules, root = document, { strict = true } = {})` to mount a group. Strict mode rolls back the new group if a matching target is already managed by another installation. With `strict: false`, the group skips occupied elements and continues scanning their descendants. Later automatic scans leave occupied elements alone in both modes. A released element can be discovered again on a subsequent scan.

Rules in a single group form one installation. Within it, the most recently declared matching rule wins. Put broad rules first and exceptions last. Each rule creates a distinct instance. A winning rule supplies the entire configuration. To share settings, reuse an options object or theme.

```js
const group = TinyScrollbar.create([
  { options: 'simple' },
  {
    when: {
      all: [
        { selector: '.workspace .pane' },
        { any: [{ selector: '[data-compact]' }, { test: (el, { dy }) => dy > 600 }] },
      ],
      not: { test: (el) => Boolean(el.closest('[data-skip-compact]')) },
    },
    options: { preset: 'minimal', thumbColor: '#7155df' },
  },
  {
    when: { selector: '.timeline', test: (el, { dx }) => dx > 0 },
    options: { horizontal: { thumbThickness: 10 }, buttons: false },
  },
]);
```

- Each rule can set its own `root`, `options` and `when`. Without `when`, all otherwise eligible targets match. Unlike the descendant-only `options.filter` and `options.selector`, `when` also tests the root itself.
- Conditions combine their fields with AND. Nest `all`, `any` and `not` as needed. The CSS selector is matched on the element. Synchronous predicates receive the element and a context containing the effective root and horizontal and vertical scroll ranges in CSS pixels (`dx` and `dy`). Use pure predicates that do not depend on generated controls or IDs.
- `group.instances` is a read-only array in declaration order. Call `group.refresh()` after changing external state used by a predicate. DOM and size changes are detected automatically. `group.destroy()` releases all rules. A failed initial installation rolls back the group.
- `TinyScrollbar.ownerOf(element)` returns the exact owner or null. `hide()` keeps its priority. Destroying an instance or losing a match restores the next eligible rule in that group. A rejected rule never vetoes a lower-priority match.
- Each instance observes its own scope. Use narrower roots for large pages. Load one copy of the module so the instances share the same registry.

## Stacking order

By default, `zIndex: 'auto'` places each panel's fixed layer immediately after its target in the same parent. This preserves ancestor stacking contexts and DOM order for equal levels. A positioned panel with `z-index: 5` gets controls at level 5, so a modal at level 6 in the same context covers both. Static elements use auto unless they are flex or grid items. The page layer lives under the body. Scrollable dialogs and popovers host their own controls.

Changes to classes, inline styles and parentage trigger a new check. Use `refresh()` after changing CSS rules through the CSSOM. The extra sibling can affect structural selectors such as `:last-child` and `+`. For a single body layer with an explicit stacking level, use `new TinyScrollbar({ zIndex: 100 }).mount()`. This override cannot paint above a browser top-layer dialog.

## Automatic thumb length

All presets default to `thumbSize: 'auto'` on both axes. To restore automatic sizing on just one axis, override the shared setting.

```js
new TinyScrollbar({
  thumbSize: 48,
  vertical: { thumbSize: 'auto' },
}).mount();
```

The thumb length is the usable track length multiplied by the visible fraction of the content, rounded to the nearest CSS pixel. A 200 px viewport over 800 px of content uses 41 px of a 164 px track. Content and viewport changes recalculate the result. Buttons, insets, borders and the shared corner reduce the usable track.

The default minimum of 17 px matches the Chromium configuration tested on Linux. Native minimums and track decorations vary by browser and platform. Set `minThumb` or `maxThumb` to tune the limits. TinyScrollbar keeps at least one pixel of travel on tracks longer than one pixel. The playground's Custom style includes an automatic length toggle for both axes.

## Sizing a thumb independently of its track

```js
const bars = new TinyScrollbar({
  className: 'ribbon',
  width: 24,
  height: 18,
  trackThickness: 4,
  thumbThickness: 12,
  trackInset: 6,
  vertical: { thumbSize: 48, buttonSize: 18 },
  horizontal: { thumbSize: '25%', maxThumb: 100, buttons: false },
}).mount();
```

The vertical bar reserves a 24 px hit area. Its centered thumb is 12 px wide and 48 px long on a 4 px rail. A pointer near the edge can still grab the thumb. The horizontal thumb uses one quarter of the measured rail up to 100 px.

Shared sizes apply to both axes. Override any sizing option inside `vertical` or `horizontal`, including `buttons` and `buttonSize`. Use positive CSS pixel numbers for sizes. Only `thumbSize` also accepts `'auto'` and percentage strings above 0% through 100%.

- Auto length follows the visible fraction of the content. Fixed and percentage lengths ignore the content ratio. Explicit minimum and maximum values apply to all modes.
- Buttons and end insets are capped to keep space for the rail. After those deductions and the track borders, the thumb shrinks as needed to leave drag travel. The requested length returns when the rail grows.
- Thickness is independent of length and capped at the available cross-axis space. The horizontal and vertical bars reserve a shared corner.
- Use sizing options for geometry. Direct CSS overrides of thumb length, margins or transforms can desynchronize dragging. Use backgrounds, inset shadows and gradients for decoration.

```css
.ribbon {
  --ts-bar: #101320;
  --ts-track-radius: 999px;
  --ts-thumb: linear-gradient(#95eddb, #3d9eaa);
  --ts-thumb-shadow: 0 1px 4px #0006;
  --ts-button-radius: 50%;
  --ts-transition: box-shadow 120ms ease;
}
.ribbon [data-axis='vertical'] {
  --ts-track: linear-gradient(to bottom, #51afae var(--ts-progress), #30384e var(--ts-progress));
}
.ribbon .tiny-scrollbar__thumb:hover {
  --ts-thumb-shadow: 0 0 8px #95eddb;
}
```

The bar exposes `--ts-progress` as a percentage measured from the left or top. The track draws its rail with `::before`. The thumb uses `::after` for the wider hit area. Set `--ts-track-thickness` and `--ts-thumb-thickness` in a theme when the corresponding numeric options are omitted.

## Styling the controls

Use className to scope a theme. All backgrounds accept gradients. Keep the geometry of the bar, rail and thumb intact. Use inner elements or pseudo-elements for decorative padding.

```css
.ocean {
  --ts-track: #102535;
  --ts-thumb: #53dac8;
  --ts-hover: #91ffec;
  --ts-drag: #fff;
  --ts-radius: 4px;
  --ts-corner: #16374b;
  --ts-button-bg: #194459;
  --ts-button-color: white;
}
.ocean [data-axis='horizontal'] {
  --ts-thumb: #f7b15d;
}
.ocean .tiny-scrollbar__button:hover {
  background: #347795;
}
.ocean .tiny-scrollbar__thumb:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.ocean .tiny-scrollbar__thumb[data-dragging] {
  cursor: grabbing;
}
```

Each .tiny-scrollbar__panel contains two .tiny-scrollbar bars and a .tiny-scrollbar__corner. Each bar has a data-axis of horizontal or vertical, a .tiny-scrollbar__track containing the .tiny-scrollbar__thumb, and optional .tiny-scrollbar__button elements with .tiny-scrollbar__decrement or .tiny-scrollbar__increment. Use :hover, :active and :focus-visible for interactive states.

## Constructor options

| Option                         | Default                                         | Effect                                                                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| background                     | unset                                           | CSS background for both bars and their shared corner                                                                                                                                                                       |
| root                           | unset                                           | Pass an element or document to install immediately. In groups use the rule’s root instead.                                                                                                                                 |
| preset                         | classic                                         | Starting style, also accepted as a constructor string                                                                                                                                                                      |
| theme                          | unset                                           | Shared appearance, overridable per axis                                                                                                                                                                                    |
| width, height                  | 12, width                                       | Vertical and horizontal thickness in CSS pixels                                                                                                                                                                            |
| vertical, horizontal           | unset                                           | Per-axis sizing and theme overrides                                                                                                                                                                                        |
| thumbSize                      | auto                                            | Proportional, fixed pixel length or percentage of the usable track                                                                                                                                                         |
| minThumb, maxThumb             | 17 for auto or 1 for explicit sizes, no maximum | Preferred length limits in pixels, subject to available space                                                                                                                                                              |
| thumbThickness, trackThickness | bar thickness                                   | Independent visible thicknesses                                                                                                                                                                                            |
| trackInset                     | 0                                               | Nonnegative gap at each end of the track in pixels                                                                                                                                                                         |
| side, horizontalSide           | right, bottom                                   | Choose left or right and top or bottom                                                                                                                                                                                     |
| buttons, buttonSize            | true, axis thickness                            | Show arrows and set their length, capped at a quarter of the bar                                                                                                                                                           |
| step, wheelSpeed               | 40, 1                                           | Arrow increment in pixels and multiplier for wheel events over controls                                                                                                                                                    |
| trackClick                     | page                                            | Move by a page, jump to the pointer, or use none                                                                                                                                                                           |
| selector                       | unset                                           | CSS selector matched inside the root                                                                                                                                                                                       |
| filter                         | unset                                           | Predicate receiving a descendant HTMLElement                                                                                                                                                                               |
| nested                         | true                                            | Discover descendant scroll containers                                                                                                                                                                                      |
| hideNative                     | true                                            | Suppress browser controls on managed elements until destroy                                                                                                                                                                |
| thumbColor, trackColor         | translucent gray, transparent                   | Inline defaults for --ts-thumb and --ts-track                                                                                                                                                                              |
| classNames                     | defaults per part                               | Replacement classes for generated elements                                                                                                                                                                                 |
| className, nonce               | unset                                           | Theme classes and optional stylesheet nonce                                                                                                                                                                                |
| zIndex                         | auto                                            | Follow each panel or set an integer to use a shared body layer                                                                                                                                                             |
| customize                      | unset                                           | Called once per created part with its element, part name, axis and scroll target. Parts are bar, track, thumb, decrement, increment and corner. Axis is null for the corner. Use this to localize aria-label or add icons. |

## Lifecycle and input

- Call mount() after the body exists, or mount(panel) for a subtree. Use nested: false for one element. Mount returns the instance and replaces its prior installation. Without a live document it does nothing.
- Read mounted and activeElement for installation and interaction state. The latter can be null while controls are visible.
- Call refresh() after layout changes that observers cannot detect. Updates run on the next animation frame.
- hide() temporarily hides the custom controls until show() or pointer movement. Native bars stay suppressed. Both `unmount()` and `destroy()` restore native controls and remove the overlay, generated IDs, stylesheet and observers.
- Use `unmount()` for a reusable instance. Use `destroy()` for final cleanup. Repeated destruction is safe. Read `destroyed` and `mounted` to inspect lifecycle state. After destruction, operational methods and `activeElement` throw. Create a new instance to install again.
- Focus a thumb and use the matching arrows, Home, End, Page Up or Page Down. Drag with a pointer or use the wheel over a bar. Horizontal bars accept vertical wheel input too.

Use overflow: auto or scroll and constrain the panel dimensions. The fixed overlay occupies no layout space. Allow space for it if it could cover content. Use an untransformed body and light DOM. Shadow roots and scaled or rotated containers require separate integration.
