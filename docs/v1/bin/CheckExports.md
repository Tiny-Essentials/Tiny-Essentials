# Check Exports (`tiny-check-exports`)

`tiny-check-exports` verifies that every path declared in the `exports` field of a
`package.json` really exists on disk. It is the guard that catches a renamed file, a
forgotten build step or a typo in the export map before the package is published.

```bash
npx tiny-check-exports                     # validate the package.json of the current folder
npx tiny-check-exports ./packages/api      # validate another folder
npx tiny-check-exports --cwd ../my-lib     # same thing, explicit
npx tiny-check-exports --json              # machine readable report
```

The command is a thin wrapper around [`TinyPkgExportValidator`](../libs/tools/TinyPkgExportValidator.md):
it resolves the folder, loads the validator and turns the result into an exit code, so it can be
used in CI and in a `prepublishOnly` hook.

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

The folder is optional and defaults to the current working directory, so the command behaves the
same whether it runs from the repository root or from a sub-package.

Both `--cwd` and `--package` require nonempty values. Use the inline form for paths
starting with a dash, such as `--package=-custom.json`. The manifest must be a JSON object.

With `--quiet`, validation errors go to stderr. Combining it with `--json` produces
only the JSON validation report on stdout.

## JSON output

`--json` prints a single object with `ok`, `root`, `packageJson`, `project` and the raw
`results` of the validator, so the report can be piped into another tool:

```bash
npx tiny-check-exports --json > export-report.json
```

## Exit codes

| Code | Meaning                                                              |
| :--: | :------------------------------------------------------------------- |
| `0`  | Every path in `exports` exists.                                      |
| `1`  | At least one path is missing or invalid.                             |
| `2`  | The command could not run (no `package.json`, unreadable file, ...). |

## In this repository

```bash
npm run check-exports   # node src/v1/bin/checkExports.mjs
```

`check-exports` is part of `npm test`: a green build with a red `check-exports` means a file was
not emitted by `tsc`/Rollup/Webpack.
