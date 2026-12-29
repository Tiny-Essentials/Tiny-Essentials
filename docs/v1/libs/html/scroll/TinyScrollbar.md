# TinyScrollbar

> 🏷️ **Since v1.31.0**

TinyScrollbar replaces the visible native controls on both axes. Each scrollable panel gets independent controls as soon as it overflows. Content stays in its original container, so native touch scrolling, focus navigation and scrollIntoView still work.

```js
import TinyScrollbar from 'tiny-essentials/libs/html/scroll/TinyScrollbar';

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

Choose one installation per region. The default watches the page and all scrollable descendants, including panels inserted later.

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

## Stacking order

By default, `zIndex: 'auto'` places each panel's fixed layer immediately after its target in the same parent. This preserves ancestor stacking contexts and DOM order for equal levels. A positioned panel with `z-index: 5` gets controls at level 5, so a modal at level 6 in the same context covers both. Static elements use auto unless they are flex or grid items. The page layer lives under the body. Scrollable dialogs and popovers host their own controls.

Changes to classes, inline styles and parentage trigger a new check. Use `refresh()` after changing CSS rules through the CSSOM. The extra sibling can affect structural selectors such as `:last-child` and `+`. For a single body layer with an explicit stacking level, use `new TinyScrollbar({ zIndex: 100 }).mount()`. This override cannot paint above a browser top-layer dialog.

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

| Option                 | Default                       | Effect                                                                                                                                                                                                                     |
| ---------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| width, height          | 12, width                     | Vertical and horizontal thickness in CSS pixels                                                                                                                                                                            |
| minThumb               | 32                            | Minimum thumb length when space permits                                                                                                                                                                                    |
| side, horizontalSide   | right, bottom                 | Choose left or right and top or bottom                                                                                                                                                                                     |
| buttons, buttonSize    | true, axis thickness          | Show arrows and set their length, capped at a quarter of the bar                                                                                                                                                           |
| step, wheelSpeed       | 40, 1                         | Arrow increment in pixels and multiplier for wheel events over controls                                                                                                                                                    |
| trackClick             | page                          | Move by a page, jump to the pointer, or use none                                                                                                                                                                           |
| selector               | unset                         | CSS selector matched inside the root                                                                                                                                                                                       |
| filter                 | unset                         | Predicate receiving a descendant HTMLElement                                                                                                                                                                               |
| nested                 | true                          | Discover descendant scroll containers                                                                                                                                                                                      |
| hideNative             | true                          | Suppress browser controls on managed elements until destroy                                                                                                                                                                |
| thumbColor, trackColor | translucent gray, transparent | Inline defaults for --ts-thumb and --ts-track                                                                                                                                                                              |
| className, nonce       | unset                         | Theme classes and optional stylesheet nonce                                                                                                                                                                                |
| zIndex                 | auto                          | Follow each panel or set an integer to use a shared body layer                                                                                                                                                             |
| customize              | unset                         | Called once per created part with its element, part name, axis and scroll target. Parts are bar, track, thumb, decrement, increment and corner. Axis is null for the corner. Use this to localize aria-label or add icons. |

## Lifecycle and input

- Call mount() after the body exists, or mount(panel) for a subtree. Use nested: false for one element. Mount returns the instance and replaces its prior installation. Without a live document it does nothing.
- Read mounted and activeElement for installation and interaction state. The latter can be null while controls are visible.
- Call refresh() after layout changes that observers cannot detect. Updates run on the next animation frame.
- hide() temporarily hides the custom controls until show() or pointer movement. Native bars stay suppressed. destroy() restores them and removes the overlay, generated IDs, stylesheet, observers and listeners.
- Focus a thumb and use the matching arrows, Home, End, Page Up or Page Down. Drag with a pointer or use the wheel over a bar. Horizontal bars accept vertical wheel input too.

Use overflow: auto or scroll and constrain the panel dimensions. Use disjoint roots for separate instances. The fixed overlay occupies no layout space. Allow space for it if it could cover content. Use an untransformed body and light DOM. Shadow roots and scaled or rotated containers require separate integration.
