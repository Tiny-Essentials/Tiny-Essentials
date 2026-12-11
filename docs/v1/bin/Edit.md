# Edit (`tiny-edit`)

`tiny-edit` is the file editing tool of the tool belt. It groups the operations an
agent (or a shell script) needs to inspect and rewrite files without loading a
whole editor: read, search, create, replace, insert, delete, diff and batch
replace.

Every command is **atomic** (the file is written to a temporary sibling and
renamed over the original) and **reversible** (`--dry-run` shows the result
without touching the disk, `--backup` keeps the previous content).

```bash
tiny-edit view src/index.mjs --range 1:40
tiny-edit replace src/index.mjs --pattern 'foo' --replacement 'bar'
tiny-edit search 'src/**/*.js' --pattern TODO
tiny-edit replace-all src --pattern 'oldName' --replacement 'newName' --dry-run
```

---

## The mental model

There are three groups of commands, and they compose:

| Group              | Reads           | Writes        | Use it to                             |
| :----------------- | :-------------- | :------------ | :------------------------------------ |
| **Inspect**        | a file          | stdout        | Understand a file before touching it. |
| **Edit one file**  | a file          | the same file | Make a surgical change.               |
| **Multiple files** | a folder / glob | many files    | Apply the same change everywhere.     |

The safe loop is always the same:

```bash
tiny-edit view <file> --range <around the change>   # 1. look
tiny-edit <command> <file> ... --dry-run            # 2. preview
tiny-edit <command> <file> ...                      # 3. apply
tiny-edit diff <file> --content "$(cat <file>)"      # 4. confirm
```

---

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
| `create <file> --content <t> [--force]`          | Create a new file. Refuses to overwrite without `--force`.                                                |
| `append <file> --content <t>`                    | Append to a file, creating it if needed.                                                                  |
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

---

## Practical recipes

### Read before you write

Always start by looking at the region you are about to change. `view` is cheaper
than `read` because it numbers the lines, which is what `insert`, `delete` and
`replace-block` expect.

```bash
# The 20 lines around the function I am about to touch
tiny-edit view src/router/index.mjs --range 40:60

# How big is this file, and does it use CRLF?
tiny-edit info src/router/index.mjs
```

### Create a file from scratch

```bash
tiny-edit create src/utils/slug.mjs --content 'export const slug = (s) => s.toLowerCase();'

# Multi-line: \n is expanded for you
tiny-edit create README.md --content '# Title\n\nHello.\n'

# From a heredoc, when the content is long
tiny-edit create src/config.mjs --stdin <<'EOF'
export const config = {
  retries: 3,
};
EOF
```

`create` refuses to overwrite an existing file, so a typo never destroys work.
Use `--force` when you really mean it.

### Append to a file (changelog, barrel, index)

```bash
tiny-edit append src/index.mjs --content "export * from './slug.mjs';\n"
tiny-edit append CHANGELOG.md --content '- Fixed the router.
'
```

### Rename a symbol across the codebase

```bash
# 1. How many places am I about to touch?
tiny-edit search src --pattern '\boldName\b'

# 2. Preview the rewrite
tiny-edit replace-all src --pattern '\boldName\b' --replacement 'newName' --dry-run

# 3. Apply it
tiny-edit replace-all src --pattern '\boldName\b' --replacement 'newName'
```

### Change one line, safely

```bash
# Replace the version in a manifest
tiny-edit replace package.json --pattern '"version": "[^"]+"' --replacement '"version": "2.0.0"'

# Insert an import at the top of a file
tiny-edit insert src/app.mjs --line 1 --content "import './polyfill.mjs';" --before

# Delete a block of dead code
tiny-edit delete src/legacy.mjs --range 120:180

# Drop every console.log
tiny-edit delete src/app.mjs --matching '^\s*console\.log'
```

### Several changes, one write

`transform` and `apply` run a list of operations in memory and write once. That
is the right tool when a change has more than one step, because a failure in the
middle never leaves the file half edited.

