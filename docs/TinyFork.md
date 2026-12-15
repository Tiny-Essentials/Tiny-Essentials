# 🍴 TinyFork CLI (beta)

> 🏷️ **Since v1.26.0**

TinyFork helps library authors ship selected Tiny Essentials modules with their package.
It reads compiled JavaScript from the installed package, follows relative imports and
writes ESM files plus a copy of `LICENSE`. When the extraction includes the Unicode data
used by `regexp/Emoji`, TinyFork also copies `Unicode-LICENSE.txt` into the output directory.
This applies to individual exports and transitive dependencies.

## Setup

In the consuming project, install the package and the Babel tools used during extraction.

```bash
npm install --save-dev tiny-essentials @babel/parser @babel/traverse @babel/generator @babel/types
npx tiny-essentials-fork --help
```

If Babel packages are missing, TinyFork lists the ones to install.
In a Tiny Essentials checkout, run `npm run build` first. The local command runs the
source CLI against the compiled modules in `dist/`.

```bash
npm run tinyfork -- --out-dir=./vendor/example basics/array
```

## Usage

```text
npx tiny-essentials-fork [--no-color] [--out-dir=path] <target> [target ...]
```

- Use paths relative to `dist/v1/`, with forward slashes and no file extension.
  A directory can resolve to its `index` module. The current default is `v1`.
  An explicit `v1/` selects that API directory within the installed package.
- Append `/name` or `/name1,name2` to select exports. Use `/default` for a default export.
  A whole-module request takes precedence over partial requests for the same file.
- The CLI writes immediately to `./vendor/tiny-essentials` under the working directory.
  Use `--out-dir=path` once, with the equals sign, to change it. Quote the entire option
  if the path contains spaces. Matching files and applicable licenses are overwritten. Unrelated
  files remain in place.
- Colors are automatic on terminals. Use `--no-color` or `NO_COLOR=1` to disable ANSI styling,
  or `FORCE_COLOR=1` to enable it for redirected output. Both opt-outs override `FORCE_COLOR`.
- `-h` and `--help` print help and exit successfully without writing.
  Exit code 0 indicates success. Invalid arguments and extraction errors return 1.
  A write error can leave partial output.

## Examples

Run each example independently. Combine targets in one invocation to keep all selections.

```bash
# Whole module
npx tiny-essentials-fork basics/array

# Two named exports
npx tiny-essentials-fork basics/array/multiplyArrayBlocks,diffArrayList

# One export with an explicit API version
npx tiny-essentials-fork v1/basics/array/multiplyArrayBlocks

# A self-contained static method as a standalone function
npx tiny-essentials-fork libs/array/TinyArrayComparator/generateHash

# Several modules in a custom directory
npx tiny-essentials-fork --out-dir=src/assets/tiny-modules libs/html/TinyHtml basics/array
```

The output mirrors the path below the version directory. After the two-export example,
a module in the working directory can use this import.

```js
import { multiplyArrayBlocks, diffArrayList } from './vendor/tiny-essentials/basics/array.mjs';
```

## JavaScript API

The Node.js ESM API previews the result in memory by default.

```js
import { fork } from 'tiny-essentials/bin/fork';

const targets = ['v1/basics/array/multiplyArrayBlocks,diffArrayList'];
const options = { outDir: './vendor/example' };
const preview = await fork(targets, options);
console.log(preview.files.map(({ path }) => path));
```

After review, use `await fork(targets, { ...options, write: true })` to regenerate the
modules, save them and copy the licenses. The promise rejects on failure. Its result includes
the absolute `outDir`, a boolean `written` and `files`, an array of objects with relative
`path` and generated `code`. The separate `licenses` array lists license filenames in both preview and write mode.

The module exports `fork` as both a named and default export. It also exposes
[plugin events](./v1/bin/events.md), via `events`, and two helpers.

- `parseTarget(target)` returns `targetVersion`, `basePath` and `functionsToExtract`.
  It splits comma-separated names and leaves a single name in the path for resolution.
- `await resolveSourceFile(targetVersion, basePath)` returns `filePath`, `ext` and
  `versionDir`, plus `interceptedFunction` when the last segment selects a single name.

## Workflow for AI agents

1. Preview all targets together with `fork`. Check the generated paths and exports.
2. Review dependencies and choose a dedicated output directory. External packages stay
   external. Static analysis can retain extra code or miss computed imports and side effects.
   Wildcard re-exports can prevent validation of individual names.
3. Write once, inspect the diff and test the generated imports in the consuming project.
   When capturing CLI output, pass `--no-color` and check the exit code.
   Detached static methods can lose access to `this`, private fields or other class members.
   Use the whole module when the method depends on its class.
