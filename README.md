<div align="center">
<img src="./test/img/banner/tiny-essentials.jpg" alt="banner" />
<p>
    <a href="https://discord.gg/TgHdvJd"><img src="https://img.shields.io/discord/413193536188579841?color=7289da&logo=discord&logoColor=white" alt="Discord server" /></a>
    <a href="https://www.npmjs.com/package/tiny-essentials"><img src="https://img.shields.io/npm/v/tiny-essentials.svg?maxAge=3600" alt="NPM version" /></a>
    <a href="https://www.npmjs.com/package/tiny-essentials"><img src="https://img.shields.io/npm/dt/tiny-essentials.svg?maxAge=3600" alt="NPM downloads" /></a>
</p>
<p>
    <a href="https://donate.stripe.com/00w3cvc1Lgh6bhwfG3cfK05"><img src="https://img.shields.io/badge/donate-stripe-635BFF.svg?logo=stripe&logoColor=white" alt="Stripe" /></a>
    <a href="https://www.patreon.com/JasminDreasond"><img src="https://img.shields.io/badge/donate-patreon-F96854.svg?logo=patreon" alt="Patreon" /></a>
    <a href="https://ko-fi.com/jasmindreasond"><img src="https://img.shields.io/badge/donate-ko%20fi-29ABE0.svg?logo=ko-fi" alt="Ko-Fi" /></a>
    <a href="https://chain.so/address/BTC/bc1qnk7upe44xrsll2tjhy5msg32zpnqxvyysyje2g"><img src="https://img.shields.io/badge/donate-bitcoin-F7931A.svg?logo=bitcoin" alt="Bitcoin" /></a>
    <a href="https://chain.so/address/LTC/ltc1qchk520v4u8334n5dntmgeja55gc5g5rrkgpd4f"><img src="https://img.shields.io/badge/donate-litecoin-345D9D.svg?logo=litecoin" alt="Litecoin" /></a>
</p>
<p>
    <a href="https://nodei.co/npm/tiny-essentials/"><img src="https://nodei.co/npm/tiny-essentials.png?downloads=true&stars=true" alt="npm installnfo" /></a>
</p>
</div>

# 🧩 Tiny Essentials

**Tiny Essentials** is a collection of small, essential scripts designed to be used across various projects. These simple utilities are crafted for speed, ease of use, and versatility.

## ✨ Features

Tiny Essentials provides a wide range of utilities — from array manipulations and time calculations to object helpers and custom tools.  
For the **full list of features and usage examples**, please check the [documentation](./docs).

## 📦 Installation

You can install Tiny Essentials via npm:

```bash
npm install tiny-essentials
```

> 🛠️ **Cloning this repository?** After `npm install`, also run `npm run install:webTemplates` so the `webTemplates` projects install their own dependencies. See the **Development** section below.

### 💡 Best Practices

- **For Package Developers:** If you are using `tiny-essentials` as a dependency to build another package, we recommend installing it as a development dependency:

  ```bash
  npm install --save-dev tiny-essentials
  ```

  Use [TinyFork](./docs/TinyFork.md) to ship selected modules with your package. If your published code imports Tiny Essentials at runtime, declare it as a runtime dependency.

- **For Application Developers:** If you are integrating `tiny-essentials` into a website or a standalone application, a standard installation is recommended.

- **Optimization:** To ensure the smallest possible bundle size and optimal performance, avoid importing from the root package. Instead, use specific sub-module imports to allow for efficient tree-shaking:
  ```javascript
  // ❌ Avoid this (imports the entire library)
  import { someFunction } from 'tiny-essentials';

  // ✅ Do this (optimized for bundle size)
  import { someFunction } from 'tiny-essentials/basics/module-path';
  ```

## 🖥️ Command line tools

Installing the package also gives you a few executables. They run through `npx` and do not
need a global install.

> 💡 These commands are general purpose: they work the same in an application and in a
> library. The only exception is `tiny-essentials-fork`, which is aimed at people
> **publishing a module** — see below.

### 🍴 `tiny-essentials-fork` — copy only what you use

> 👷 **For library and module authors.** This command exists for one scenario: you are
> publishing a package, you want a couple of helpers from Tiny Essentials, and you would
> rather vendor the source than take a runtime dependency. It copies files into your
> repository — if you are writing an application, use the normal `import` instead.