```bash
tiny-edit transform src/app.mjs \
  --op '{"op":"replace","pattern":"foo","replacement":"bar"}' \
  --op '{"op":"delete-matching","pattern":"^// TODO"}'
```

```json
[
  { "op": "replace", "pattern": "foo", "replacement": "bar" },
  { "op": "insert", "line": 1, "content": "// @ts-check", "position": "before" },
  { "op": "delete", "range": "10:20" },
  { "op": "delete-matching", "pattern": "^//" },
  { "op": "replace-block", "range": "1:3", "content": "..." },
  { "op": "prepend", "content": "..." },
  { "op": "append", "content": "..." },
  { "op": "trim" }
]
```

```bash
tiny-edit apply src/app.mjs --ops ops.json
```

### Review what changed

```bash
# Diff against a string
tiny-edit diff src/app.mjs --content "$(cat src/app.mjs | sed 's/foo/bar/')"

# Diff two files
tiny-edit diff old.mjs new.mjs

# Exit code 1 means "different", perfect for CI
if ! tiny-edit diff a.mjs b.mjs > /dev/null; then
  echo 'files differ'
fi
```

---

## How I edit files with it

This section is the playbook I follow when I am the one making the change. It is
written in the first person on purpose: it is the exact sequence of commands I
would run.

### Adding a new file

```bash
# 1. Confirm the file does not exist yet.
test -e src/foo.mjs && echo 'already there'

# 2. Create it with the full content in one shot.
tiny-edit create src/foo.mjs --content "$(cat <<'EOF'
/**
 * @fileoverview Does one thing.
 */

export function foo() {
  return 42;
}
EOF
)"

# 3. Wire it into the barrel.
tiny-edit append src/index.mjs --content "export * from './foo.mjs';\n"

# 4. Prove the change is what I think it is.
tiny-edit view src/foo.mjs
```

### Editing an existing file

```bash
# 1. Read the region, with line numbers.
tiny-edit view src/router/index.mjs --range 1:40

# 2. Preview the replacement.
tiny-edit replace src/router/index.mjs \
  --pattern 'const timeout = 1000;' \
  --replacement 'const timeout = 5000;' \
  --dry-run

# 3. Apply it.
tiny-edit replace src/router/index.mjs \
  --pattern 'const timeout = 1000;' \
  --replacement 'const timeout = 5000;'
```

### A change that spans many files

```bash
# 1. Find the blast radius.
tiny-edit search src --pattern 'oldApi\('

# 2. Preview every rewrite.
tiny-edit replace-all src --pattern 'oldApi\(' --replacement 'newApi(' --dry-run

# 3. Apply, keeping a .bak next to every file.
tiny-edit replace-all src --pattern 'oldApi\(' --replacement 'newApi(' --backup

# 4. Clean up once the tests are green.
find src -name '*.bak' -delete
```

### When the pattern is not a regular expression

`--literal` turns the pattern into plain text, so `.` and `*` stop being special:

```bash
tiny-edit replace src/math.mjs --pattern 'a.b' --replacement 'a.b' --literal
tiny-edit search src --pattern 'a.b' --literal
```

---

## Options

| Option               | Description                              |
| :------------------- | :--------------------------------------- |
| `--content <text>`   | New content. `\n` and `\t` are expanded. |
| `--content-file <f>` | Read the new content from a file.        |
| `--stdin`            | Read the new content from stdin.         |
| `--flags <flags>`    | Extra regular expression flags.          |
| `--literal`          | Treat the pattern as a literal string.   |
| `--force`            | `create` overwrites an existing file.    |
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
- `--dry-run` prints what would change and exits with `0`.
- `--backup` keeps the previous content in `<file>.bak`.
- `create` refuses to overwrite unless `--force` is given.
- `replace` and `replace-all` fail with exit code `2` when the pattern does not
  match, so a typo is never silent. Pass `--allow-empty` to accept a no-op.
