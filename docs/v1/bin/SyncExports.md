# Sync Exports (`tiny-sync-exports`)

`tiny-sync-exports` expands the hand maintained `build/exports.json` into
`package.json#exports`, adding a `.js` alias for every entry that declares `types`,
`require` and `import` together.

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

An entry is only aliased when it has all three conditions. The root (`.`), a key that already
ends in `.js` and a wildcard (`./css/*.css`) are copied untouched.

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

## Exit codes

| Code | Meaning                                                      |
| :--: | :----------------------------------------------------------- |
| `0`  | `package.json` is up to date (or was updated).               |
| `1`  | `package.json` is out of date and `--check` was used.        |
| `2`  | The command could not run (missing file, invalid JSON, ...). |

## In this repository

```bash
npm run sync-exports         # node src/v1/bin/syncExports.mjs .
npm run check:sync-exports   # node src/v1/bin/syncExports.mjs . --check
```

`build/exports.json` is the source of truth: edit it, then run `npm run sync-exports` to
rewrite `package.json#exports`. `npm run check:sync-exports` fails the build when the two are
out of sync.
