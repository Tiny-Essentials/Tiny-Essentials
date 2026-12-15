# AGENTS.md — browser playground

Inherits the root [`AGENTS.md`](../../AGENTS.md) and the test guide
[`test/AGENTS.md`](../AGENTS.md). This file documents **how a browser playground is
built**: the folder contract, the three mandatory files, the visual language and the
checklist a new environment must satisfy before it is considered done.

Read this before creating anything inside `test/html/`.

---

## 1. What this folder is

`test/html/` is a **manual** playground. Nothing here runs in CI. It exists so a human
can open a page, poke every export of a module and see the real return value.

|                |                                                                                           |
| :------------- | :---------------------------------------------------------------------------------------- |
| Served by      | `npm run dev` → [`test/dev-server.mjs`](../dev-server.mjs) on port `3145`                 |
| Root           | `test/html` is the static root, so `/regexp/Emoji/` resolves to `test/html/regexp/Emoji/` |
| Source imports | `/src/v1/...` (never a relative `../../src`)                                              |
| Framework      | None. No build step, no bundler, no dependency                                            |
| Language       | Plain ESM + JSDoc types                                                                   |

The dev server also transpiles `.scss`, renders `.md` on the fly and exposes
`/node_modules` — but a playground must not need any of that. Plain HTML, CSS and ESM
only.

---

## 2. Folder contract

One folder per module, mirroring the `src/` path of the module under test:

```
test/html/
├── index.html                  # landing page (shared, do not fork per test)
├── jsconfig.json               # path mapping for the editor
└── <area>/
    └── <Module>/
        ├── index.html          # required — markup only
        ├── app.js              # required — behaviour
        ├── styles.css          # required — presentation
        └── suite.js            # optional — automated checks
```

Real examples already in the tree:

| Playground          | Path                                   |
| :------------------ | :------------------------------------- |
| Emoji               | `test/html/regexp/Emoji/`              |
| TinyColorConverter  | `test/html/color/TinyColorConverter/`  |
| TinyArrayComparator | `test/html/array/TinyArrayComparator/` |

Rules:

- **The folder name is the exported symbol**, in `PascalCase` (`TinyColorConverter`,
  `TinyArrayComparator`, `Emoji`). Never `test1`, `demo` or `new-folder`.
- **One module per folder.** Two related modules get two folders.
- **The URL is the documentation.** `http://localhost:3145/regexp/Emoji/` must be enough
  to find the source at `src/v1/regexp/Emoji.mjs`.
- **No shared CSS or JS across folders.** A playground that breaks when another folder is
  deleted is not a playground. Copy the 40 lines; do not create `../shared/`.

---

## 3. The three mandatory files

Every playground starts as exactly three files. A fourth (`suite.js`) is added when the
module has behaviour worth asserting. Section 3.4 covers the escape hatch for external
dependencies.

### 3.1. `index.html` — structure only

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ModuleName — Test Panel</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <header>
      <a class="back" href="/">&larr; All tests</a>
      <h1>ModuleName</h1>
      <p class="subtitle">One line about the module and its source path.</p>
      <p id="stats" class="stats">Loading…</p>
    </header>

    <main>
      <section class="card">…</section>
    </main>

    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <script type="module" src="app.js"></script>
  </body>
</html>
```

Rules for the markup:

- **No inline `<style>` and no inline `<script>`.** The only exception is the shared
  landing page `test/html/index.html`.
- **No `onclick="..."`.** Every listener is attached in `app.js`.
- **Every element that JS touches has an `id`**, `kebab-case`, prefixed with the section
  it belongs to: `extract-input`, `search-query`, `plugin-json`. The prefix is what makes
  `grep` usable once a page has 40 controls.
- **Every `<input>` has a `<label>`** (wrapping is fine) — it makes the whole row
  clickable and keeps the page accessible.
- **`<button>` always declares `type`.** A bare `<button>` inside a `<form>` submits.
- **The last two lines are always the toast and the module script**, in that order.

### 3.2. `app.js` — behaviour

```js
import * as mod from '/src/v1/path/Module.mjs';

window.mod = mod; // console access: type `mod.` and explore