TinyFork uses Babel to trace relative imports and generate ESM modules. The CLI writes
to `./vendor/tiny-essentials` by default and overwrites matching files and `LICENSE`.
Use the [JavaScript API](./docs/TinyFork.md#javascript-api) to preview files in memory.

```bash
npm install --save-dev tiny-essentials @babel/parser @babel/traverse @babel/generator @babel/types
npx tiny-essentials-fork --help

# Run these examples independently.
# a whole module
npx tiny-essentials-fork basics/array

# only two functions out of a module
npx tiny-essentials-fork basics/array/multiplyArrayBlocks,diffArrayList

# a static method, detached as a standalone function
npx tiny-essentials-fork libs/array/TinyArrayComparator/generateHash

# several targets at once, into a custom folder
npx tiny-essentials-fork --out-dir=src/assets/tiny-modules libs/html/TinyHtml basics/array
```

TinyFork uses colors automatically in a terminal. Pass `--no-color` or set `NO_COLOR=1` for plain text.

Paths are relative to the installed API directory (currently `dist/v1/`). Full reference: [**TinyFork CLI**](./docs/TinyFork.md).

All ten commands have [Node.js APIs](./docs/v1/Exports.md#command-apis) with ESM imports and TypeScript declarations.

### 🧰 Other commands

| Command                                           | What it does                                                         |
| :------------------------------------------------ | :------------------------------------------------------------------- |
| `npx tiny-browse [query]`                         | Finds modules by symbol, command, alias, path or summary.            |
| `npx tiny-edit <command>`                         | Inspects and edits files and manages comments and tasks.             |
| `npx tiny-verify-hash <referenceDir> <targetDir>` | Compares two folders file by file and shows where they diverge.      |
| `npx tiny-check-exports [dir]`                    | Fails when a path in `package.json#exports` does not exist.          |
| `npx tiny-sync-exports [dir]`                     | Expands `build/exports.json` into `package.json#exports`.            |
| `npx tiny-check-since [dir]`                      | Checks or adds release markers for symbols and Markdown guides.      |
| `npx tiny-remove-since [dir]`                     | Removes JSDoc or Markdown release markers. Preview with `--dry-run`. |
| `npx tiny-jsdoc [path...] <command>`              | Queries, edits and reports the JSDoc blocks of a tree.               |
| `npx tiny-trace-usage <file...>`                  | Traces dependencies of top-level declarations and imports.           |

[`tiny-browse`](./docs/v1/bin/Browse.md) reads the installed package's `dist/api.json`.
For example, `npx tiny-browse shuffleArray --exact --json` returns
`tiny-essentials/basics/array` in `matches[0].specifier`. Omit the query to list
modules or use `--no-color` for plain text.

`tiny-verify-hash` needs both folders. `tiny-check-exports`, `tiny-sync-exports`,
`tiny-check-since`, `tiny-remove-since` and `tiny-jsdoc` default to the current directory.
For Markdown, [check](./docs/v1/bin/CheckSince.md#markdown-documents) and
[remove](./docs/v1/bin/RemoveSince.md#markdown-documents) use one HTML comment per
document by default. Pass the same `--markdown-format` to both commands for visible
release lines. This repository's `:docs` scripts supply the template automatically.

[`tiny-trace-usage`](./docs/v1/bin/TraceUsage.md#json-dependency-tree) requires an entry file.
Use `--json --tree` to group direct dependencies by file and see each item's type.
By default, the tracer stops at package imports. Add [`--follow-external`](./docs/v1/bin/TraceUsage.md#following-external-packages)
to inspect installed packages in text, full JSON or tree output.

```bash
npx tiny-browse --group bin --no-color
npx tiny-verify-hash ../clone/dist ./dist
npx tiny-check-exports
npx tiny-sync-exports
npx tiny-check-since --members
npx tiny-remove-since --dry-run
npx tiny-jsdoc src coverage --check
npx tiny-trace-usage src/index.mjs --function example1 --json --tree
npx tiny-trace-usage src/index.mjs --function example1 --follow-external --only files,imports
```

## 🧪 Module Versions

The core version of Tiny Essentials (version 1) is located in the folder [`/src/v1`](./src/v1).

A detailed README is available inside the [`v1`](./src/v1) folder, which contains a full description of all utility modules and their functionalities.  
We recommend checking it out if you want to see all available tools in this version and how to use them individually or collectively via the `index.mjs` global module.

## 📚 Documentation

Looking for detailed module explanations and usage examples?
Check out the full documentation here:

👉 [Go to docs page](./docs/v1/README.md)

---

## 🤖 Using an AI agent?

This package is designed to be explored by coding agents (Roo Code, Cline, Copilot,
Cursor, Codex, …). Point your agent at the right file and it will not need to guess:

| File                       | What it is                                                        |
| :------------------------- | :---------------------------------------------------------------- |
| [`llms.txt`](./llms.txt)   | [llms.txt](https://llmstxt.org/) index of the repository.         |
| [`AGENTS.md`](./AGENTS.md) | How the repository is organized and how to change it.             |
| `dist/llms.txt`            | Index of **every** published entrypoint, with a one line summary. |
| `dist/llms-full.txt`       | Every documentation page in a single file.                        |
| `dist/AGENTS.md`           | Usage guide generated for the installed version.                  |
| `dist/api.json`            | Machine readable index: subpaths, symbols, types and docs.        |

The `dist/` files are generated by the build (`npm run docs:llm`) from
`package.json#exports` and the `docs/` folder, so they never drift from the code. Inside
an installed package they live under `node_modules/tiny-essentials/dist/`, next to the
`docs/` folder they link to. The two root files are written by hand and are not published.

---

## 📦 More Tiny Essentials Modules

- 🤖 [**tiny-ai-api**](https://github.com/Tiny-Essentials/Tiny-AI-API) — Minimal AI API wrapper.
- 🎲 [**tiny-dices**](https://github.com/Tiny-Essentials/Tiny-Dices) — Simple dice and randomness utilities.
- 🔐 [**tiny-crypto-suite**](https://github.com/Tiny-Essentials/Tiny-Crypto-Suite) — Lightweight cryptography toolkit.
- 🖥️ [**tiny-server-essentials**](https://github.com/Tiny-Essentials/Tiny-Server-Essentials) — Node.js server utilities.
- 🪟 [**tiny-electron-essentials**](https://github.com/Tiny-Essentials/Tiny-Electron-Essentials) — Essential tools for Electron apps.
- 🗃️ [**puddysql**](https://github.com/Tiny-Essentials/PuddySQL) — Smart SQL engine for structured data, tags, and advanced queries.
- 📢 [**my-tiny-events**](https://github.com/Tiny-Essentials/My-Tiny-Events) — A event emitter system for JavaScript, inspired by Node.js EventEmitter with support for multi-event handling and listener management.

---

### 🔧 Recommended Tool: **JsStore**

Although not part of Tiny Essentials, we recommend using [**JsStore**](https://www.npmjs.com/package/jsstore) if you're looking for a well-maintained and developer-friendly solution to interact with **IndexedDB** using SQL-like syntax.

> 💬 _This is a personal recommendation. This project is not sponsored or affiliated with JsStore._

---

## 🗃️ Legacy Code

The scripts previously maintained in this repository have been migrated to the following location:

👉 https://github.com/Tiny-Essentials/Tiny-Essentials-Legacy

This includes modules such as:

- `@tinypudding/firebase-lib`
- `@tinypudding/discord-oauth2`
- `@tinypudding/mysql-connector`
- `@tinypudding/puddy-lib`

These modules are preserved for backwards compatibility and may not receive further active development.

---

## 🛠️ Development

Clone the repository and install the root dependencies:

```bash
npm install
```

> ⚠️ **Important:** the folders inside [`src/v1/webTemplates`](./src/v1/webTemplates) are self-contained projects, each one with its own `package.json` and `node_modules`. The root `npm install` does **not** install their dependencies.

So, right after `npm install`, also run:

```bash
npm run install:webTemplates
```

This script walks `src/v1/webTemplates`, finds every folder with a `package.json` and runs `npm install` inside it. Without this step the build and the tests that depend on those templates will fail.

Useful options:

```bash
npm run install:webTemplates -- --dry-run      # only list the projects
npm run install:webTemplates -- --production   # skip devDependencies
npm run install:webTemplates -- --strict       # fail on the first error
```

## 🤝 Contributions

Feel free to fork, contribute, and create pull requests for improvements! Whether it's a bug fix or an additional feature, contributions are always welcome.

## 📝 License

This project is licensed under the LGPL-3.0 License - see the [LICENSE](LICENSE) file for details.

### 💡 Credits

This project was inspired by the need for lightweight, reusable code that can be used across many different kinds of applications. Contributions and suggestions are always appreciated!

> 🧠 **Note**: This documentation was written by [ChatGPT](https://openai.com/chatgpt), [Gemini](https://gemini.google.com), and [DeepSeek v4.1 Flash](https://huggingface.co/deepseek-ai/DeepSeek-V4-Flash), based on the project structure and descriptions provided by the repository author.  
> If you find any inaccuracies or need improvements, feel free to contribute or open an issue!

---

<div align="center">
<a href="./test/img/"><img src="./test/img/5ec92aff-7a9d-4b86-bcc3-fe715def537a.png" height="300" /></a>
<br/>
Made with tiny love!
</div>
