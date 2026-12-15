# Check Exports (`tiny-check-exports`)

> 🏷️ **Since v1.30.3**

After building the package, use `tiny-check-exports` to check declared export targets
on disk. It checks each condition and array entry. A wildcard needs at least one matching
file. The command does not import modules or inspect the contents of an npm tarball.

With `tiny-essentials` installed locally, run the binary from the project root.

```bash
npx tiny-check-exports                     # validate the package.json of the current folder
npx tiny-check-exports ./packages/api      # validate another folder
npx tiny-check-exports --cwd ../my-lib     # same thing, explicit
npx tiny-check-exports --json              # machine readable report
```

The command is a thin wrapper around [`TinyPkgExportValidator`](../libs/tools/TinyPkgExportValidator.md):
it resolves the folder, loads the validator and turns the result into an exit code, so it can be
used in CI and in a `prepublishOnly` hook.

## JavaScript API

```js
import { checkExports } from 'tiny-essentials/bin/checkExports';

const report = await checkExports({ cwd: '.' });
console.log(
  report.ok,
  report.results.filter((item) => !item.valid),
);
```

The promise resolves to the [JSON report](#json-output), including invalid targets.
Set `package` to select another manifest relative to `cwd`. For custom validation use
the named export `TinyPkgExportValidator`.

## Workflow for AI agents

1. **Identify the package.** Locate its manifest and expected build outputs. If the targets
   are generated, run the package’s build first or record that the artifacts may be stale.
   In a monorepo, select the package explicitly. Run one check per manifest.
2. **Request JSON.** Capture stdout and stderr separately and preserve the exit code.
   Choose the command for your environment. Replace the example directory with the package path.

   ```bash
   # Project with tiny-essentials installed locally
   npx tiny-check-exports --cwd ./packages/api --json

   # Tiny Essentials repository, checking its own package with the local source
   npm run --silent check-exports -- --cwd . --json
   ```

3. **Check the exit code before parsing stdout.** For validation runs with `--json`,
   parse stdout on `0` and `1`. On `2`, read stderr and resolve the invocation, manifest
   or I/O error before retrying. Treat any other status, missing JSON or a mismatch
   between `ok` and the exit code as inconclusive.
4. **Verify coverage.** Confirm `packageJson` points to the intended manifest. Count
   `file`, `pattern`, `null` and `invalid` results separately. If `results` is empty or
   contains only exclusions, report that no files were checked. If specific files are
   required under a wildcard, verify them individually.
5. **Diagnose failures.** For each entry with `valid: false`, report `path`, `reason` and
   `errorPath` when present. Compare the manifest with the actual build output. For
   example, `NOT_A_FILE` means the target exists but is not a regular file.
6. **Verify any correction.** If asked to fix the issue, update the source map or build
   configuration as appropriate, regenerate affected outputs and rerun the same command.
   Report the manifest path, exit code, counts and any unresolved failures.

## Options

| Option             | Description                                                              |
| :----------------- | :----------------------------------------------------------------------- |
| `--cwd <dir>`      | Folder that contains the `package.json`. Default: the current directory. |
| `--package <file>` | `package.json` to read. Default: `<cwd>/package.json`.                   |
| `--json`           | Print the report as JSON.                                                |
| `--quiet`          | Only print errors.                                                       |
| `--no-color`       | Disable ANSI colors.                                                     |
| `--help`, `-h`     | Show the help message.                                                   |
| `--version`, `-v`  | Show the version of the command.                                         |

`--cwd` takes precedence over the positional directory. A relative `--package` path
is resolved from that directory. An absolute path is used directly. Export targets
are always relative to the directory containing the selected manifest.

```bash
# Checks targets relative to ./packages/api/release/
npx tiny-check-exports --cwd ./packages/api --package release/package.json --json
```

Both `--cwd` and `--package` require nonempty values. Use the inline form for paths
starting with a dash, such as `--package=-custom.json`. The manifest must be a JSON object.

With `--quiet`, validation errors go to stderr. Combining it with `--json` produces
only the JSON validation report on stdout.

## JSON output

A completed validation with `--json` writes one object to stdout.

| Field         | Meaning                                                                               |
| ------------- | ------------------------------------------------------------------------------------- |
| `ok`          | `true` on exit 0 and `false` on exit 1.                                               |
| `root`        | Absolute directory selected by `--cwd`, the positional argument or the default.       |
| `packageJson` | Absolute path to the manifest actually checked.                                       |
| `project`     | Manifest name or, if unavailable, the basename of `root`.                             |
| `results`     | Validator entries with `path`, `valid`, `kind` and optional `errorPath` and `reason`. |

`path` identifies a place in the export map, such as `exports -> ./x -> import`.
A `file` entry confirms a regular file. A `pattern` entry confirms at least one match
without listing files. A `null` entry marks an excluded target. An `invalid` entry
describes a failed check. See [validator details](../libs/tools/TinyPkgExportValidator.md)
for reason codes.

## Exit codes

| Code | Meaning during validation                                                                                        |
| :--: | ---------------------------------------------------------------------------------------------------------------- |
| `0`  | No failed checks. An absent or null `exports` field produces an empty results array.                             |
| `1`  | Validation completed with at least one missing or invalid entry.                                                 |
| `2`  | Validation could not complete. Examples include malformed JSON or mixing subpath and condition keys at the root. |

`--help` and `--version` also return 0 and bypass validation. Omit them from JSON checks.

## Inside the Tiny Essentials repository

`npm test` includes `npm run check-exports`. If a check fails after building, inspect
`build/exports.json` and the emitted files. Use `npm run check:sync-exports` to detect
a stale generated map. After changing the source map, run `npm run sync-exports`,
rebuild and repeat the validation. Never edit `dist/` by hand.