/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));
```

Rules for the script:

1. **Import from `/src/...`**, never from `dist/` and never with a relative path. The dev
   server maps `/src` to the repository source, so a reload is enough to see a change.
2. **Expose the namespace on `window`** under the module name. It costs one line and turns
   the console into a REPL for the module.
3. **One `el(id)` helper**, defined at the top. Never `document.getElementById` inline —
   the cast lives in one place.
4. **One `render*()` function per section.** Each one reads the DOM, calls the module and
   writes the result. No section reaches into another section's state.
5. **Wrap every module call in `try`/`catch`** and render `error.message`. A playground
   exists to show errors, so a thrown `RangeError` must appear on screen, not only in the
   console.
6. **Never trust the input.** Read it, coerce it, and pass `undefined` for an empty field
   so the module default applies.
7. **`textContent` for text, `innerHTML` only for markup you built**, and always through
   an `escapeHtml()` helper when the value comes from the module.
8. **Section banners** separate the file into named blocks:

```js
/* -------------------------------------------------------------------------- */
/* Catalog search                                                             */
/* -------------------------------------------------------------------------- */
```

9. **`boot()` at the bottom** performs the initial render. Nothing else runs at import
   time except listener registration.

### 3.3. `styles.css` — presentation

Start from the token block below. It is the shared visual language: dark background,
blue accent, monospace for values. Copy it, do not `@import` it.

```css
:root {
  --bg: #16181c;
  --bg-soft: #1e2126;
  --bg-card: #23272e;
  --border: #333941;
  --text: #e8eaed;
  --muted: #9aa3ad;
  --accent: #7aa2f7;
  --accent-soft: rgba(122, 162, 247, 0.15);
  --ok: #6bd48a;
  --warn: #f2c46b;
  --error: #f27a7a;
  --mono: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
}
```

Rules for the stylesheet:

- **Only custom properties for colour.** No `#7aa2f7` outside `:root`.
- **`box-sizing: border-box` on `*`**, `margin: 0` on `body`.
- **Layout with `display: grid` + `repeat(auto-fit, minmax(…, 1fr))`.** No media queries
  for the card grids; they reflow on their own.
- **`rem` for spacing and font size**, `px` only for `1px` borders.
- **The page must be readable at 1280 px wide** without horizontal scroll. Wide content
  (regex source, JSON) goes inside `pre { overflow: auto }`.
- **Class names are semantic**, not visual: `.card`, `.field`, `.hint`, `.verdict`,
  `.meta`. Never `.blue` or `.mt-10`.

---

### 3.4. External imports — use an import map

The dev server only rewrites a fixed list of bare specifiers (`fs`, `fs/promises`, `path`,
`os`, `crypto` — see `nodePolyfills` in [`test/dev-server.mjs`](../dev-server.mjs)) and the
pre-bundled globals (`/__buffer.js`, `/__jquery.js`, `/node_modules`). **Any other bare
specifier fails in the browser** with `Failed to resolve module specifier`.

When the module under test imports a package that the server cannot resolve, do **not** copy
a vendor file into the folder and do **not** add a bundler. Declare the dependency in an
**import map** in `index.html`, before the module script:

```html
<script type="importmap">
  {
    "imports": {
      "events": "https://esm.sh/events@3.3.0"
    }
  }
</script>
<script type="module" src="app.js"></script>
```

Rules for the import map:

- **One `<script type="importmap">` per page**, in `<head>` or before the module script.
  Browsers ignore any map declared after the first module has loaded.
- **Pin an exact version** (`events@3.3.0`, never `events` or `events@latest`). The page
  must keep working when the CDN publishes a new release.
- **Prefer a CDN that serves ESM** — `https://esm.sh/` for Node built-ins and most
  packages, `https://cdn.jsdelivr.net/npm/<pkg>@<version>/+esm` as a fallback.
- **Map only what the page needs.** An import map is not a `package.json`; list the one or
  two specifiers the module actually imports.
- **Say why in a comment.** A one-line HTML comment above the map explaining which import
  forced it saves the next reader a debugging session.
- **The page now needs a network connection.** Mention it in the pull request and prefer a
  module that works offline when there is a choice.

```html
<!-- `src/v1/libs/foo/Bar.mjs` imports the `events` built-in. -->
<script type="importmap">
  {
    "imports": {
      "events": "https://esm.sh/events@3.3.0"
    }
  }
</script>
```

---

## 4. The optional `suite.js`

When the module has behaviour worth asserting, add a fourth file that exports a single
function returning a flat list of results. It must not import anything except types — the
module under test is passed in, so the same file works in the browser and in Node.

```js
/**
 * @typedef {{group:string}|{name:string, pass:boolean, message?:string}} SuiteEntry
 */

/**
 * @param {any} mod The module namespace.
 * @returns {SuiteEntry[]} Flat list of results.
 */
export default function runSuite(mod) {
  /** @type {SuiteEntry[]} */
  const results = [];

  const group = (name) => results.push({ group: name });
  const check = (name, pass, message = '') => results.push({ name, pass: Boolean(pass), message });

  group('feature');
  check('describes the expectation', mod.answer() === 42);

  return results;
}
```

Rules:

- **Group per export**, in the order the documentation lists them.
- **Assert documented values only.** If the docs say `5_225`, assert `5_225`. A test that
  mirrors the implementation proves nothing.
- **`equal(name, thunk, expected)`** takes a thunk so a throwing call is reported as a
  failure instead of aborting the run.
- **`throws(name, thunk, 'RangeError')`** for the error contract.
- **Never mutate shared state without restoring it.** Install a plugin inside `try`, call
  the uninstaller in `finally`.
- **The runner lives in `app.js`** and only renders the array. `suite.js` never touches
  the DOM.

---

