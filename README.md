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

* **For Package Developers:** If you are using `tiny-essentials` as a dependency to build another package, we recommend installing it as a development dependency:
  ```bash
  npm install --save-dev tiny-essentials
  ```
  Additionally, utilize the **TinyFork** tool to inject the specific modules you require into your package development.

* **For Application Developers:** If you are integrating `tiny-essentials` into a website or a standalone application, a standard installation is recommended.

* **Optimization:** To ensure the smallest possible bundle size and optimal performance, avoid importing from the root package. Instead, use specific sub-module imports to allow for efficient tree-shaking:
  ```javascript
  // ❌ Avoid this (imports the entire library)
  import { someFunction } from 'tiny-essentials';

  // ✅ Do this (optimized for bundle size)
  import { someFunction } from 'tiny-essentials/basics/module-path';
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

> 💬 *This is a personal recommendation. This project is not sponsored or affiliated with JsStore.*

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