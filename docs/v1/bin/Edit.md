# Edit (`tiny-edit`)

`tiny-edit` is the file editing tool of the tool belt. It groups the operations an
agent (or a shell script) needs to inspect and rewrite files without loading a
whole editor: read, search, replace, insert, delete, diff and batch replace.

Every command is **atomic** (the file is written to a temporary sibling and
renamed over the original) and **idempotent** (`--dry-run` shows the result
without touching the disk).

```bash
tiny-edit view src/index.mjs --range 1:40
tiny-edit replace src/index.mjs --pattern 'foo' --replacement 'bar'
tiny-edit search 'src/**/*.js' --pattern TODO
tiny-edit replace-all src --pattern 'oldName' --replacement 'newName' --dry-run
```

## Commands

### Inspect

| Command                               | Description                                               |
| :------------------------------------ | :-------------------------------------------------------- |
| `view <file> [--range 1:20] [--json]` | Print the file with line numbers.                         |
| `read <file>`                         | Print the raw content, byte for byte.                     |
| `info <file> [--json]`                | Bytes, lines, characters, EOL style and trailing newline. |
| `diff <file> [other] [--content <t>]` | Unified diff against another file or inline content.      |

### Edit one file

| Command                                          | Description                                                                                               |
| :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `replace <file> --pattern <p> --replacement <r>` | Regular expression replace. `--literal` disables the regex syntax, `--count <n>` limits the replacements. |
| `insert <file> --line <n> --content <t>`         | Insert before/after a line (`--before`).                                                                  |
| `delete <file> --lines 1,2`                      | Remove specific lines.                                                                                    |
| `delete <file> --range 1:5`                      | Remove a range.                                                                                           |
| `delete <file> --matching <re>`                  | Remove every line that matches (`--invert` keeps only the matches).                                       |
| `replace-block <file> --range 1:5 --content <t>` | Replace a block of lines.                                                                                 |
| `transform <file> --op '<json>'`                 | Apply one or more operations, in order.                                                                   |
| `apply <file> --ops <file.json>`                 | Apply a JSON array of operations.                                                                         |

### Multiple files

| Command                                                 | Description                                   |
| :------------------------------------------------------ | :-------------------------------------------- |
| `search <path...> --pattern <p>`                        | Grep like search. Accepts a folder or a glob. |
| `replace-all <path...> --pattern <p> --replacement <r>` | Replace across every matched file.            |

## Operations

The `transform` and `apply` commands accept the same operation objects:

```json
[
  { "op": "replace", "pattern": "foo", "replacement": "bar" },
  { "op": "insert", "line": 1, "content": "// header", "position": "before" },
  { "op": "delete", "range": "10:20" },
  { "op": "delete-matching", "pattern": "^//" },
  { "op": "replace-block", "range": "1:3", "content": "..." },
  { "op": "prepend", "content": "..." },
  { "op": "append", "content": "..." },
  { "op": "trim" }
]
```

## Options

| Option               | Description                              |
| :------------------- | :--------------------------------------- |
| `--content <text>`   | New content. `\n` and `\t` are expanded. |
| `--content-file <f>` | Read the new content from a file.        |
| `--stdin`            | Read the new content from stdin.         |
| `--flags <flags>`    | Extra regular expression flags.          |
| `--literal`          | Treat the pattern as a literal string.   |
| `--dry-run`          | Do not write anything.                   |
| `--backup`           | Write a `.bak` copy before editing.      |
| `--json`             | Print a machine readable report.         |
| `--quiet`            | Only print errors.                       |
| `--no-color`         | Disable ANSI colors.                     |
| `--help`, `-h`       | Show the help message.                   |
| `--version`, `-v`    | Show the version.                        |

## Exit codes

| Code | Meaning                                                         |
| :--- | :-------------------------------------------------------------- |
| `0`  | Success.                                                        |
| `1`  | The files differ (`diff`, `search`).                            |
| `2`  | The command could not run (missing file, invalid pattern, ...). |

## Safety

- Every write goes through a temporary file and a rename, so an interrupted
  command never leaves a half written file behind.
- `--dry-run` prints the diff that would be written and exits with `0`.
- `--backup` keeps the previous content in `<file>.bak`.
- `replace` and `replace-all` fail with exit code `2` when the pattern does not
  match, so a typo is never silent. Pass `--allow-empty` to accept a no-op.
