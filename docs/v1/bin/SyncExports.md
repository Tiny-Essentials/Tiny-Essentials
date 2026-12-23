# Sync Exports (`tiny-sync-exports`)

> 🏷️ **Since v1.30.7**

`tiny-sync-exports` reads `build/exports.json` and its optional `$include` tree, generates
aliases for eligible subpaths and replaces the entire `exports` field in an existing
`package.json`. Running it without a mode flag can write to disk.

## JavaScript API

```js
import { syncExports } from 'tiny-essentials/bin/syncExports';

const preview = syncExports({ cwd: '.' });
console.log(preview.changed, preview.exports);
```

The result includes `changed`, `written` and the expanded `exports`. Pass `write: true` to
update the manifest. The `source` and `package` paths resolve from `cwd`.
Use `readExportsTree(absolutePath)` and `expandExports(tree.source)` to work without a manifest.

## Workflow for AI agents

1. **Identify the package and the task.** Inspect pending changes, the manifest and the
   source tree. For a review, use only the two read-only commands below. In a project
   with `tiny-essentials` installed locally, replace `./packages/api` with the package
   directory. Omitting it selects the current directory. The CLI does not search parents.

   ```bash
   npx tiny-sync-exports ./packages/api --stdout
   npx tiny-sync-exports ./packages/api --check
   ```

   In the Tiny Essentials repository, use the [local scripts](#inside-the-tiny-essentials-repository)
   instead. Keep the same directory, `--source` and `--package` selections across runs.
   Relative option paths start at the selected directory.

2. **Preview the map.** Capture stdout, stderr and the exit code separately. Parse
   `--stdout` output as one JSON object only on exit 0. Compare it with the manifest’s
   current `exports`. Check for unexpected removals, changed targets, exclusions and
   aliases. An empty object would clear all existing entries. A preview skips reading
   the manifest, even with `--package`. **Run the modes separately** because `--stdout`
   takes precedence over `--check`.

3. **Check synchronization.** With `--check`, exit 0 means the manifest already matches.
   Exit 1 means it would change. The CLI serializes the entire manifest with two-space
   indentation and a final newline, so formatting or key order alone can cause exit 1.
   On exit 2, inspect stderr and resolve the input or I/O error. Treat unexpected
   statuses or invalid preview output as inconclusive. For a review, stop here and
   report the paths, status and differences.

4. **Apply requested changes.** Edit the source map that owns each entry. Preview again
   after edits. Preserve unrelated manifest changes and account for any exports that
   exist only in the manifest before writing. When synchronization is requested and
   the check reports a difference, run the write command once, then verify.

   ```bash
   npx tiny-sync-exports ./packages/api
   git diff -- ./packages/api/package.json
   npx tiny-sync-exports ./packages/api --check
   ```

5. **Report the result.** Confirm the intended manifest changed as expected and the
   final check exited 0. Synchronization does not verify that exported files exist.
   For target validation, build the package and follow the
   [tiny-check-exports workflow](./CheckExports.md#workflow-for-ai-agents).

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

### Including whole directories

To load every JSON map under `build/exports/`, put this in `build/exports.json`.
Keep any local export entries alongside `$include`.

```json
{ "$include": "./exports/" }
```

You can mix files and directories, for example
`{ "$include": ["./exports/basics.json", "./exports/libs/"] }`.
A trailing slash is optional. The root `--source` still points to a file.

- Each directory is visited depth-first, sorting file and directory names together by
  UTF-16 code unit order at each level. Explicit lists keep their declared order.
- Discovery includes regular files ending in `.json` and skips symbolic links and other
  files. Empty directories contribute no entries. Use dedicated directories because
  every matching file is treated as an export map.
- Overlapping paths are processed once. Including a directory containing the current
  map creates a cycle. Separate files declaring the same export key cause an error.
- When replacing an explicit list, compare the preview with the current map, including
  key order. Review additions and removals whenever files move into or out of the tree.

## Compact entries

Use one directive per entry with an extensionless output path relative to the package.
These optional forms work in included maps, the CLI, `syncExports()` and `expandExports()`.

```json
{
  ".": { "$module": "./dist/index" },
  "./cli": { "$esm": "./dist/cli" },
  "./media": { "$universal": "./dist/media/{env}/index" },
  "./standalone": { "$variant": "./dist/standalone" }
}
```

| Directive    | Generated targets                                                   |
| ------------ | ------------------------------------------------------------------- |
| `$module`    | `types` (.d.mts), `require` (.cjs), `import` (.mjs)                 |
| `$esm`       | `types` and `import` only                                           |
| `$variant`   | Same as `$module` with a final ESM `default`                        |
| `$universal` | Replaces `{env}` with `Browser` and `Node` and builds both variants |

For `./media`, the conditions are `browser`, `node`, then the Browser variant's
`types`, `require`, `import` and `default`. The command also generates `./media/Node`
and `./media/Browser`. An explicit subpath keeps its own value and position without
changing the base conditions. Aliases are added last, respecting explicit aliases.

Keep ordinary strings, arrays and full condition objects for custom targets.
Mixing a directive with other fields or omitting `{env}` from a universal path fails
before writing. Use `--stdout` to review the complete result.

## Which extension the alias receives

An eligible entry has a string `types` target and at least one string `import` or
`require` target directly on the same object. Nested conditions are not inspected.
The following table counts only string targets.

| Conditions              | Alias       | Example             |
| :---------------------- | :---------- | :------------------ |
| `require` + `import`    | `<key>.js`  | `./basics/array.js` |
| `import` (no `require`) | `<key>.mjs` | `./bin/jsdoc.mjs`   |
| `require` (no `import`) | `<key>.cjs` | `./legacy/only.cjs` |

An entry without `types`, without any runtime condition, or whose key already ends in `.js`,
`.mjs` or `.cjs` is copied untouched. The same goes for the root (`.`) and for keys ending in `/` or containing `*`.
An explicit alias, even one set to `null`, is preserved.

## Why the alias exists

A consumer may import `tiny-essentials/basics/array.js`. An export pattern mapping
`./basics/*` to `./dist/v1/basics/*.mjs` would capture `array.js` and resolve to
`array.js.mjs`. An explicit alias lets both spellings resolve to the same targets.
For example, this source entry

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
| `--quiet`          | Suppress success messages. Preview JSON is still printed.                  |
| `--no-color`       | Disable ANSI colors.                                                       |
| `--help`, `-h`     | Show the help message.                                                     |
| `--version`, `-v`  | Show the version of the command.                                           |

Each source map and the manifest must be JSON objects. When checking or updating a manifest, the source and
destination must refer to different files, including through links. Unknown options, extra
directories and missing option values cause exit code 2 before any write. For a filename
starting with a dash, use an explicit path such as `--source ./-exports.json` or the inline
form `--source=-exports.json`.

## Exit codes

| Code | Meaning                                                               |
| :--: | :-------------------------------------------------------------------- |
| `0`  | The selected operation succeeded, including preview, help or version. |
| `1`  | `package.json` is out of date and `--check` was used.                 |
| `2`  | The command could not run (missing file, invalid JSON, ...).          |

## Inside the Tiny Essentials repository

From the repository root, use the source scripts. The first two commands are read-only.
Use `--silent` to keep npm banners out of the JSON stream.

```bash
npm run --silent sync-exports -- --stdout
npm run check:sync-exports
```

For a requested update, edit `build/exports.json` or the relevant included file and
review the preview before applying the change.

```bash
npm run sync-exports
git diff -- package.json
npm run check:sync-exports
```

These scripts already pass `.` as the directory. To inspect another package with the
local source, use `node src/v1/bin/syncExports.mjs ./packages/api --stdout`.
