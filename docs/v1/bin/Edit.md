# Edit (`tiny-edit`)

`tiny-edit` is the file editing tool of the tool belt. It groups the operations an
agent (or a shell script) needs to inspect and rewrite files without loading a
whole editor: read, search, create, patch, replace, insert, delete, diff and
batch replace.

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

| Command                               | Description                                                     |
| :------------------------------------ | :-------------------------------------------------------------- |
| `view <file> [--range 1:20] [--json]` | Print the file with line numbers.                               |
| `read <file> [--lines 1:20]`          | Print the raw content, optionally a slice.                      |
| `info <file> [--json]`                | Bytes, lines, characters, EOL style, mode and trailing newline. |
| `diff <file> [other] [--content <t>]` | Unified diff against another file or inline content.            |
| `hash <file...> [--algorithm <name>]` | Checksum of every file. Default: `sha256`.                      |

### Line ranges

`--range` and `--lines` accept the same syntax everywhere:

| Value   | Means                                     |
| :------ | :---------------------------------------- |
| `10`    | Only line 10.                             |
| `10:20` | Lines 10 to 20, inclusive.                |
| `10:`   | From line 10 to the end of the file.      |
| `:20`   | From the first line to line 20.           |
| `10-20` | Same as `10:20` (`..` and `+` also work). |

An out of range value is a usage error (exit `2`), never a silent no-op.

### Edit one file

| Command                                          | Description                                                                    |
| :----------------------------------------------- | :----------------------------------------------------------------------------- |
| `write <file> [--no-clobber]`                    | Write the file from stdin/`--content`, creating the parent folders.            |
| `create <file> --content <t> [--force]`          | Create a new file. Refuses to overwrite without `--force`. `--check` previews. |
| `append <file> --content <t>`                    | Append to a file, creating it if needed.                                       |
| `prepend <file> --content <t>`                   | Insert at the top of a file.                                                   |
| `replace <file> --pattern <p> --replacement <r>` | Regex replace. `--literal`, `--count <n>`, `--expect <n>`, `--first`.          |
| `insert <file> --line <n> --content <t>`         | Insert before/after a line (`--before`).                                       |
| `delete <file> --lines 1,2`                      | Remove specific lines.                                                         |
| `delete <file> --range 1:5`                      | Remove a range.                                                                |
| `delete <file> --matching <re>`                  | Remove every line that matches (`--invert` keeps only the matches).            |
| `replace-block <file> --range 1:5 --content <t>` | Replace a block of lines (alias: `splice`).                                    |
| `patch <file> --patch <file.diff>`               | Apply a unified diff.                                                          |
| `transform <file> --op <name>`                   | Apply a named transform (see below).                                           |
| `apply <file> --ops <file.json>`                 | Apply a JSON array of operations.                                              |

### Multiple files

| Command                                                 | Description                                                    |
| :------------------------------------------------------ | :------------------------------------------------------------- |
| `search <path...> --pattern <p>`                        | Grep like search (alias: `grep`).                              |
| `replace-all <path...> --pattern <p> --replacement <r>` | Replace across every matched file (alias: `replace-many`).     |
| `bulk <plan.json>`                                      | Apply a multi file plan atomically.                            |
| `copy <source> <target>`                                | Copy a file byte for byte, creating the folders (alias: `cp`). |
| `move <source> <target>`                                | Move a file, creating the folders (alias: `mv`).               |
| `remove <path...> [--recursive]`                        | Remove files and folders (alias: `rm`).                        |

---

## Which files are walked

The three commands that walk a tree (`search`, `replace-all`, `bulk`) never use
a hard coded list of folder names. They read the **closest `.gitignore`** between
the current folder and the repository root, exactly like `git` does.

```bash
tiny-edit search . --pattern TODO                       # uses ./.gitignore
tiny-edit search . --pattern TODO --ignore-file .dockerignore
tiny-edit search . --pattern TODO --no-ignore           # walks everything
```

The lookup is bounded by the repository root (the folder that contains `.git`),
so a `.gitignore` that belongs to another project is never picked up. The
supported syntax is the one that matters in practice:

