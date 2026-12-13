# Verify Hash (`tiny-verify-hash`)

`tiny-verify-hash` compares the hash of every file inside a folder with a reference copy of the
same folder and reports exactly which files are different and where the difference starts.

```bash
npx tiny-verify-hash <referenceDir> <targetDir> [options]
```

Both folders are required. There is no default: the command is meant to be used from any project,
so it never guesses which directory to inspect.

```bash
npx tiny-verify-hash ../clone/dist ./dist
npx tiny-verify-hash ../clone/dist ./dist --algorithm sha512
npx tiny-verify-hash ../clone/dist ./dist --ignore "**/*.map"
npx tiny-verify-hash ../clone/dist ./dist --json > report.json
```

## How the comparison works

1. Every file of both trees is hashed (`sha256` by default).
2. Files that exist on only one side are reported as `missing-in-reference` or `missing-in-dist`.
3. Changed files use a line diff. The CLI shows a hexadecimal preview at the first differing
   byte if either file exceeds 5 MiB, contains a NUL in the first 8,000 bytes, or the decoded
   and normalized lines are identical. This includes changes to the final newline.
4. Terminal output replaces control characters in diff lines. JSON retains the original line
   content up to the display length limit.

Any directory named `build` (for example `v1/build`) is always skipped on both sides, because it
is never part of the published output. Minified bundles (`*.min.js`) are ignored by default; use
`--include-min-js` to compare them.

## Options

| Option                | Description                                                    |
| :-------------------- | :------------------------------------------------------------- |
| `--algorithm <name>`  | Hash algorithm. Default: `sha256`.                             |
| `--ignore <glob>`     | Skip paths matching the glob (repeatable).                     |
| `--include-min-js`    | Also compare `*.min.js` files (ignored by default).            |
| `--concurrency <n>`   | How many files are hashed in parallel. Default: `8`.           |
| `--context <n>`       | Bytes shown around the first binary difference. Default: `24`. |
| `--context-lines <n>` | Lines of context in the text diff. Default: `3`.               |
| `--no-diff`           | Do not inspect the file contents, only compare the hashes.     |
| `--json`              | Print the report as JSON.                                      |
| `--quiet`             | Only print the summary and the problems.                       |
| `--no-color`          | Disable ANSI colors.                                           |
| `--help`, `-h`        | Show the help message.                                         |

The CLI validates the hash algorithm even for empty directories. Use a positive safe integer
for concurrency and nonnegative safe integers for both context options.

## Exit codes

| Code | Meaning                                           |
| :--: | :------------------------------------------------ |
| `0`  | Every file is identical.                          |
| `1`  | At least one file is different, missing or extra. |
| `2`  | Invalid usage or I/O error.                       |

## In this repository

```bash
npm run verify:hash   # node build/verifyHashDist.mjs
```

The script is used to prove that a published artifact is byte-for-byte identical to a local build
before a release.
