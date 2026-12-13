# Sync Exports (`tiny-sync-exports`)

`tiny-sync-exports` expands the hand maintained `build/exports.json` into
`package.json#exports`, adding an extensioned alias for every entry that declares `types`.

```bash
npx tiny-sync-exports                     # use the current directory
npx tiny-sync-exports ./packages/api      # use another folder
npx tiny-sync-exports --check             # fail when package.json is stale
npx tiny-sync-exports --stdout            # print the expanded map
npx tiny-sync-exports --source other.json # use another source file
```

The folder is optional and defaults to the current working directory, so the command behaves the
same whether it runs from the repository root or from a sub folder. `--source` and `--package`
are resolved relative to that folder.

## Splitting exports across files

Use `$include` at the top level of any source map. It accepts one path or an ordered list
of paths. Relative paths start from the directory containing that map. Export targets
such as `./dist/one.mjs` stay relative to the package root.

**`build/exports.json`**

```json
{
  "$include": ["./example/file1.json", "./example/file3.json"],
  ".": "./dist/index.mjs"
}
```

**`build/example/file1.json`**

```json
{ "./one": "./dist/one.mjs" }
```

**`build/example/file3.json`**

```json
{
  "$include": "./file2.json",
  "./three": "./dist/three.mjs"
}
```

**`build/example/file2.json`**

```json
{ "./two": { "types": "./dist/two.d.mts", "import": "./dist/two.mjs" } }
```

Run `npx tiny-sync-exports --stdout` to preview the combined map. The command visits
children in order before adding local entries and reads shared files once. It generates
aliases after merging, so an explicit alias anywhere in the tree takes precedence.
Here the result contains `./one`, `./two.mjs`, `./two`, `./three` and `.`.

Only the manifest is updated. Source files remain unchanged and `$include` is omitted
from the result. Use `--check` to detect changes at any depth. Cycles, duplicate export
keys across files, unreadable or invalid maps and destinations pointing to any input
file stop the command with exit code 2 before writing.

## Which extension the alias receives

The extension follows the runtime conditions the entry declares, so the alias never shadows a
module of the other module system:

| Conditions              | Alias       | Example             |
| :---------------------- | :---------- | :------------------ |
| `require` + `import`    | `<key>.js`  | `./basics/array.js` |
| `import` (no `require`) | `<key>.mjs` | `./bin/jsdoc.mjs`   |
| `require` (no `import`) | `<key>.cjs` | `./legacy/only.cjs` |

An entry without `types`, without any runtime condition, or whose key already ends in `.js`,
`.mjs` or `.cjs` is copied untouched. The same goes for the root (`.`) and for wildcards
(`./css/*.css`).

## Why the alias exists

TypeScript with `moduleResolution: "NodeNext"` (and the bundlers that mimic it) rewrites
`./foo.ts` to `./foo.js` in the emitted code, so a consumer ends up importing
`tiny-essentials/basics/array.js`. A wildcard entry captures `array.js` verbatim and Node
looks for `array.js.mjs`, which does not exist.

The fix is to declare the `.js` key explicitly. Instead of writing both keys by hand for the
whole package, the source of truth (`build/exports.json`) declares the entry once and this
command emits the alias:

```json
{
  "./basics/array": {
    "types": "./dist/v1/basics/array.d.mts",
    "require": "./dist/v1/basics/array.cjs",
    "import": "./dist/v1/basics/array.mjs"
  }
}
```

becomes

```json
{
  "./basics/array.js": {
    "types": "./dist/v1/basics/array.d.mts",
    "require": "./dist/v1/basics/array.cjs",
    "import": "./dist/v1/basics/array.mjs"
  },
  "./basics/array": {
    "types": "./dist/v1/basics/array.d.mts",
    "require": "./dist/v1/basics/array.cjs",
    "import": "./dist/v1/basics/array.mjs"
  }
}
```

## Options

| Option             | Description                                                                |
| :----------------- | :------------------------------------------------------------------------- |
| `<dir>`            | Folder to process. Default: the current working directory.                 |
| `--source <file>`  | Source JSON, relative to the folder. Default: `build/exports.json`.        |
| `--package <file>` | `package.json` to update, relative to the folder. Default: `package.json`. |
| `--stdout`         | Print the expanded exports instead of writing.                             |
| `--check`          | Exit with code `1` when `package.json` is out of date.                     |
| `--quiet`          | Only print errors.                                                         |
| `--no-color`       | Disable ANSI colors.                                                       |
| `--help`, `-h`     | Show the help message.                                                     |
| `--version`, `-v`  | Show the version of the command.                                           |

Both JSON files must contain objects. When checking or updating a manifest, the source and
destination must refer to different files, including through links. Unknown options, extra
directories and missing option values cause exit code 2 before any write. For a filename
starting with a dash, use an explicit path such as `--source ./-exports.json` or the inline
form `--source=-exports.json`.

## Exit codes

| Code | Meaning                                                      |
| :--: | :----------------------------------------------------------- |
| `0`  | `package.json` is up to date (or was updated).               |
| `1`  | `package.json` is out of date and `--check` was used.        |
| `2`  | The command could not run (missing file, invalid JSON, ...). |

## Inside the Tiny Essentials repository

```bash
npm run sync-exports         # node src/v1/bin/syncExports.mjs .
npm run check:sync-exports   # node src/v1/bin/syncExports.mjs . --check
```

`build/exports.json` is the source of truth: edit it, then run `npm run sync-exports` to
rewrite `package.json#exports`. `npm run check:sync-exports` fails the build when the two are
out of sync.