| Pattern     | Matches                                          |
| :---------- | :----------------------------------------------- |
| `dist/`     | The folder `dist` at any depth.                  |
| `*.log`     | Every file ending in `.log`, at any depth.       |
| `/build`    | Only the `build` at the root of the ignore file. |
| `**/temp`   | `temp` at any depth.                             |
| `!keep.log` | Re-includes a file ignored by an earlier rule.   |
| `# comment` | Ignored.                                         |

The last matching rule wins, which is how `!` re-includes a file.

---

## Configuration (`.tiny-edit.json`)

The file is looked up from the file being edited, so a monorepo can give each
package its own settings. Every key is optional and the command line always wins.
The search starts at the folder of the file passed on the command line, so
`tiny-edit replace packages/api/src/a.js ...` picks up
`packages/api/.tiny-edit.json` even when the command runs from the repository
root.

```json
{
  "validate": "npx tsc --noEmit",
  "validateTimeout": 300000,
  "history": ".tiny-edit-history",
  "sandbox": {
    "root": ".",
    "allow": ["../shared/**"],
    "deny": ["**/*.env", "**/secrets/**"]
  }
}
```

| Key               | Type       | Equivalent flag      |
| :---------------- | :--------- | :------------------- |
| `validate`        | `string`   | `--validate`         |
| `validateTimeout` | `number`   | `--validate-timeout` |
| `history`         | `string`   | `--history`          |
| `sandbox.root`    | `string`   | `--root`             |
| `sandbox.allow`   | `string[]` | `--allow`            |
| `sandbox.deny`    | `string[]` | `--deny`             |

A malformed file is a hard error (exit `2`). Silently ignoring it would make the
command behave differently from what the file says, which is worse than not
starting.

---

## Sandbox

Every write is confined to a folder. The root is resolved once, in this order:

1. `--root <dir>`, when given.
2. The repository root, when the current folder is inside a git checkout.
3. **Nothing** — outside a repository the sandbox is off, because there is no
   obvious boundary to protect and the user did not ask for one.

```bash
cd ~/project        # a git repository

tiny-edit replace src/app.js --pattern a --replacement b   # allowed
tiny-edit replace ../other/file.js --pattern a --replacement b
# ✖ Refusing to touch /home/me/other/file.js
#
#   It is outside the sandbox: /home/me/project
#   Pass --root <dir> to move the sandbox, --allow <glob> to allow it, or
#   --no-sandbox to disable it.
```

The check is a `realpath` comparison, so `..` and a symlink are both resolved
before the decision is made: a link that points outside the root is refused even
though its textual path looks safe. The same applies to a file that does not
exist yet — the closest existing ancestor is resolved, which is what makes
`create` and `write` work on a new path.

### Allowing and denying paths

Two glob lists refine the decision without moving the root:

| Flag             | Effect                                   |
| :--------------- | :--------------------------------------- |
| `--allow <glob>` | Re-enables a path the root would reject. |
| `--deny <glob>`  | Blocks a path the root would accept.     |

```bash
# A monorepo that also owns a sibling package
tiny-edit replace ../shared/util.js --pattern a --replacement b \
  --allow '**/shared/**'

# Never touch a secret, even inside the repository
tiny-edit replace app.js --pattern a --replacement b --deny '**/*.env'
```

**`--deny` always wins.** A broad `--allow '**'` can never be used to reach a
path that a `--deny` rule blocks, so the two lists compose in the safe direction.

### Moving the sandbox

```bash
# A monorepo where only one package may be touched
tiny-edit replace packages/api/src/a.js --pattern a --replacement b \
  --root packages/api

# A folder that is not a git repository
tiny-edit replace notes.md --pattern a --replacement b --root .
```

### Turning it off

```bash
tiny-edit replace /etc/hosts --pattern a --replacement b --no-sandbox
```

`--no-sandbox` is the escape hatch for a script that already validated the path.
It is the only way to write outside the root, and it is never implied.

### What is protected

