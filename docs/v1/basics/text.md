# ✍️ text.mjs

> 🏷️ **Since v1.1.0**

Utilities for text truncation, capitalization and comparison.

## 📑 Table of Contents

- [Overview](#overview)
- [Functions](#functions)
  - [📝 `toTitleCase(str)`](#-totitlecasestr)
  - [📝 `toTitleCaseLowerFirst(str)`](#-totitlecaselowerfirststr)
- [🎯 `addAiMarkerShortcut({ key = 'a', className = 'detect-made-by-ai' })`](#-addaimarkershortcut-key--a-classname--detect-made-by-ai-)
  - [🔤 Syntax](#-syntax)
  - [🧾 Parameters](#-parameters)
  - [⚙️ Behavior](#-behavior)
  - [❗ Error Handling](#-error-handling)
  - [🧪 Example](#-example)
  - [🎨 CSS Integration Example](#-css-integration-example)
  - [💡 Tip](#-tip)
  - [📂 CSS Templates](#-css-templates)
- [truncateText](#truncatetext)
- [🎯 `safeTextTrim(text, limit, safeCutZone = 0.6)`](#-safetexttrimtext-limit-safecutzone--06)
  - [🔤 Syntax](#-syntax)
  - [🧾 Parameters](#-parameters)
  - [⚙️ Behavior](#-behavior)
  - [❗ Error Handling](#-error-handling)
  - [🧪 Example](#-example)
- [🔎 `diffObjList(oldStrings, newStrings)`](#-diffobjlistoldstrings-newstrings)

---

## Overview

`text.mjs` includes two functions to help format strings into different types of title case. These functions are useful for formatting titles, headings, or any text that needs consistent capitalization. You can choose between capitalizing the first letter of each word or leaving the first letter of the string in lowercase.

---

## Functions

### 📝 `toTitleCase(str)`

**Converts a string to title case**, where the first letter of each word is capitalized, and all other letters are converted to lowercase.

- **`str`**: The string to be converted to title case.

#### Example:

```js
toTitleCase('hello world'); // → "Hello World"
```

---

### 📝 `toTitleCaseLowerFirst(str)`

**Converts a string to title case**, where the first letter of each word is capitalized, but the first letter of the entire string remains lowercase.

- **`str`**: The string to be converted to title case with the first letter in lowercase.

#### Example:

```js
toTitleCaseLowerFirst('hello world'); // → "hello World"
```

---

## 🎯 `addAiMarkerShortcut({ key = 'a', className = 'detect-made-by-ai' })`

Enables a keyboard shortcut (`Ctrl + Alt + [key]`) that toggles a CSS class on the `<body>` element.
Useful for marking or highlighting AI-generated content dynamically.

### 🔤 Syntax

```ts
addAiMarkerShortcut({ key, className }) : function
```

### 🧾 Parameters

| Name        | Type     | Default               | Description                                                                  |
| ----------- | -------- | --------------------- | ---------------------------------------------------------------------------- |
| `key`       | `string` | `'a'`                 | The character key to use in combination with `Ctrl + Alt`. Case-insensitive. |
| `className` | `string` | `'detect-made-by-ai'` | The CSS class name to toggle on the `<body>` element.                        |

### ⚙️ Behavior

- ⌨️ When the user presses `Ctrl + Alt + [key]`, the function toggles the CSS class `detect-made-by-ai` on the `<body>` element.
- 🧠 The shortcut only works in environments where the DOM is available (e.g., browsers).
- 🚫 If `document.body` is not available when the shortcut is used (e.g., if the DOM hasn't finished loading), a warning is logged and nothing happens.

### ❗ Error Handling

Two types of errors are handled:

1. 🧱 **Non-browser environment (e.g., Node.js):**

   ```
   [AiMarkerShortcut] Environment does not support the DOM. This function must be run in a browser.
   ```

2. 🕓 **DOM not fully loaded at the time of shortcut:**

   ```
   [AiMarkerShortcut] <body> element not found. Cannot toggle class. Ensure the DOM is fully loaded when using the shortcut.
   ```

### 🧪 Example

```js
addAiMarkerShortcut(); // Uses default key 'a'
// Pressing Ctrl + Alt + A toggles the class "detect-made-by-ai" on <body>
```

### 🎨 CSS Integration Example

Define the class in your stylesheet to make the toggle visually meaningful:

```css
body.detect-made-by-ai .ai-content {
  outline: 2px dashed red;
  background-color: rgba(255, 0, 0, 0.05);
}
```

### 💡 Tip

To avoid the `<body>` warning, make sure you only call the function after the DOM is ready:

```js
document.addEventListener('DOMContentLoaded', () => {
  addAiMarkerShortcut();
});
```

### 📂 CSS Templates

You can use a pre-built CSS template for the `detect-made-by-ai` class, available in the following files:

- `/dist/v1/css/aiMarker.min.css` – A minified version of the CSS for production use.
- `/dist/v1/css/aiMarker.css` – The non-minified version for easier readability and customization.

Simply include the appropriate file in your project to style the elements marked with the `detect-made-by-ai` class.

---

## truncateText

Use `truncateText(text, limit, options?)` for plain text with a strict grapheme budget.
It requires `Intl.Segmenter`. A combined accent or family emoji counts as one grapheme.
Screen width and encoded byte size can vary.

```js
import { truncateText } from 'tiny-essentials/basics/text';

truncateText('👩🏽‍💻 coding', 4); // '👩🏽‍💻 c…'
truncateText('report-2026.pdf', 9, { position: 'middle' }); // 'repo….pdf'
truncateText('order-1234', 5, { position: 'start' }); // '…1234'
truncateText('one longer word', 8, { wholeWords: true, locale: 'en' }); // 'one…'
```

The limit must be a non-negative safe integer. Zero returns an empty string.
Text that fits keeps its original spacing. For longer inputs, the following options apply.

| Option        | Default         | Behavior                                                                                                |
| ------------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `position`    | `'end'`         | Replace the `'start'`, `'middle'` or `'end'`.                                                           |
| `omission`    | `'…'`           | Counts toward the limit. Oversized markers keep only the prefix that fits. Use `''` to omit the marker. |
| `prefixRatio` | `0.5`           | Share of remaining space for the prefix in middle mode, from 0 to 1. Ties round up.                     |
| `wholeWords`  | `false`         | Discard partial words on either side. Only the marker may remain.                                       |
| `trim`        | `true`          | Strip whitespace at the cut edges before inserting the marker.                                          |
| `locale`      | Runtime default | Locale tag or ordered list of tags for segmentation.                                                    |

Word and whitespace adjustments can leave unused space. For a raw grapheme prefix,
set both `omission: ''` and `trim: false`.

---

## 🎯 `safeTextTrim(text, limit, safeCutZone = 0.6)`

Trims a text string to a specified character limit, attempting to avoid cutting words in half. If a space is found before the limit and it’s not too far from the limit (at least a fraction controlled by `safeCutZone`), the cut is made at that space; otherwise, the text is hard-cut at the limit. If the input text is shorter than or equal to the limit, it is returned unchanged.

### 🔤 Syntax

```js
safeTextTrim(text, limit, (safeCutZone = 0.6));
```

### 🧾 Parameters

| Name          | Type     | Default | Description                                                                                                     |
| ------------- | -------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `text`        | `string` | —       | The input text to be trimmed. Must be a string.                                                                 |
| `limit`       | `number` | —       | The maximum number of characters allowed. Must be a positive integer.                                           |
| `safeCutZone` | `number` | `0.6`   | A decimal between 0 and 1 representing the minimal acceptable position (fraction of `limit`) to cut at a space. |

### ⚙️ Behavior

- If `text` length is less than or equal to `limit`, returns `text` unchanged.
- Attempts to cut at the last space character before `limit` but only if it’s within the `safeCutZone` (e.g., at least 60% of the `limit`).
- If no suitable space is found within the zone, the text is cut strictly at the `limit`.
- The resulting trimmed text ends with an ellipsis (`"..."`) if it was cut.
- Leading and trailing whitespace on input is trimmed before processing.

### ❗ Error Handling

Throws a `TypeError` in these cases:

- If `text` is not a string.
- If `limit` is not a positive integer.
- If `safeCutZone` is not a number between 0 and 1 (inclusive).

### 🧪 Example

```js
const longText = 'This is a sample sentence that will be trimmed properly.';
console.log(safeTextTrim(longText, 30));
// Output: "This is a sample sentence that..."
```

---

## 🔎 `diffObjList(oldStrings, newStrings)`

Compares two **style objects** and identifies which properties were **added**, **removed**, or **modified**.

- **`oldStrings`** 🎨 — Record of string values (original state).
- **`newStrings`** 🎨 — Record of string values (new state).
- **Returns** 📦 — An object with three sub-objects:

  - `added` → new properties not present before.
  - `removed` → properties that no longer exist.
  - `modified` → properties whose values have changed (with `old` and `new`).

**Example:**

```js
diffObjList({ color: 'red', display: 'block' }, { color: 'blue', visibility: 'hidden' });

// ➡ {
//   added: { visibility: 'hidden' },
//   removed: { display: 'block' },
//   modified: { color: { old: 'red', new: 'blue' } }
// }
```
