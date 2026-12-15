# Trace Usage (`tiny-trace-usage`)

> 🏷️ **Since v1.30.6**

Use `tiny-trace-usage` to investigate **which declarations and imports a piece of JavaScript
depends on**. It reads source files without executing them. The search goes from a declaration
to its dependencies. To find callers, search for references separately.

> **Beta.** The interface may change. Normal traces print a beta notice to stderr unless
> `--quiet` is set. Check the exit code to distinguish a warning from a failure.

## JavaScript API

```js
import { traceUsage } from 'tiny-essentials/bin/traceUsage';

const result = traceUsage(['src/orders.mjs'], { functions: ['submitOrder'] });
console.log(result.files, result.missing);
```

Paths resolve from `cwd`. Omit `functions` to start from all top-level declarations.
Use `extensions` and `maxDepth` to control resolution and `query` to filter the declarations
reached. Set [`followExternal: true`](#following-external-packages) on `traceUsage()` to
include installed packages before formatting the result. Missing names appear in `missing`. The module also exports `trace`, `parseModule`,
`tokenize`, `renderReport` and `toJson(result, root, options)`. Pass the original trace result to
`toJson`. The formatter uses `root` for relative paths and returns a JavaScript value.
Use `JSON.stringify` to serialize it.

## JSON dependency tree

Use `--json --tree` to get an array of selected declarations. Using `--tree` alone exits
with code 2. In JavaScript, pass `{ tree: true }` to the JSON formatter.

```bash
npx tiny-trace-usage src/orders.mjs -f submitOrder --json --tree
```

```js
import { traceUsage, toJson } from 'tiny-essentials/bin/traceUsage';

const result = traceUsage(['src/orders.mjs'], { functions: ['submitOrder'] });
const tree = toJson(result, process.cwd(), { tree: true });
```

The tree replaces the full report with an array of roots. Each node has `name`, `type`,
`file` and `tree`. Each inner array of `tree` groups direct dependencies by file.
Use `node.tree.flat()` to iterate over all immediate children.

For example, these two files produce the tree below. The constant and class share one
group. The Node import appears in a separate group under its original name.

```js
// src/orders.mjs
import { Order, baseDir } from './settings.mjs';
import { join as makePath } from 'node:path';

export function submitOrder(id) {
  return new Order(makePath(baseDir, id));
}
```

```js
// src/settings.mjs
export class Order {}
export const baseDir = 'orders';
```

```json
[
  {
    "name": "submitOrder",
    "type": "function",
    "file": "src/orders.mjs",
    "tree": [
      [
        { "name": "Order", "type": "class", "file": "src/settings.mjs", "tree": [] },
        { "name": "baseDir", "type": "const", "file": "src/settings.mjs", "tree": [] }
      ],
      [{ "name": "join", "type": "builtin", "file": "node:path", "tree": [] }]
    ]
  }
]
```

The tree follows static references,
including values used without a call. For declarations, `type` is `function`, `class`, `const`,
`let` or `var`. An arrow function assigned to a constant has type `const`.

Imports without a matching declaration appear as leaves. Named imports use the original
name. Default and whole namespace imports use the local binding name.

| `type`       | Meaning                                                 | `file`                               |
| ------------ | ------------------------------------------------------- | ------------------------------------ |
| `builtin`    | Node builtin                                            | Original specifier, e.g. `node:path` |
| `external`   | Package dependency                                      | Original specifier including subpath |
| `unresolved` | Missing import target                                   | Original specifier                   |
| `import`     | Internal binding without a traceable declaration        | Relative path                        |
| `module`     | Internal import without bindings, such as a side effect | Relative path                        |

Imports without bindings apply to the whole module and appear under its declarations.
Named bindings appear only under declarations that reference them.
Filters prune branches. Leaves and references back to an ancestor have an empty `tree`.
Shared dependencies expand independently on each path, so large graphs can produce large reports.

## Following external packages

By default, the tracer records package imports without reading their source. In tree
mode, a package import ends the branch. For example, `import { run } from 'tools'`
produces `{ "name": "run", "type": "external", "file": "tools", "tree": [] }` when
the selected declaration uses `run`. To inspect installed packages, enable traversal
when collecting the trace. `--follow-external` works with text, full JSON and JSON trees.
Declaration filters apply to package files too. Use `--only` and `--hide` to select text sections.

```bash
npx tiny-trace-usage src/orders.mjs -f submitOrder --follow-external --only files,imports
npx tiny-trace-usage src/orders.mjs -f submitOrder --follow-external --json
npx tiny-trace-usage src/orders.mjs -f submitOrder --follow-external --json --tree
```

```js
import { traceUsage, toJson } from 'tiny-essentials/bin/traceUsage';

const result = traceUsage(['src/orders.mjs'], {
  functions: ['submitOrder'],
  followExternal: true,
});
const report = toJson(result, process.cwd());
const tree = toJson(result, process.cwd(), { tree: true });
```

The tracer reads installed files without executing them. Text and full JSON reports list
reached package files alongside project files. The internal file count excludes package
files, and the external module count tracks distinct package names. For example, one
project file importing two files from one package can produce three entries in `files`
with `summary.internalFiles` equal to 1 and `summary.externalModules` equal to 1.

In a tree, a resolved declaration shows its type and path relative to the report root.
Traversal continues through its dependencies, including other packages. Node builtins,
missing packages and bindings without a matching declaration remain leaves. Complex
conditional exports and CommonJS modules may prevent expansion. Set `maxDepth` in the
JavaScript API to limit import traversal on large projects.

## Workflow for AI agents

Use the local binary in a project with `tiny-essentials` installed. The examples below assume
`src/orders.mjs` declares `submitOrder`. Substitute the actual path and declaration name.

1. **Locate the entry point.** Read the target file and check existing changes. Supply at least
   one file. Choose the top-level declaration that contains the behavior under investigation.
   For a method, start with its class. For a re-export, locate the defining module.
2. **Start with a small report.** Use `-f` with the exact, case-sensitive name. Inspect files
   and imports before requesting snippets. Omit `-f` to inspect all top-level declarations
   when the entry name is uncertain.

   ```bash
   npx tiny-trace-usage src/orders.mjs -f submitOrder --only files,imports --no-color
   ```

3. **Choose whether to follow packages.** If the investigation depends on installed code,
   repeat the trace with `--follow-external`. Check the package path and declaration in the
   files section. A package label can appear even when the package is missing. Keep the
   same traversal option when switching formats or comparing results.

4. **Capture structured evidence.** For automation, capture stdout and stderr separately.
   Check the exit code before parsing stdout. With code `1`, verify the missing names against
   the entry files. With code `2`, check paths, option values and section names. With code
   `0`, verify the expected file and declaration in `files[].declarations[]` before relying
   on the result. Use an unfiltered trace for this check.

   ```bash
   npx tiny-trace-usage src/orders.mjs -f submitOrder --json
   ```

   The full JSON report includes source even without `--source`. Keep it local and extract only
   the fields needed for the task. Avoid `--quiet` when collecting JSON. It suppresses stdout.

5. **Verify the dependency path.** Run the same command with `--json --tree` to follow
   individual declarations. Check each root's `file`, `name` and `type`, then descend through
   `tree[][]`. For source and line numbers, return to the full JSON report. Read `files[].via` for one route to each file and inspect
   `files[].imports[].bindings` for local aliases. Compare the reported lines with the current
   source. Check unresolved relative imports, dynamic loading and indirect calls manually.
   A missing edge alone cannot establish that code is unused or safe to remove.
6. **Report or verify changes.** For a review, cite the entry, relevant files and lines, and
   any uncertainty. If an edit was requested, rerun the same trace after editing, compare
   declarations and imports, then run the relevant tests.

### Inside the Tiny Essentials repository

Run the source through npm. Use `--silent` to keep npm's script banner out of stdout.
These commands trace the implementation of the tracer itself.

```bash
npm run trace-usage -- src/v1/bin/traceUsage/tracer.mjs -f trace --only files,imports --no-color
npm run --silent trace-usage -- src/v1/bin/traceUsage/tracer.mjs -f trace --json
npm run --silent trace-usage -- src/v1/bin/traceUsage/tracer.mjs -f trace --json --tree
```

Look for `trace` and its local helper `safeParse` in `tracer.mjs`, then follow `parseModule`
to `parser.mjs`. In the tree, `safeParse` also references `readFileSync` from `node:fs`,
which appears as a `builtin` leaf.

## What the report shows

1. **Files** — files reached by the trace, with the declarations
   that were reached and the line range each one occupies. When a declaration has a JSDoc block the
   range starts at the `/**` of the block and the entry is marked `(with JSDoc)`.
2. **Summary** — how many internal files, external modules and Node builtins feed the script.
3. **Imports** — every import used by the reached declarations, with the specifier, the line range
   of the statement and the local names it binds.
4. **External modules** — bare package imports and modules under `node_modules`, printed with the special
   `@node_modules/<name>` prefix.
5. **Node builtins** — `node:fs`, `node:path`, ... printed with the `@node:` prefix.
6. **Source** — opt-in (`--source` or `--only source`). Prints declaration snippets with attached JSDoc.

In the full JSON report (`--json` alone), `summary` contains `internalFiles`, `externalModules` and `nodeBuiltins`.
Each declaration has `startLine`, `endLine`, `jsdocStartLine` and `source`. For a range
including documentation, use `jsdocStartLine ?? startLine`. Lines are one-based.
The `externals` and `builtins` arrays record the first importer of each distinct display name.
An external package label does not confirm installation.

## Options

| Option              | Description                                                                                                          |
| :------------------ | :------------------------------------------------------------------------------------------------------------------- |
| `--function`, `-f`  | Exact top-level name. Repeat or separate names with commas. Omit to trace all declarations.                          |
| `--only <list>`     | Text sections. Default excludes source. Values: `files`, `counts`, `imports`, `externals`, `builtins`, `source`.     |
| `--hide <list>`     | Hide text sections after applying `--only` and `--source`.                                                           |
| `--ext <list>`      | Extensions tried when an import has no extension. Comma separated. Default: `.mjs,.js,.cjs,.mts,.cts,.ts,.jsx,.tsx`. |
| `--kind <kind>`     | Only declarations of this kind. Repeatable, comma separated, aliases accepted.                                       |
| `--not-kind <k>`    | Exclude this kind. Repeatable.                                                                                       |
| `--name <pat>`      | Substring or `/regex/` matched against the declaration name.                                                         |
| `--in <name>`       | Match the declaration’s own name exactly, ignoring case.                                                             |
| `--modifier <m>`    | The declaration must carry this modifier.                                                                            |
| `--source`          | Also print the source of every detected item. Off by default.                                                        |
| `--no-ranges`       | Do not print the line range of each declaration.                                                                     |
| `--follow-external` | Follow installed packages recursively in any output format.                                                          |
| `--tree`            | Return an array of typed dependency trees without source, ranges or summary. Requires `--json`.                      |
| `--json`            | Print the full JSON report with source and ranges by default. Add `--tree` for nested dependencies.                  |
| `--quiet`           | Only print errors.                                                                                                   |
| `--no-color`        | Disable ANSI colors.                                                                                                 |
| `--cwd <dir>`       | Display paths relative to this folder. Input files resolve from the working directory.                               |
| `--help`, `-h`      | Show the help message.                                                                                               |
| `--version`, `-v`   | Show the version of the command.                                                                                     |

## Filtering the declarations

`--kind`, `--not-kind`, `--name`, `--in` and `--modifier` accept the same query language as
[`tiny-jsdoc`](./JsDoc-Manager.md) — the full reference is [**The filter language**](./Filters.md).
Files left without declarations are dropped from the report.

```bash
npx tiny-trace-usage src/index.mjs --kind function
npx tiny-trace-usage src/index.mjs --kind class --name Router
npx tiny-trace-usage src/index.mjs --not-kind const
```

Filters apply **after** traversal. In the full report, external modules and builtins still
reflect the original trace. In tree mode, removing a declaration also removes that branch.
For example, `-f submitOrder --kind class --json --tree` returns `[]` with exit code `0`
because the selected root is a function. Import categories like `builtin` are tree labels,
not declaration kinds. Repeated kinds use OR and repeated modifiers use AND.

> **`--in` is different here.** The tracer only reports top-level declarations, so there is no
> enclosing scope to match against. `--in <name>` therefore keeps the declarations whose **own**
> name is `<name>`, which is the only useful meaning for a flat list.

## Exit codes

| Code | Meaning                                                        |
| :--: | :------------------------------------------------------------- |
| `0`  | The trace finished.                                            |
| `1`  | At least one requested name was absent from all entry files.   |
| `2`  | Invalid input such as a missing entry file or unknown section. |

## How the trace works

The command never evaluates the file it inspects. It tokenizes the source, extracts the top-level
declarations and the `import` / `export ... from` statements, and then follows two kinds of edges:

- **local** — an identifier used by the body that matches another top-level declaration of the same
  file;
- **import** — an identifier used by the body that was bound by an `import` statement, which pulls
  the target module into the graph.

Each requested name must exist in at least one entry file. The command reports missing names
with exit code `1` before printing the graph. Output filters apply after name resolution.
`--quiet` suppresses JSON output too, and `--no-ranges` also applies to source headings.

The tracer follows local helpers recursively and merges requests for different exports of the
same module. Cycles terminate when no new names are requested. The full report lists each module once.
For namespace imports, a static access such as `api.read()` selects the named member. Passing
the namespace itself or indexing it dynamically can include the entire target module.

The token-based analysis recognizes template substitutions, simple function and arrow parameters,
and comma-separated variable names. Nested scopes and destructuring can still produce imprecise
results. Dynamic `import()` and CommonJS `require()` calls are outside the static import scan.
Unresolved imports can appear without a matching file. By default, traversal follows up to 200 levels of imports. A successful exit does not guarantee a complete graph.