| Command                                                                       | Checked                        |
| :---------------------------------------------------------------------------- | :----------------------------- |
| `write`, `create`, `append`, `prepend`                                        | the target                     |
| `replace`, `insert`, `delete`, `replace-block`, `patch`, `transform`, `apply` | the target                     |
| `copy`                                                                        | the destination                |
| `move`                                                                        | the source and the destination |
| `remove`                                                                      | every path                     |
| `bulk`                                                                        | every file in the plan         |

---

## Edit history (audit log)

`--history <dir>` appends every edit to a folder of JSON files. It is **off by
default**: without the flag nothing is written.

```bash
tiny-edit replace src/app.js --pattern a --replacement b \
  --history .tiny-edit-history \
  --history-note 'renomeia o contador'
```

### One file per edit

The name sorts chronologically, so `ls` is already a timeline:

```
.tiny-edit-history/
  2026-12-12T09-14-27-381Z-0f3a1c.json
  2026-12-12T09-15-02-114Z-9b2e77.json
```

### What an entry contains

```json
{
  "version": 1,
  "id": "2026-12-12T09-14-27-381Z-0f3a1c",
  "timestamp": "2026-12-12T09:14:27.381Z",
  "command": "replace",
  "file": "/project/src/app.js",
  "relativePath": "src/app.js",
  "note": "renomeia o contador",
  "summary": "1 replacement(s)",
  "stats": {
    "before": { "bytes": 11, "lines": 2 },
    "after": { "bytes": 11, "lines": 2 },
    "added": 1,
    "removed": 1
  },
  "diff": "--- a/src/app.js\n+++ b/src/app.js\n@@ -1,2 +1,2 @@\n-alpha\n+ALPHA\n beta",
  "before": "alpha\nbeta\n",
  "after": "ALPHA\nbeta\n",
  "metadata": {}
}
```

| Field              | Why it is there                                                     |
| :----------------- | :------------------------------------------------------------------ |
| `id`               | Timestamp plus a random suffix, unique and sortable.                |
| `timestamp`        | ISO 8601, so a reader never has to parse the file name.             |
| `command`          | Which `tiny-edit` command produced the edit.                        |
| `note`             | The `--history-note` text, free form.                               |
| `diff`             | Unified diff, ready to print.                                       |
| `before` / `after` | Full content, so the edit can be replayed or reverted.              |
| `stats`            | Line and byte counts, so a listing does not need to parse the diff. |

### Reading it back

Each line is `timestamp  path  command  +added -removed  note`, so the added and
removed line counts come straight from the diff.

```bash
# Newest first
tiny-edit history --history .tiny-edit-history

# Only the last 5
tiny-edit history --history .tiny-edit-history --limit 5

# The diff of one entry (the id may be a prefix, but it is required)
tiny-edit history show 2026-12-12T09-14 --history .tiny-edit-history

# Machine readable
tiny-edit history --history .tiny-edit-history --json
```

### Searching the history

The history is meant to be queried, not read: an agent asks "what did I change
in this file, in the last hour?" instead of loading the whole folder.

| Flag               | Keeps the entries...                        |
| :----------------- | :------------------------------------------ |
| `--file <path>`    | whose path contains the value.              |
| `--since <when>`   | at or after `when`.                         |
| `--until <when>`   | at or before `when`.                        |
| `--grep <text>`    | whose note, path or diff contains the text. |
| `--command <name>` | produced by this command.                   |
| `--limit <n>`      | after the first `n` are dropped.            |

`--since` and `--until` accept a relative duration (`30m`, `2h`, `7d`, `1w`) or
any date `Date.parse` understands (`2026-12-12`, `2026-12-12T09:00:00Z`).

```bash
# What did I touch in the last hour?
tiny-edit history --history .hist --since 1h

# Every edit of a file, newest first
tiny-edit history --history .hist --file src/router.js

# Only the patches that mention a symbol
tiny-edit history --history .hist --grep parseRange --json

# The last 3 edits made by `replace`
tiny-edit history --history .hist --command replace --limit 3
```

### Why it is safe to leave on

- The entry is written **after** the file and **after** the validator, so a
  rolled back edit is never recorded.
- `--dry-run` writes neither the file nor the history, so a preview never shows
  up in the audit log.
- A failure to write the history is a warning on stderr, never a failed edit.
- Each file is written through a temporary file and a rename, so a reader never
  sees a half written entry.
