# 📦 `TinySmartScroller` Class

> 🏷️ **Since v1.17.0**

A utility class for managing smart scroll behavior in DOM containers or the window. Ideal for dynamic content like chat UIs or live feeds.

---

## 📑 Table of Contents

- [🧩 Typedefs](#-typedefs)
  - [🧱 `NodeSizes`](#-nodesizes)
  - [🔁 `NodeSizesEvent`](#-nodesizesevent)
  - [📡 `ScrollListenersFunc`](#-scrolllistenersfunc)
- [🏗️ Constructor](#️-constructor)
  - [✅ `new TinySmartScroller(target, options?)`](#-new-tinysmartscrollertarget-options)
  - [🔧 Options:](#-options)
- [📐 Size Helpers](#-size-helpers)
  - [🔍 `getSimpleOnHeight(filter = [])`](#-getsimpleonheightfilter--)
  - [➕ `addSimpleOnHeight(filter)`](#-addsimpleonheightfilter)
- [🖼️ Load Tags Management](#️-load-tags-management)
  - [📄 `getLoadTags()`](#-getloadtags)
  - [➕ `addLoadTag(tag)`](#-addloadtagtag)
  - [➖ `removeLoadTag(tag)`](#-removeloadtagtag)
  - [❓ `hasLoadTag(tag)`](#-hasloadtagtag)
  - [♻️ `resetLoadTags(addDefault = false)`](#️-resetloadtagsadddefault--false)
- [🧬 Attribute Filters Management](#-attribute-filters-management)
  - [📋 `getAttributeFilters()`](#-getattributefilters)
  - [➕ `addAttributeFilter(attr)`](#-addattributefilterattr)
  - [➖ `removeAttributeFilter(attr)`](#-removeattributefilterattr)
  - [❓ `hasAttributeFilter(attr)`](#-hasattributefilterattr)
  - [♻️ `resetAttributeFilters(addDefault = false)`](#️-resetattributefiltersadddefault--false)
- [🧠 Size Filter Handlers](#-size-filter-handlers)
  - [🪝 `onSize(handler)`](#-onsizehandler)
  - [❌ `offSize(handler)`](#-offsizehandler)
- [🗣️ Scroll Event Listeners](#️-scroll-event-listeners)
  - [🧷 `on(event, handler)`](#-onevent-handler)
  - [❌ `off(event, handler)`](#-offevent-handler)
- [👁️‍🗨️ Visibility Map Updater](#️️-visibility-map-updater)
  - [🔍 `_scrollDataUpdater()`](#-_scrolldataupdater)
- [🚀 Internal Event Emission](#-internal-event-emission)
  - [📣 `_emit(event, payload?)`](#-_emitevent-payload)
- [📜 Scroll Position Evaluation](#-scroll-position-evaluation)
  - [🎢 `_onScroll()`](#-_onscroll)
- [🔧 Scroll Correction on Layout Shifts](#-scroll-correction-on-layout-shifts)
  - [🪄 `_fixScroll(targets = [])`](#-_fixscrolltargets--)
- [🧬 Mutation Observer Setup](#-mutation-observer-setup)
  - [👀 `_observeMutations()`](#-_observemutations)
- [📏 Resize Observer Setup](#-resize-observer-setup)
  - [🧿 `_observeResizes(elements)`](#-_observeresizeselements)
- [📡 Load Event Listener for Media](#-load-event-listener-for-media)
  - [🎬 `_listenLoadEvents(elements)`](#-_listenloadeventselements)
- [🧱 DOM and Element Accessors](#-dom-and-element-accessors)
  - [🎯 `targetElement`](#-targetelement)
  - [🕵️‍♀️ `getOldSize(el)`](#️️-getoldsizeel)
  - [📐 `getNewSize(el)`](#-getnewsizeel)
- [👁️ Visibility Status Checkers](#️-visibility-status-checkers)
  - [👀 `wasVisible(el)`](#-wasvisibleel)
  - [🔎 `isVisible(el)`](#-isvisibleel)
  - [⏱️ `wasTimedVisible(el)`](#️-wastimedvisibleel)
  - [⌚ `isTimedVisible(el)`](#-istimedvisibleel)
- [📏 Scroll Configuration and Info](#-scroll-configuration-and-info)
  - [➕ `setExtraScrollBoundary(pixels)`](#-setextrascrollboundarypixels)
  - [📊 `getExtraScrollBoundary()`](#-getextrascrollboundary)
  - [📉 `getLastKnownScrollBottomOffset()`](#-getlastknownscrollbottomoffset)
  - [⬇️ `scrollToBottom()`](#️-scrolltobottom)
  - [⬆️ `scrollToTop()`](#️-scrolltotop)
- [🧭 Scroll Position Status](#-scroll-position-status)
  - [🔚 `isAtCustomBottom()`](#-isatcustombottom)
  - [🔝 `isAtCustomTop()`](#-isatcustomtop)
  - [🧨 `isAtBottom()`](#-isatbottom)
  - [🧷 `isAtTop()`](#-isattop)
  - [⏸️ `isScrollPaused()`](#️-isscrollpaused)
- [💻 Internal Engine Status](#-internal-engine-status)
  - [🌍 `isWindow()`](#-iswindow)
  - [💀 `isDestroyed()`](#-isdestroyed)
  - [🔁 `getAutoScrollBottom()`](#-getautoscrollbottom)
  - [🧬 `getObserveMutations()`](#-getobservemutations)
  - [🧷 `getPreserveScrollOnLayoutShift()`](#-getpreservescrollonlayoutshift)
  - [⌛ `getDebounceTime()`](#-getdebouncetime)
- [🧮 Tracked Element Info](#-tracked-element-info)
  - [📏 `getElemAmount()`](#-getelemamount)
  - [🧾 `getPrevElemAmount()`](#-getprevelemamount)
  - [🧵 `getQuerySelector()`](#-getqueryselector)
- [💣 Cleanup and Destruction](#-cleanup-and-destruction)
  - [☠️ `destroy()`](#️-destroy)

---

## 🧩 Typedefs

### 🧱 `NodeSizes`

```js
type NodeSizes = { height: number, width: number };
```

Represents the **dimensions of a DOM element** in pixels.

### 🔁 `NodeSizesEvent`

```js
type NodeSizesEvent = (elem, sizes, elemAmount) => NodeSizes | undefined;
```

A **callback function** used to compare previous and current element sizes, optionally returning custom size adjustments.

- `elem`: the DOM element.
- `sizes.old`: previous size.
- `sizes.now`: current size.
- `elemAmount.old` / `elemAmount.now`: number of matching elements before/after.

### 📡 `ScrollListenersFunc`

```js
type ScrollListenersFunc = (payload: any) => void;
```

A generic **scroll event callback function**.

---

## 🏗️ Constructor

### ✅ `new TinySmartScroller(target, options?)`

Initializes a new smart scroller instance.

```js
const scroller = new TinySmartScroller(document.querySelector('.chatbox'), {
  initialPosition: 'top',
  autoScrollBottom: true,
  observeMutations: true,
  preserveScrollOnLayoutShift: true,
  debounceTime: 100,
  querySelector: '.message',
});
```

### 🔧 Options:

| Option                        | Type                                             | Default           | Description                                                               |
| ----------------------------- | ------------------------------------------------ | ----------------- | ------------------------------------------------------------------------- |
| `scrollbar`                   | `TinyScrollbar`                                  | omitted           | Pause layout corrections and automatic scrolling during thumb drags       |
| `extraScrollBoundary`         | `number`                                         | `0`               | Adds extra margin for scroll edge detection                               |
| `initialPosition`             | `"top" \| "bottom" \| "preserve"`                | `"top"`           | Starting vertical position                                                |
| `autoScrollBottom`            | `boolean`                                        | `true`            | Auto-scroll to bottom on updates                                          |
| `observeMutations`            | `boolean`                                        | `true`            | Uses MutationObserver to detect DOM changes                               |
| `preservePositionOnly`        | `boolean`                                        | `false`           | Preserve the reading offset without fitting resized items into view       |
| `correctionDirection`         | `"top-to-bottom" \| "bottom-to-top" \| "center"` | `"top-to-bottom"` | Preferred reading edge during layout changes                              |
| `preserveScrollOnLayoutShift` | `boolean`                                        | `true`            | Prevents jumps in scroll position due to layout shifts                    |
| `debounceTime`                | `number`                                         | `100`             | Debounce time (ms) for scroll processing                                  |
| `querySelector`               | `string \| null`                                 | `null`            | Filters visibility, resize and media tracking and matching element counts |
| `attributeFilter`             | `string[]\|Set\|null`                            | Default set       | Which attributes to track for mutations (e.g., `src`, `style`, etc.)      |

---

### Initial position

The scroller starts at the top, including when the panel already has a scroll offset. Choose `preserve` to keep a restored reading position. Choose `bottom` to start at the end of a chat. With observation enabled, an empty or hidden panel applies the requested edge when scrolling first becomes possible.

```js
const chat = new TinySmartScroller(panel, {
  initialPosition: 'bottom',
  autoScrollBottom: false,
});
```

This example opens at the end once. Set `autoScrollBottom` to `true` to follow later additions while at the bottom. A reader starting at the top can activate following by scrolling to the end. The `correctionDirection` option controls subsequent layout corrections independently.

The constructor measures the initial boundaries and bottom offset after positioning. User scrolling updates the decision to follow new content immediately. The debounce interval controls notifications. Their visibility snapshots compare against the previous published state. With preservation enabled, the scroller keeps a visible element at its previous viewport offset when content above it changes. Browser anchoring that already restored the offset needs no second correction.

Images, iframes, videos and other elements that grow from zero height preserve the position of the row crossing the preferred edge. Content appearing below that row leaves the reading position unchanged. Video metadata and nested size changes are tracked even when the parent keeps its dimensions. Without a selector, nested observations leave direct item counts and size callbacks unchanged.

When a previously visible item changes height, the scroller adjusts the reading offset only as far as needed to show the whole item. If the item is taller than the viewport, the scroller maximizes its visible portion. Among simultaneous changes, it favors the item with more pixels previously visible and prefers a resized child over its wrapper. A viewport resize also considers the reading anchor. Active bottom following and manual dragging take precedence.

Automatic layout corrections apply immediately even with CSS `scroll-behavior: smooth`. The scroller carries fractional rounding differences across consecutive resizes. A manual scroll or a completed thumb drag establishes a fresh reference.

The built-in height filter falls back to the size difference only when the tracked element is unavailable. Custom `onSize` handlers can still request an adjustment when the measured offset is unchanged.

### Preserve the reading position only

Set `preservePositionOnly` to `true` to let resized content remain partially visible. For example, with the default direction, an iframe growing below the reading anchor can extend past the bottom edge without pulling the reader down. Changes above the anchor still move the scroll offset as needed to keep the anchor steady.

```js
const feed = new TinySmartScroller(panel, { preservePositionOnly: true });
feed.preservePositionOnly = false; // Resume fitting on the next resize.
```

This option works with all values of `correctionDirection`. It requires `preserveScrollOnLayoutShift` and leaves automatic bottom following and custom size handlers unchanged.

### Correction direction

By default, layout corrections preserve the offset from the top edge. Use `bottom-to-top` to keep the bottom edge stable instead. This is useful when reading a long item from its end. The direction also breaks ties between equally visible rows. Changing it takes a fresh measurement without scrolling.

```js
const reader = new TinySmartScroller(panel, {
  correctionDirection: 'bottom-to-top',
  autoScrollBottom: false,
});

console.log(reader.correctionDirection);
reader.correctionDirection = 'top-to-bottom';
```

Use `center` to align the vertical midpoint of the clicked or tapped element with the pointer’s position at activation, within the available scroll range. The midpoint stays at that screen coordinate as the element grows or shrinks. With `querySelector`, the matching ancestor determines which clicks qualify. Tapping an image inside a matching message keeps the image itself under the finger. Keyboard activation uses the viewport midpoint.

```js
const messages = new TinySmartScroller(panel, {
  correctionDirection: 'center',
  querySelector: '.message',
});
```

The selection takes priority over bottom following and stays centered during observed resizes, including with `preservePositionOnly`. Swiping, manual scrolling, dragging the thumb, removing the item or switching directions releases the selection. Without a selection, corrections use the top edge. Changing `reader.correctionDirection` to `'center'` waits for a click.

The direction applies when `preserveScrollOnLayoutShift` is enabled. It leaves wheel and touch controls unchanged. Invalid directions throw a `TypeError`.

### Optional TinyScrollbar integration

```js
const smart = new TinySmartScroller(panel, { scrollbar, autoScrollBottom: true });
```

Pass a [shared TinyScrollbar](./TinyScrollbar.md#sharing-a-scrollbar-with-scroll-observers) that manages the same element or window. For an owned target, the scrollbar's `scroll` event drives the same visibility and debounced boundary calculations as native scrolling. The scroller reads and writes the underlying element's position. When the target is released the scroller resumes native listening automatically. Thumb drags pause automatic positioning while boundary tracking continues. Releasing at the bottom resumes auto-scroll when enabled. Releasing elsewhere keeps it paused. Generated scrollbar layers are excluded from content tracking. Calling `destroy()` removes this subscription and leaves the scrollbar available to other observers.

## 📐 Size Helpers

### 🔍 `getSimpleOnHeight(filter = [])`

Returns a size filter function that only compares height difference for allowed tags.

```js
const filter = scroller.getSimpleOnHeight(['IMG', 'VIDEO']);
```

#### ✅ Use when:

- You want to track layout shifts that affect only **vertical space**.
- You want to limit updates by tag name (like images or videos only).

### ➕ `addSimpleOnHeight(filter)`

Same as `getSimpleOnHeight()`, but **registers the filter** into the scroll system.

```js
scroller.addSimpleOnHeight(['IFRAME']);
```

---

## 🖼️ Load Tags Management

These are used to determine **which tags can trigger scroll corrections** when they load (e.g., images expanding).

### 📄 `getLoadTags()`

Returns a list of currently tracked **load-sensitive tag names**.

```js
const tags = scroller.getLoadTags(); // ['IMG', 'IFRAME', 'VIDEO']
```

### ➕ `addLoadTag(tag)`

Adds a tag to the **load tracking set**.

```js
scroller.addLoadTag('AUDIO');
```

### ➖ `removeLoadTag(tag)`

Removes a tag from the load tracking set.

```js
scroller.removeLoadTag('IFRAME');
```

### ❓ `hasLoadTag(tag)`

Checks if a tag is being tracked.

```js
scroller.hasLoadTag('IMG'); // true
```

### ♻️ `resetLoadTags(addDefault = false)`

Clears the load tags. If `addDefault` is true, resets to: `'IMG'`, `'IFRAME'`, `'VIDEO'`.

```js
scroller.resetLoadTags(true);
```

---

## 🧬 Attribute Filters Management

Filter changes apply to the active observer. A trailing `*` matches a prefix, so `data-*` includes `data-read`. Pass `null` to track all attributes. Clearing the set disables attribute tracking while child-list observation continues.

### 📋 `getAttributeFilters()`

Returns the current list of tracked attributes.

```js
scroller.getAttributeFilters(); // ['class', 'style', 'src', ...]
```

### ➕ `addAttributeFilter(attr)`

Adds an attribute to the filter set.

```js
scroller.addAttributeFilter('data-src');
```

### ➖ `removeAttributeFilter(attr)`

Removes an attribute from the filter set.

```js
scroller.removeAttributeFilter('style');
```

### ❓ `hasAttributeFilter(attr)`

Checks if an attribute is being watched.

```js
scroller.hasAttributeFilter('src'); // true
```

### ♻️ `resetAttributeFilters(addDefault = false)`

Clears attribute filters. If `addDefault` is true, resets to:

```js
['class', 'style', 'src', 'data-*', 'height', 'width'];
```

---

## 🧠 Size Filter Handlers

### 🪝 `onSize(handler)`

Registers a custom handler to observe changes in element size. Return `undefined` to skip a correction or provide finite numeric `height` and `width` deltas. Negative values represent shrinkage. The first measurement establishes the baseline.

```js
scroller.onSize((elem, sizes) => {
  if (sizes.now.height > sizes.old.height) {
    return { height: sizes.now.height - sizes.old.height, width: 0 };
  }
});
```

- 📌 **Throws** if `handler` is not a function.
- Registration after destruction throws.

---

### ❌ `offSize(handler)`

Removes a previously registered size change handler.

```js
scroller.offSize(mySizeHandler);
```

- 📌 **Throws** if `handler` is not a function.
- 🚫 Does nothing if the instance is destroyed.

---

## 🗣️ Scroll Event Listeners

### 🧷 `on(event, handler)`

Registers a scroll-related listener.

```js
scroller.on('onAutoScroll', (payload) => {
  console.log('Auto-scrolling triggered!', payload);
});
```

- 📌 **Valid events**:
  `onScrollBoundary`, `onAutoScroll`, `onScrollPause`, `onExtraScrollBoundary`
- 📌 **Throws** if `event` is not a string or `handler` is not a function.

---

### ❌ `off(event, handler)`

Removes a scroll event listener.

```js
scroller.off('onAutoScroll', myListener);
```

- 📌 **Throws** if `event` is not a string or `handler` is not a function.

---

## 👁️‍🗨️ Visibility Map Updater

### 🔍 `_scrollDataUpdater()`

Scans visible elements and tracks visibility changes internally.

```js
const result = scroller._scrollDataUpdater();
// Map<Element, { oldIsVisible: boolean, isVisible: boolean }>
```

- ✅ Returns a `Map` of visibility states for each target element.

---

## 🚀 Internal Event Emission

### 📣 `_emit(event, payload?)`

Calls all registered handlers for the specified scroll event.

```js
scroller._emit('onAutoScroll', { debug: true });
```

- 📌 **Throws** if `event` is not a string.
- 🚫 Does nothing if the instance is destroyed.

---

## 📜 Scroll Position Evaluation

### 🎢 `_onScroll()`

Handles scroll updates, boundary detection, and emits relevant events:

```js
// Emits:
'onScrollBoundary';
'onExtraScrollBoundary';
'onAutoScroll';
'onScrollPause';
```

- 🔄 Updates scroll direction states like `isAtBottom`, `isAtTop`.
- 🧠 Determines whether to pause or continue auto-scroll.

---

## 🔧 Scroll Correction on Layout Shifts

### 🪄 `_fixScroll(targets = [])`

Attempts to correct scroll position after layout changes (like image loading or content insertion).

```js
scroller._fixScroll([imgElement]);
```

- 🔍 Measures height & width delta using `ResizeObserver` entries.
- 🔄 Preserves scroll position intelligently unless scrolled to bottom.
- 📌 Throws if invalid return types are found in size handlers.

---

## 🧬 Mutation Observer Setup

### 👀 `_observeMutations()`

Initializes a `MutationObserver` to watch child mutations and trigger scroll adjustments.

- 🎯 Watches:

  - Element insertion/removal
  - Attribute changes (filtered)

- 📌 Automatically sets up `ResizeObserver` and load listeners on new elements.

---

## 📏 Resize Observer Setup

### 🧿 `_observeResizes(elements)`

Applies a `ResizeObserver` to elements for layout shift tracking.

```js
scroller._observeResizes(document.querySelectorAll('.message'));
```

- 🎯 Updates size maps (`#oldSizes`, `#newSizes`)
- 📌 Throws if `ResizeObserver` is missing or invalid.

---

## 📡 Load Event Listener for Media

### 🎬 `_listenLoadEvents(elements)`

Tracks loading of elements like `IMG`, `IFRAME`, and `VIDEO`.

```js
scroller._listenLoadEvents(imgElement);
```

- ⏳ Listens for the `load` event.
- ✅ Triggers scroll updates and auto-scroll when media finishes loading.
- ✅ Honors load tags set by `addLoadTag()`.

---

## 🧱 DOM and Element Accessors

### 🎯 `targetElement`

Returns the internal scroll container element being monitored.

```js
const container = scroller.targetElement;
```

- 🔙 Returns the target DOM element.

### 🕵️‍♀️ `getOldSize(el)`

Gets the previous recorded size of an element.

```js
scroller.getOldSize(myDiv); // → { height: 120, width: 300 }
```

- ❓ Returns `null` if the element wasn't tracked.

### 📐 `getNewSize(el)`

Gets the most recent measured size of an element.

```js
scroller.getNewSize(myDiv); // → { height: 150, width: 300 }
```

- ❓ Returns `null` if the element wasn't tracked.

---

## 👁️ Visibility Status Checkers

### 👀 `wasVisible(el)`

Returns `true` if the element was visible during the last scroll update.

### 🔎 `isVisible(el)`

Returns `true` if the element is currently visible in the scroll view.

### ⏱️ `wasTimedVisible(el)`

Returns visibility based on the previous **timed** visibility update.

### ⌚ `isTimedVisible(el)`

Returns visibility based on the current **timed** visibility update.

---

## 📏 Scroll Configuration and Info

### ➕ `setExtraScrollBoundary(pixels)`

Defines a custom pixel margin for top/bottom boundary detection.

```js
scroller.setExtraScrollBoundary(50);
```

- 🔒 Throws if not a valid number.

### 📊 `getExtraScrollBoundary()`

Returns the currently defined extra scroll boundary in pixels.

### 📉 `getLastKnownScrollBottomOffset()`

Gets the last recorded scroll distance from the bottom (in pixels).

### ⬇️ `scrollToBottom()`

Scrolls the target all the way to the bottom immediately.

### ⬆️ `scrollToTop()`

Scrolls the target all the way to the top immediately.

---

## 🧭 Scroll Position Status

### 🔚 `isAtCustomBottom()`

Returns `true` if the user is within the custom boundary of the bottom.

### 🔝 `isAtCustomTop()`

Returns `true` if the user is within the custom boundary of the top.

### 🧨 `isAtBottom()`

Returns `true` if user is currently scrolled to the actual bottom.

### 🧷 `isAtTop()`

Returns `true` if user is currently scrolled to the actual top.

### ⏸️ `isScrollPaused()`

Returns `true` if auto-scroll is currently paused.

---

## 💻 Internal Engine Status

### 🌍 `isWindow()`

Returns `true` if the scroll target is the `window` object.

### 💀 `isDestroyed()`

Returns `true` if the instance has already been destroyed.

### 🔁 `getAutoScrollBottom()`

Returns whether auto-scroll-to-bottom is active.

### 🧬 `getObserveMutations()`

Returns whether `MutationObserver` is currently enabled.

### 🧷 `getPreserveScrollOnLayoutShift()`

Returns whether scroll preservation is enabled when layout shifts.

### ⌛ `getDebounceTime()`

Returns the debounce delay (ms) for scroll-based events.

---

## 🧮 Tracked Element Info

### 📏 `getElemAmount()`

Returns the current number of matching observed elements.

### 🧾 `getPrevElemAmount()`

Returns the previous number of matching elements.

### 🧵 `getQuerySelector()`

Returns the CSS selector used to filter tracked elements.

---

## 💣 Cleanup and Destruction

### ☠️ `destroy()`

Disconnects all internal listeners and observers and clears memory.

```js
scroller.destroy();
```

- 🧹 Removes `scroll`, `resize`, and `load` listeners.
- 🧼 Clears WeakMaps and listener registries.
- ❌ Once destroyed, the instance should not be reused.
