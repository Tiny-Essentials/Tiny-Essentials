# 📜 TinyAfterScrollWatcher

> 🏷️ **Since v1.16.1**

A minimalistic scroll watcher that queues and executes functions **after scrolling has stopped** on a given element or the window.
Perfect for optimizing logic that should only run **after** the user has finished scrolling.

---

## 📑 Table of Contents

- [🚀 Features](#-features)
- [📦 Import](#-import)
- [🧪 Example](#-example)
- [🧠 Class: `TinyAfterScrollWatcher`](#-class-tinyafterscrollwatcher)
  - [🔧 Constructor](#-constructor)
  - [⏲️ Property: `inactivityTime`](#️-property-inactivitytime)
  - [🧩 Method: `doAfterScroll(fn)`](#-method-doafterscrollfn)
  - [🛑 Method: `onStop(fn)`](#-method-onstopfn)
  - [🔁 Method: `offStop(fn)`](#-method-offstopfn)
  - [🧷 Method: `onScroll(fn)`](#-method-onscrollfn)
  - [🗑️ Method: `offScroll(fn)`](#️-method-offscrollfn)
  - [💣 Method: `destroy()`](#-method-destroy)
- [🧾 Typedefs](#-typedefs)
- [📝 Notes](#-notes)

---

## 🚀 Features

- ✅ Works on any scrollable element or the window
- ⏱️ Customizable "inactivity timeout" (default: `100ms`)
- 🧠 Executes queued callbacks after scroll ends
- 🧷 Add/remove scroll listeners easily (`onScroll` / `offScroll`)
- 🛑 Execute logic right before after-scroll queue (`onStop`)
- 🧹 Cleanly destroy the instance when no longer needed

---

## 📦 Import

```js
import TinyAfterScrollWatcher from 'tiny-essentials/libs/html/scroll/TinyAfterScrollWatcher';
```

---

## 🧪 Example

```js
const watcher = new TinyAfterScrollWatcher(window);

// Optional: set a custom delay (in ms)
watcher.inactivityTime = 300;

// Add a function to run after scroll has stopped
watcher.doAfterScroll(() => {
  console.log('Scroll has stopped for 300ms!');
});

// Add a function to run immediately when scroll stops
watcher.onStop(() => {
  console.log('User just stopped scrolling!');
});

// Add a custom scroll listener
const myScrollHandler = () => console.log('Scrolling...');
watcher.onScroll(myScrollHandler);

// Remove it later
watcher.offScroll(myScrollHandler);

// Also remove onStop listener
watcher.offStop(myStopFunction);

// Fully destroy the watcher
watcher.destroy();
```

---

## 🧠 Class: `TinyAfterScrollWatcher`

### 🔧 Constructor

```ts
new TinyAfterScrollWatcher(scrollTarget: Element | Window, inactivityTime?: number | TinyAfterScrollWatcherOptions)
```

#### Parameters:

| Name             | Type                                      | Default  | Description                                                            |
| ---------------- | ----------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `scrollTarget`   | `Element \| Window`                       | required | The scrollable element to watch. Can also be the global `window`.      |
| `inactivityTime` | `number \| TinyAfterScrollWatcherOptions` | `100`    | Milliseconds to wait after the last scroll before executing the queue. |

---

### Optional TinyScrollbar integration

```js
const watcher = new TinyAfterScrollWatcher(panel, { inactivityTime: 150, scrollbar });
```

The numeric delay still works. Both options are optional. Pass a [shared TinyScrollbar](./TinyScrollbar.md#sharing-a-scrollbar-with-scroll-observers) to hold pending stop callbacks while the user drags a thumb on this element or window. The full delay starts after the last release. A press without scrolling does not create a stop event. While the instance owns this target, its `scroll` event feeds both `onScroll` and the inactivity timer. The callback receives the original Event once, including during dragging. The watcher resumes native listening when ownership ends. Destroying the watcher cancels pending work and leaves the scrollbar mounted.

### ⏲️ Property: `inactivityTime`

- **Type:** `number`
- **Getter/Setter**

Defines how many milliseconds to wait after scroll stops before executing the queue. Both constructor forms and the setter require a positive finite number. An omitted delay defaults to 100 ms. Invalid values throw `TypeError` before listeners are installed.

#### Example:

```js
watcher.inactivityTime = 500;
console.log(watcher.inactivityTime); // 500
```

#### Throws:

- `TypeError` if the value is not a finite positive number.

---

### 🧩 Method: `doAfterScroll(fn)`

Adds a function to the queue that runs once scroll has stopped for the configured delay.

```ts
doAfterScroll(fn: FnData): void
```

#### Parameters:

| Name | Type     | Description                          |
| ---- | -------- | ------------------------------------ |
| `fn` | `FnData` | Function to run after scrolling ends |

#### Throws:

- `TypeError` if the argument is not a function.

---

### 🛑 Method: `onStop(fn)`

Registers a function to be called **immediately after scrolling stops**, but **before** the `doAfterScroll` queue is executed.

```ts
onStop(fn: FnData): void
```

#### Parameters:

| Name | Type     | Description                                     |
| ---- | -------- | ----------------------------------------------- |
| `fn` | `FnData` | Function to call as soon as scroll has stopped. |

#### Throws:

- `TypeError` if the argument is not a function.

---

### 🔁 Method: `offStop(fn)`

Removes a function previously registered with `onStop`.

```ts
offStop(fn: FnData): void
```

#### Parameters:

| Name | Type     | Description                        |
| ---- | -------- | ---------------------------------- |
| `fn` | `FnData` | Function to remove from onStop set |

#### Throws:

- `TypeError` if the argument is not a function.

---

### 🧷 Method: `onScroll(fn)`

Registers a custom scroll listener on the tracked element.

```ts
onScroll(fn: OnScrollFunc): void
```

#### Parameters:

| Name | Type           | Description                             |
| ---- | -------------- | --------------------------------------- |
| `fn` | `OnScrollFunc` | The listener function for scroll events |

#### Throws:

- `TypeError` if the argument is not a function.

---

### 🗑️ Method: `offScroll(fn)`

Removes a previously registered scroll listener.

```ts
offScroll(fn: OnScrollFunc): void
```

#### Parameters:

| Name | Type           | Description                   |
| ---- | -------------- | ----------------------------- |
| `fn` | `OnScrollFunc` | The scroll listener to remove |

#### Throws:

- `TypeError` if the argument is not a function.

---

### 💣 Method: `destroy()`

Cleans up all internal and external listeners.
Once destroyed, the instance stops functioning and cannot be reused.

```ts
destroy(): void
```

---

## 🧾 Typedefs

```ts
/**
 * A function with no parameters and no return value.
 */
type FnData = () => void;

/**
 * A function that handles a scroll event.
 * It receives a standard `Event` object when a scroll occurs.
 */
type OnScrollFunc = (ev: Event) => void;
```

---

## 📝 Notes

- `onStop` functions are called **before** the `doAfterScroll` queue.
- The `doAfterScroll` queue runs in **LIFO** order (last-in, first-out). Each stop takes a snapshot before invoking callbacks. Work queued inside a callback waits for the next stop.
- Each watcher owns its listener. Removing a shared callback from one watcher leaves other watchers intact.
- A throwing callback is reported to the host via `reportError` or an asynchronous throw. The remaining listeners and shared scrollbar consumers still receive the event.
- `requestAnimationFrame` is used for efficient polling.
- Lower `inactivityTime` makes scroll-stop detection more responsive.