- A corrupt entry is skipped by the reader instead of breaking the listing.

---

## Validating the edit

A validator turns `tiny-edit` into a safe editor: the command runs **after** the
new content is on disk and **before** the command reports success. A non zero
exit code restores the previous content, so a change that breaks the type
checker never survives.

```bash
# The whole project must still type check.
tiny-edit replace src/app.ts --pattern 'a' --replacement 'b' --validate 'npx tsc --noEmit'

# Only the file that changed.
tiny-edit replace src/app.ts --pattern 'a' --replacement 'b' --validate 'npx eslint {file}'
```

When the validator fails, the file is restored and the command exits with `2`:

```
✖ Validation failed: the validator exited with code 2.

src/app.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.

The change was rolled back.
```

### Placeholders

| Placeholder | Becomes                                     |
| :---------- | :------------------------------------------ |
| `{file}`    | Absolute path of the file that was written. |
| `{dir}`     | Folder of that file.                        |

When the template has no placeholder the command runs as is, which is what makes
`--validate 'npx tsc --noEmit'` validate the whole project instead of one file.

### Configuring it once

Nobody wants to type `--validate` on every call. Put the command in a
`.tiny-edit.json` at the root of the project and it is picked up from any
subfolder, the same way `.gitignore` is:

```json
{
  "validate": "npx tsc --noEmit"
}
```

```bash
tiny-edit replace src/app.ts --pattern 'a' --replacement 'b'   # validated
```

`--validate` on the command line always wins over the file, and `--no-validate`
disables it for a single call:

```bash
# Skip the validator for a change that is known to be safe.
tiny-edit replace src/app.ts --pattern 'a' --replacement 'b' --no-validate
```

### Timeout

The validator is killed after two minutes by default. `--validate-timeout <ms>`
raises or lowers the limit for a slow project:

```bash
tiny-edit replace src/app.ts --pattern a --replacement b \
  --validate 'npx tsc --noEmit' --validate-timeout 300000
```

---

## Named transforms

`transform` accepts a name instead of a JSON operation. The name may carry an
argument after `=`, and the flag is repeatable:

| Transform             | Effect                                          |
| :-------------------- | :---------------------------------------------- |
| `trim-trailing`       | Remove the whitespace at the end of every line. |
| `trim-lines`          | Trim every line.                                |
| `trim-blank-lines`    | Remove the blank lines at the end of the file.  |
| `tabs-to-spaces[=n]`  | Convert tabs to spaces (default 2).             |
| `spaces-to-tabs[=n]`  | Convert the leading spaces to tabs.             |
| `eol=lf` / `eol=crlf` | Rewrite the end of line.                        |
| `sort`                | Sort the lines.                                 |
| `unique`              | Remove the duplicate lines.                     |
| `dedupe`              | Sort and remove the duplicates.                 |
| `json[=n]`            | Re-indent a JSON document.                      |
| `indent[=n]`          | Alias of `json`.                                |
| `sort-json`           | Sort the keys of a JSON document, recursively.  |
| `ensure-newline`      | Ensure the file ends with a newline.            |
| `strip-newline`       | Remove the trailing newline.                    |

```bash
tiny-edit transform src/app.js --op trim-trailing --op eol=lf
tiny-edit transform package.json --op sort-json
```

---

## Practical recipes

### Read before you write

Always start by looking at the region you are about to change. `view` is cheaper
than `read` because it numbers the lines, which is what `insert`, `delete` and
`replace-block` expect.

```bash
# Orient. What is this file, how big is it, does it use CRLF?
tiny-edit info src/router/index.mjs

# The 20 lines around the function I am about to touch
tiny-edit view src/router/index.mjs --range 40:60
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
tiny-edit prepend src/app.mjs --content "import './polyfill.mjs';"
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

# Fail unless the pattern matched exactly once
tiny-edit replace app.mjs --pattern 'TIMEOUT = 1000' --replacement 'TIMEOUT = 5000' --expect 1

# Insert an import at the top of a file
tiny-edit insert src/app.mjs --line 1 --content "import './polyfill.mjs';" --before

# Delete a block of dead code
tiny-edit delete src/legacy.mjs --range 120:180

# Drop every console.log
tiny-edit delete src/app.mjs --matching '^\s*console\.log'
```