## 5. Worked example: `test/html/regexp/Emoji`

This is the reference implementation. Read it before building the next one.

| File         | Lines | Responsibility                                                      |
| :----------- | ----: | :------------------------------------------------------------------ |
| `index.html` |  ~400 | Six `<section class="panel">`, one per export group, plus a tab bar |
| `app.js`     |  ~625 | One `render*()` per panel, one `boot()`                             |
| `styles.css` |  ~510 | The token block plus the shared components                          |
| `suite.js`   |  ~305 | 76 checks, no DOM                                                   |

### 5.1. How the page is organised

```
header            title, source path, live catalog stats
nav.tabs          one button per panel, data-tab="tab-<name>"
main
├── #tab-extract  extractEmojis / parseEmojis / isValidEmoji
├── #tab-regex    findEmojiRegex / emojiRegex / shared constants
├── #tab-search   searchEmojis — every option
├── #tab-groups   listEmojiGroups
├── #tab-plugins  installEmojiPlugin
└── #tab-suite    the automated suite
```

**One panel per export group, one tab per panel.** A module with 12 exports and a module
with 2 both produce a page you can scan, because the tab bar absorbs the difference.

### 5.2. The decisions worth copying

**Tabs are pure CSS toggling.** `activateTab(id)` flips `.active` on the button and on the
panel and writes `location.hash`, so a reload restores the tab and the URL is shareable.
No router, no history library.

**The preset select and the status checkboxes are one control.** `readSelection(preset,
checkboxName)` translates the two widgets into the value the module expects (`false`,
`true`, `'text'` or an array). Every panel that needs a selection calls it, so the
mapping exists once.

**Every panel renders from scratch.** `renderExtract()` reads the DOM, calls the module and
replaces `innerHTML`. There is no diffing and no incremental state, so a bug is always in
one function.

**Quick-action buttons carry their payload in `data-*`.**

```html
<button type="button" data-fill="👩🏽‍💻">ZWJ sequence</button>
<button type="button" data-preset="heart">heart</button>
<button type="button" data-plugin="translation">Load translation</button>
```

```js
for (const button of document.querySelectorAll('[data-fill]')) {
  button.addEventListener('click', () => {
    el('extract-input').value = button.dataset.fill;
    renderExtract();
  });
}
```

One loop per prefix, no `switch`, and adding a case is one line of HTML.

**The search form is read by one `buildSearchOptions()`.** It returns a plain object with
only the fields the user filled in, so an empty input means "no filter" instead of
`undefined` reaching the module. The pagination buttons reuse the object through
`searchState.options` and only re-read the form on submit.

**Errors are rendered, not thrown.** Every module call sits in `try`/`catch` and writes
`error.message` into the panel, because a `RangeError` from an invalid option is exactly
what the page is for.

**The suite renders into a `<ul>`.** `app.js` owns the DOM; `suite.js` returns data. The
summary is `passed / total`, and a failure shows the expected and the actual value on the
same line.

### 5.3. Verification before finishing

```bash
npm run dev
# open http://localhost:3145/regexp/Emoji/
```

- Every tab renders without a console error.
- Every quick-action button changes something visible.
- The suite tab reports `N / N checks passed`.
- Reloading with a `#tab-...` hash restores the tab.
- `npx prettier --check test/html/regexp/Emoji` is clean.

---

## 6. Checklist for a new playground

Copy this into the pull request.

- [ ] Folder is `test/html/<area>/<Module>/` and matches the export name.
- [ ] `index.html` has no inline `<style>`, no inline `<script>`, no `onclick`.
- [ ] Every interactive element has an `id` or a `data-*` hook.
- [ ] `app.js` imports from `/src/...` and exposes the namespace on `window`.
- [ ] Every module call is wrapped in `try`/`catch` and renders the error.
- [ ] `styles.css` starts from the token block and uses no hard-coded colour.
- [ ] Every bare specifier the module imports is either handled by the dev server or
      declared in an `<script type="importmap">` with a pinned version.
- [ ] `suite.js` exists when the module has documented behaviour, and asserts the
      documented values.
- [ ] The page works after a hard reload with no console errors.
- [ ] `npx prettier --write` was run on every new file.
- [ ] The changelog entry for the current `package.json` version mentions the playground.

---

## 7. What not to do

| Do not                                      | Why                                                                    |
| :------------------------------------------ | :--------------------------------------------------------------------- |
| Import from `dist/`                         | The playground must show the source you are editing.                   |
| Add a dependency or a bundler               | The page is served as-is; there is no build step.                      |
| Share a `common.css` between folders        | Deleting one playground must not break another.                        |
| Use `console.log` as the only output        | The result belongs on the page.                                        |
| Leave a `TODO` or a dead button             | A playground is documentation; a dead control lies.                    |
| Assert implementation details in `suite.js` | Assert the documented contract, or the suite breaks on every refactor. |
| Vendor a package by hand                    | Declare it in an `<script type="importmap">` with a pinned version.    |