### Apply a diff

```bash
git diff > change.diff
tiny-edit patch src/app.mjs --patch change.diff --diff
```

The hunk position is a hint: when the context does not match at the recorded
line it is searched for nearby, so a patch still applies after an unrelated edit
shifted the file. When it cannot be placed the command fails and nothing is
written.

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

### A change that spans many files

`bulk` is the multi file version of `apply`. The plan is read, every edit is
computed in memory, and the disk is only touched once the whole plan succeeded —
all or nothing.

```json
[
  { "file": "src/a.js", "edits": [{ "op": "replace", "pattern": "foo", "replacement": "bar" }] },
  { "file": "src/b.js", "content": "// rewritten from scratch\n" }
]
```

```bash
tiny-edit bulk plan.json --dry-run
tiny-edit bulk plan.json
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

# Fail the build when a file is not formatted
tiny-edit transform src/app.js --op trim-trailing --check
```

---

## How I use this binary

This is the playbook I follow when I am the one making the change. It is written
in the first person on purpose: it is the exact sequence of commands I run, in
the order I run them.

### The rules I never break

1. **I never edit a file I have not read in this session.** `view` first, always.
   Line numbers from memory are wrong more often than not.
2. **I never run a write without `--dry-run` first** when the pattern is not a
   literal I just copied from the output above.
3. **I never trust a silent success.** `replace` and `replace-all` exit `2` when
   the pattern does not match, so a typo cannot pass as a no-op. I do not use
   `--allow-empty` to silence that.
4. **I check the diff, not the exit code.** `--diff` costs nothing and catches
   the case where the pattern matched more than I expected.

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

# 2. Preview the replacement, with the diff.
tiny-edit replace src/router/index.mjs \
  --pattern 'const timeout = 1000;' \
  --replacement 'const timeout = 5000;' \
  --dry-run --diff

# 3. Apply it, keeping a backup until the tests are green.
tiny-edit replace src/router/index.mjs \
  --pattern 'const timeout = 1000;' \
  --replacement 'const timeout = 5000;' \
  --backup
```

### A change that spans many files

```bash
# 1. Find the blast radius. The .gitignore is already respected here.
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

### Checking a change without writing it

`--check` is the CI switch: it exits `1` when the file would change and never
touches the disk. `--diff` shows what would be written; combine it with `--json`
to get the diff as the `diff` field of the report instead of a separate block.

```bash
# Fail the build when a file is not formatted.
tiny-edit transform src/app.js --op trim-trailing --check

# Show the change that --check just refused to make.
tiny-edit transform src/app.js --op trim-trailing --diff --dry-run
```

---

## Options

| Option                    | Description                                                                                                               |
| :------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `--content <text>`        | New content. `\n` and `\t` are expanded.                                                                                  |
| `--content-file <f>`      | Read the new content from a file.                                                                                         |
| `--stdin`                 | Read the new content from stdin.                                                                                          |
| `--flags <flags>`         | Extra regular expression flags.                                                                                           |
| `--algorithm <name>`      | `hash` only: digest to use. Default: `sha256`.                                                                            |
| `--context <n>`           | `diff`/`search`: lines of context. Default: `3` / `0`.                                                                    |
| `--matching <re>`         | `delete` only: remove every line that matches.                                                                            |
| `--invert`                | `delete --matching`: keep only the matches.                                                                               |
| `--before`                | `insert` only: write above the line instead of below.                                                                     |
| `--recursive`             | `remove` only: remove a folder and its content.                                                                           |
| `--plan <file>`           | `bulk` only: the plan to apply (same as the positional).                                                                  |
| `--literal`               | Treat the pattern as a literal string.                                                                                    |
| `--expect <n>`            | Fail unless the pattern matched exactly `n` times.                                                                        |
| `--count <n>`             | Replace at most `n` matches. Must be a positive integer.                                                                  |
| `--first`                 | Replace only the first match.                                                                                             |
| `--all`                   | Replace every match (the default).                                                                                        |
| `--regex`                 | Accepted for symmetry with `--literal`.                                                                                   |
| `--glob <g>`              | `search` only: filter the files by glob.                                                                                  |
| `--ignore-file <p>`       | Use this file instead of the closest `.gitignore`.                                                                        |
| `--no-ignore`             | Walk every file, ignoring `.gitignore` entirely.                                                                          |
| `--root <dir>`            | Anchor the sandbox at this folder.                                                                                        |
| `--allow <glob>`          | Re-enable a path the sandbox would reject.                                                                                |
| `--deny <glob>`           | Block a path the sandbox would accept.                                                                                    |
| `--no-sandbox`            | Disable the sandbox.                                                                                                      |
| `--validate <cmd>`        | Run this command after writing. Non zero rolls back.                                                                      |
| `--validate-timeout <ms>` | Kill the validator after this long. Default: 120000.                                                                      |
| `--no-validate`           | Skip the validator configured by `.tiny-edit.json`.                                                                       |
| `--history <dir>`         | Append every edit to this folder as JSON. Off by default.                                                                 |
| `--history-note <t>`      | Note stored with the history entry.                                                                                       |
| `--limit <n>`             | `history` only: how many entries to print.                                                                                |
| `--file <path>`           | `history` only: filter by path.                                                                                           |
| `--since <when>`          | `history` only: entries at or after this time.                                                                            |
| `--until <when>`          | `history` only: entries at or before this time.                                                                           |
| `--grep <text>`           | `history` only: filter by note, path or diff.                                                                             |
| `--command <name>`        | `history` only: filter by the command that edited.                                                                        |
| `--content-from <f>`      | Read the new content from a file (`-` for stdin).                                                                         |
| `--ignore-case`           | `search` only: case insensitive (the default).                                                                            |
| `--no-ignore-case`        | `search` only: make the pattern case sensitive.                                                                           |
| `--encoding <name>`       | File encoding. Default: `utf8`.                                                                                           |
| `--eol <lf\|crlf>`        | Rewrite the end of line.                                                                                                  |
| `--ensure-newline`        | Ensure the file ends with a newline.                                                                                      |
| `--check`                 | Exit `1` when the file would change. Writes nothing. Also accepted by `create`.                                           |
| `--diff`                  | Print a unified diff of the change.                                                                                       |
| `--force`                 | `create` overwrites an existing file.                                                                                     |
| `--no-clobber`            | `write`/`copy`/`move` refuse an existing target.                                                                          |
| `--dry-run`               | Do not write anything.                                                                                                    |
| `--backup [suffix]`       | Write a backup before editing. Default suffix: `.bak`.                                                                    |
| `--json`                  | Print a machine readable report. Honoured by every command, including `copy`, `move`, `remove`, `bulk` and `replace-all`. |
| `--quiet`                 | Only print errors.                                                                                                        |
| `--no-color`              | Disable ANSI colors.                                                                                                      |
| `--help`, `-h`            | Show the help message.                                                                                                    |
| `--version`, `-v`         | Show the version.                                                                                                         |

## Exit codes

| Code | Meaning                                                         |
| :--- | :-------------------------------------------------------------- |
| `0`  | Success.                                                        |
| `1`  | The files differ (`diff`, `search`, `--check`).                 |
| `2`  | The command could not run (missing file, invalid pattern, ...). |

## Safety

- Every write goes through a temporary file and a rename, so an interrupted
  command never leaves a half written file behind.
- The mode of an existing file is preserved, so a `chmod +x` survives the edit.
- `--dry-run` prints what would change and exits with `0`.
- `--check` prints what would change and exits with `1`, without writing.
- `--backup` keeps the previous content in `<file>.bak`; `--backup=.orig` uses
  that suffix instead.
- `create` refuses to overwrite unless `--force` is given.
- `bulk` computes the whole plan before writing, so a bad entry never leaves the
  tree half edited.
- `replace` and `replace-all` fail with exit code `2` when the pattern does not
  match, so a typo is never silent. Pass `--allow-empty` to accept a no-op.
- An unknown flag is a usage error (exit `2`), never a silent no-op.
