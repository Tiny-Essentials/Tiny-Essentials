# Edit (`tiny-edit`) — Beta

> 🏷️ **Since v1.30.8**

> **Beta.** The interface may change. `--version` and `--help` show `1.0.0-beta`.
> Commands print a beta notice to stderr unless you pass `--quiet`.

`tiny-edit` inspects files, previews text edits and applies changes from the command line.
It also records [edit history](#edit-history-audit-log) and manages local
[comments and task lists](#comments-and-task-lists) and [attachments](#attachments).
Use `tiny-edit` on PATH or `npx tiny-edit` with Tiny Essentials installed locally.
From the root of the Tiny Essentials repository, use `npm run edit -- <command> ...`.
For JSON, use
`npm run --silent edit -- <command> ... --json` and capture stderr separately.

## JavaScript API

Use [TinyCoder](../coder/TinyCoder.md) from this entry point for persistent coding conversations with approved tool calls.

```js
import { edit } from 'tiny-essentials/bin/edit';

const operations = [{ op: 'replace', pattern: 'oldName', replacement: 'newName', literal: true }];
const preview = edit('src/app.mjs', operations);
console.log(preview.applied, preview.source);
```

`edit(file, operations, options?)` reads one explicit path and applies the batch in memory.
With `{ write: true, backup: true }` it atomically replaces a changed file after all operations
succeed. The result includes `changed`, `written` and the backup path or `null`.
This helper does not load CLI configuration, sandbox rules, validators or history automatically.
For custom workflows import `createSandbox`, `readConfig`, `applyOperations`, `applyPatch`,
`applyTransform`, `unifiedDiff`, `runValidator` or `readHistory`.

For file copies and links to records, see the [attachments API example](#attachments).

### Comments and task lists in JavaScript

```js
import { comments, tasks } from 'tiny-essentials/bin/edit';

const notes = comments({ dir: '.tiny-edit-comments', author: 'Ana', write: true });
const note = notes.add('Review the release notes');
notes.edit(note.id, 'Release notes reviewed');

const lists = tasks({ dir: '.tiny-edit-tasks', author: 'Ana', write: true });
const list = lists.create('Release', 'Before publishing');
const item = lists.add(list.id, 'Run tests').items[0];
lists.done(list.id, item.id);
console.log(lists.show(list.id));
```

Both factories accept optional `{ dir, author, write, guard }` settings. They use the
[CLI folder and author defaults](#comments-and-task-lists). Pass a directory explicitly
to match a configured CLI folder. Use `readConfig()?.config.tasks` or
`readConfig()?.config.comments` for `dir` to load a project setting. Pass a
`createSandbox(...)` function as `guard` to enforce path rules.

Each call reads from disk. **Writes require `write: true`** on the factory. A preview
returns the proposed record without saving it, so subsequent calls cannot use IDs
created by a preview. Methods are synchronous and throw on invalid IDs or missing records.

| Available on | Methods                                                                  |
| :----------- | :----------------------------------------------------------------------- |
| Both         | `list()`, `show(id)`, `delete(id)`                                       |
| Comments     | `add(text)`, `edit(id, text)`                                            |
| Task lists   | `create(title, description?)`, `add(id, text)`, `edit(id, itemId, text)` |
| Task items   | `done(id, itemId)`, `undone(id, itemId)`, `remove(id, itemId)`           |

`list()` returns an array. Other methods return a comment or a complete task list,
including the removed record for `delete(id)`. The module exports the types
`CollectionOptions`, `Comment`, `TaskList` and `TaskItem`.

## Workflow for AI agents

1. **Establish scope.** Check the working directory, project instructions, existing edits
   and applicable `.tiny-edit.json`. Inspect any configured validator before running it.
   Keep the sandbox and validation settings in place. If a path is refused, check the
   intended target and authorization before changing scope.
2. **Read the target.** Locate the text with `search`, then use `view` for numbered lines.
   Search ignores case by default. Use `--no-ignore-case` to match the default behavior
   of `replace`. Search reports matching lines, so one result can contain several matches.
3. **Preview the smallest edit.** Use `--literal` for exact text and `--expect 1` for a
   unique replacement. Omit `--first` and `--count` when checking uniqueness because
   the limit applies before the count is checked. Inspect the path and every diff hunk.
4. **Apply once** by removing `--dry-run` only after reviewing the preview. If the file
   changed meanwhile, read it again and repeat the preview. On failure inspect the
   current state before retrying, especially after a multi-file command.
5. **Verify the result.** Read back the affected lines, compare against the initial
   changes and run relevant tests. Report the files changed and any checks that failed
   or could not run. Preserve unrelated changes and backups.

### Working with comments and tasks

1. Check the current folder and the `comments` or `tasks` setting. Keep any directory
   override on every command. Start with `comments list --json` or `tasks list --json`.
2. Select a record by its full ID. Use `tasks show <list> --json` to check the item ID,
   text and completion state. Titles and item positions can change.
3. Preview the intended action with `--dry-run --json`. Check the returned `record`.
   For deletion this is the record being removed. For creation or addition the preview
   generates temporary IDs. Take the permanent IDs from the actual write.
4. Apply once. Verify with `show` or, after deleting a record, with `list`. On exit 2,
   inspect stderr before retrying. The [command examples](#comments-and-task-lists)
   cover individual items and whole lists.

### Working with attachments

1. Run `attachments list --json` in the intended working directory. Keep the same
   `--attachments`, `--comments` and `--tasks` overrides throughout the operation.
2. For a standalone copy, use `attachments add <file>`. For a linked copy, confirm
   the parent with `comments show` or `tasks show` and pass its full ID with
   `--comment <id>` or `--task <list> [--item <id>]`. Use `link <id>` to reassign a copy.
3. Preview with `--dry-run --json`. Check the name, byte size and target. Apply once
   and use the saved `record.id` for `attachments show <id> --json`.
4. Use `unlink` to keep the copy independent. Before deleting, verify the attachment
   ID and preview `attachments delete <id> --dry-run --json`. Verify removal with
   `attachments list --json`. See [attachments](#attachments) for export and recovery limits.

### Example for an existing file

Run each stage separately. This example assumes exactly one matching declaration.

```bash
git status --short -- src/app.mjs
git diff -- src/app.mjs
tiny-edit search src/app.mjs --pattern 'const timeout = 1000;' --literal --no-ignore-case --json
tiny-edit view src/app.mjs --range 1:40
```

```bash
tiny-edit replace src/app.mjs --literal --expect 1 \
  --pattern 'const timeout = 1000;' --replacement 'const timeout = 5000;' --dry-run --diff
```

If the count differs, refine the pattern using surrounding text. Keep the assertion.

```bash
tiny-edit replace src/app.mjs --literal --expect 1 \
  --pattern 'const timeout = 1000;' --replacement 'const timeout = 5000;' --diff
tiny-edit view src/app.mjs --range 1:40
git diff -- src/app.mjs
```

### Choosing a command

- For a new file, preview `create --stdin --dry-run --diff`, then supply the same input
  to `create --stdin`. If the target exists, inspect it before deciding how to proceed.
- For several operations on one file, use `apply`. Each operation sees the result of
  the previous one, so line numbers can shift.
- For several files, restrict paths and review `replace-all --dry-run --diff` in text
  mode. Its JSON report contains totals only. A zero count can still exit successfully.
  Use separate `replace --expect` calls for per-file counts.
- For `bulk`, inspect every plan entry. The preview reports affected files without
  individual diffs. For `copy`, `move` and `remove`, use **`--dry-run`**.
  **`--check` alone can execute these three operations.**

---

## Commands

### Inspect

| Command                               | Description                                             |
| :------------------------------------ | :------------------------------------------------------ |
| `view <file> [--range 1:20] [--json]` | Print the file with line numbers.                       |
| `read <file> [--lines 1:20]`          | Print the raw content, optionally a slice.              |
| `info <file> [--json]`                | Text statistics, permissions, ownership and timestamps. |
| `diff <file> [other] [--content <t>]` | Unified diff against another file or inline content.    |
| `hash <file...> [--algorithm <name>]` | Checksum of every file. Default: `sha256`.              |

### Line ranges

`--range` and `--lines` are interchangeable for `view` and `read`:

| Value   | Means                                     |
| :------ | :---------------------------------------- |
| `10`    | Only line 10.                             |
| `10:20` | Lines 10 to 20, inclusive.                |
| `10:`   | From line 10 to the end of the file.      |
| `:20`   | From the first line to line 20.           |
| `10-20` | Same as `10:20` (`..` and `+` also work). |

`view` and `read` clip the end to the file length. A start beyond the last line can return empty output.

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
| `bulk <plan.json>`                                      | Compute a plan, then write each file.                          |
| `copy <source> <target>`                                | Copy a file byte for byte, creating the folders (alias: `cp`). |
| `move <source> <target>`                                | Move a file, creating the folders (alias: `mv`).               |
| `remove <path...> [--recursive]`                        | Remove files and folders (alias: `rm`).                        |

---

## Which files are walked

During directory walks, `search` and `replace-all` use the closest `.gitignore`
from the working directory up to the repository root. Nested rules are not merged.
Explicit file paths and `bulk` plan entries bypass ignore filtering. Always supply
a target directory or files. A glob alone starts the walk in the current directory.

```bash
tiny-edit search . --pattern TODO                       # uses ./.gitignore
tiny-edit search . --pattern TODO --ignore-file .dockerignore
tiny-edit search . --pattern TODO --no-ignore           # skips ignore rules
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

## Optional database storage

Use `--env <file>` on each command to share [TinyCoder storage](../coder/TinyCoder.md#share-tool-data-with-the-binaries). The selected file sets `TINY_CODER_STORAGE=sqlite` or `TINY_CODER_STORAGE=pg`. Without the option, or in `files` mode, the usual folder rules apply.

```sh
tiny-edit comments add "Check imports" --env .env.coder --json
tiny-edit tasks create --title "Release" --env .env.coder
tiny-edit attachments add sample.bin --env .env.coder
tiny-edit history list --env .env.coder --json
```

In SQL modes, collection paths identify separate sets of records in the database. Keep the same working directory and path overrides for later operations. Attachments include their binary content. Export writes a new file at the requested destination. History is enabled automatically for supported edits and the JSON result identifies the entry by ID. Preview commands do not write records. Project files remain on disk. A database failure can occur after a file has changed, so inspect the file before retrying.

## Configuration (`.tiny-edit.json`)

The file is looked up from the file being edited, so a monorepo can give each
package its own settings. Every key is optional and the CLI values override scalar settings. Allow and deny lists are combined.
The search starts at the folder of the file passed on the command line, so
`tiny-edit replace packages/api/src/a.js ...` picks up
`packages/api/.tiny-edit.json` even when the command runs from the repository
root.

```json
{
  "prettier": true,
  "validate": "npx tsc --noEmit",
  "validateTimeout": 300000,
  "history": ".tiny-edit-history",
  "comments": ".tiny-edit-comments",
  "tasks": ".tiny-edit-tasks",
  "attachments": ".tiny-edit-attachments",
  "sandbox": {
    "root": ".",
    "allow": ["../shared/**"],
    "deny": ["**/*.env", "**/secrets/**"]
  }
}
```

| Key               | Type       | Equivalent flag                |
| :---------------- | :--------- | :----------------------------- |
| `prettier`        | `boolean`  | `--prettier` / `--no-prettier` |
| `validate`        | `string`   | `--validate`                   |
| `validateTimeout` | `number`   | `--validate-timeout`           |
| `comments`        | `string`   | `--comments`                   |
| `tasks`           | `string`   | `--tasks`                      |
| `attachments`     | `string`   | `--attachments`                |
| `history`         | `string`   | `--history`                    |
| `sandbox.root`    | `string`   | `--root`                       |
| `sandbox.allow`   | `string[]` | `--allow`                      |
| `sandbox.deny`    | `string[]` | `--deny`                       |

A malformed file is a hard error (exit `2`). Silently ignoring it would make the
command behave differently from what the file says, which is worse than not
starting.

---

## Automatic formatting

Install Prettier 3 in the project and set `"prettier": true` in `.tiny-edit.json` to format each proposed text edit automatically. Formatting defaults to off. Use `--prettier` for one command or `--no-prettier` to skip it.

```bash
tiny-edit write src/example.js --content 'const n=1' --prettier --dry-run --diff
```

The CLI passes the proposed text to Prettier on stdin with the target path after newline processing. Prettier reads project settings and can override line endings. Only enable this in trusted projects because local tools and configuration can execute code. Unknown file types keep their text. Formatting runs for previews and checks too, so diffs, validation and history use the formatted result. A missing formatter, syntax error or two-minute timeout stops the edit with exit code 2 before writing. Both `bulk` and `replace-all` prepare all results before writing. File copies, moves, removals and collection commands skip formatting.

## Sandbox

For each guarded target the root is resolved in this order:

1. `--root <dir>`, when given.
2. Configured `sandbox.root`, relative to the configuration file.
3. The repository root, when the current folder is inside a git checkout.
4. **Nothing** — outside a repository the sandbox is off, because there is no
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

`--no-sandbox` disables the guard. The guard covers the targets below. Check
backup and history locations separately. Validators can run shell commands.

### What is protected

| Command                                                                       | Checked                         |
| :---------------------------------------------------------------------------- | :------------------------------ |
| `write`, `create`, `append`, `prepend`                                        | the target                      |
| `replace`, `insert`, `delete`, `replace-block`, `patch`, `transform`, `apply` | the target                      |
| `copy`                                                                        | the destination                 |
| `move`                                                                        | the source and the destination  |
| `remove`                                                                      | every path                      |
| `replace-all`                                                                 | every matched file              |
| `bulk`                                                                        | every file in the plan          |
| `comments`, `tasks`                                                           | collection and record paths     |
| `attachments`                                                                 | storage, parent, source, export |

---

## Attachments

`tiny-edit attachments add` copies a regular file, including binary files, into
`.tiny-edit-attachments`. Set `"attachments": "project/files"` in `.tiny-edit.json`
or override it with `--attachments <dir>`. Relative paths start at the working directory.
Keep the same folder settings across commands, including `--comments` and `--tasks`
when linking. The sandbox checks the source, managed files and export destination.

```bash
tiny-edit attachments add report.pdf --json
tiny-edit attachments add screenshot.png --comment "$comment"
tiny-edit attachments add log.txt --task "$list"
tiny-edit attachments list --task "$list" --json
tiny-edit attachments link "$id" --task "$list" --item "$item"
tiny-edit attachments show "$id"
tiny-edit attachments export "$id" restored.pdf
tiny-edit attachments unlink "$id"
tiny-edit attachments delete "$id" --dry-run
```

Use the saved `record.id` from `add --json`. Each ID owns a JSON record and a binary
copy. Files with the same name can coexist. Export requires a new filename in an
existing directory. Use `--check` or `--dry-run` to preview mutations.

Each attachment has at most one target. Use the same selectors with `add`, `link`
and `list`. Filtering by list includes its items. Linking validates the new target
and replaces any previous association. Deleting a parent preserves the file and
its target IDs. Use `unlink` to clear them. Only `attachments delete` removes
the managed copy and metadata. There is no history or undo.

```js
import { attachments, comments } from 'tiny-essentials/bin/edit';

const files = attachments({ dir: 'project/files', comments: 'notes', tasks: 'lists', write: true });
const file = files.add('report.pdf');
const commentId = comments({ dir: 'notes', write: true }).add('Review report').id;
files.link(file.id, { comment: commentId });
const reports = files.list({ comment: commentId });
files.export(file.id, 'restored.pdf');
```

Each record includes `id`, `createdAt`, `author`, `name`, `size` in bytes and `target`.
A standalone attachment has an empty target object. For a task item use
`{ task: listId, item: itemId }` as the second argument to `add` or `link`, or as
the filter for `list`. The CLI returns metadata only. Use `export` to retrieve the bytes.

The JavaScript API previews changes by default. Pass directories explicitly to
match CLI overrides. Use `files.show(id)`, `files.unlink(id)` and `files.delete(id)`
for the other operations.

## Comments and task lists

Use `comments` for project notes and `tasks` for checklists. Each command accepts a
directory flag that overrides the matching key in `.tiny-edit.json`. Relative paths
start at the working directory, as with `--history`. The defaults are
`.tiny-edit-comments` and `.tiny-edit-tasks`. The first write creates the folder.

```bash
tiny-edit comments add "Check the migration" --author Ana
tiny-edit comments list
tiny-edit comments show "$comment"
tiny-edit comments edit "$comment" "Migration verified"
tiny-edit comments delete "$comment" --dry-run
```

Use the full IDs printed by the commands for `$comment`, `$list` and `$item`.
In filesystem mode, each comment and each list has its own JSON file, with an ID, author and ISO
creation time (`createdAt`). The author defaults to `USER`, then `USERNAME`, then
`anonymous`. A list requires a title and defaults to an empty description.

```bash
tiny-edit tasks create --title "Release" --description "Before publishing" --author Ana
tiny-edit tasks list
tiny-edit tasks add "$list" "Run tests"
tiny-edit tasks show "$list"
tiny-edit tasks edit "$list" "$item" "Run all tests"
tiny-edit tasks done "$list" "$item"
tiny-edit tasks undone "$list" "$item"
tiny-edit tasks remove "$list" "$item"
tiny-edit tasks delete "$list"
```

Items start unchecked. Editing text preserves the item ID and completion state.
`remove` deletes one item. `delete` deletes the entire file, including all items.
Use `--dry-run` to preview either operation. The sandbox applies to both folders and their files.
These commands skip text validators, backups and edit history. Deleting a record
cannot be undone through `history`. For a valid mutation, `--check` skips the write
and exits with code 1 even if the requested state already matches.

With `--json`, the default action (`list`) returns an array ordered newest first,
`show` returns one record, and mutations return `{ action, dryRun, check, record }`.
Read `record.id` after creation and `record.items` after adding an item.

## Edit history (audit log)

`--history <dir>` records text edits as JSON. Configuration can also enable it.
Entries contain full file contents. Keep them out of source control and avoid storing secrets.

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
| `--limit <n>`      | up to the first `n` results.                |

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

### History and failures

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

Text edits can run a validator after writing. Review the command first and
see [Safety](#safety) for rollback scope. Previewing skips validation.
`copy`, `move` and `remove` skip validation and history.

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
disables it for one call. When validation fails, inspect the error and verify the
rollback before retrying. Keep the configured validator enabled during retries.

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

These snippets illustrate command syntax. For text edits, add `--dry-run --diff`
before applying a command. Review `bulk` plans separately with `--dry-run`.

### Read before you write

Use `info` for file metadata and `view` for the line numbers used by editing commands.

`info --json` includes octal `mode`, symbolic `permissions` (such as `rwxr-xr-x`), owner `uid`, group `gid` and the username `owner` when available through `id -nu` (otherwise `null`). Permissions and IDs reflect the platform’s filesystem support. The ISO UTC timestamps are `created` (reported birth time), `accessed` (before reading the contents), `modified` (data) and `changed` (file status, including permission changes). Some filesystems approximate birth time.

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
tiny-edit search src --no-ignore-case --pattern '\boldName\b'

# 2. Preview the rewrite
tiny-edit replace-all src --pattern '\boldName\b' --replacement 'newName' --dry-run --diff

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
# Use a single-file patch prepared against the current contents.
tiny-edit patch src/app.mjs --patch change.diff --dry-run --diff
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

`bulk` computes the plan before writing files in sequence. Paths are relative
to the working directory. Supply `edits` or `content` for each file. Omitting both
sets its content to an empty string.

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

Compare an existing snapshot with the edited file, or inspect the working tree.
For new untracked files use `view` because ordinary `git diff` omits them.

```bash
tiny-edit diff old.mjs new.mjs
git diff -- src/app.mjs
tiny-edit transform src/app.js --op trim-trailing --check --diff
```

## Options

| Option                         | Description                                                                    |
| :----------------------------- | ------------------------------------------------------------------------------ |
| `--content <text>`             | New content. `\n` and `\t` are expanded.                                       |
| `--content-file <f>`           | Read the new content from a file.                                              |
| `--stdin`                      | Read the new content from stdin.                                               |
| `--flags <flags>`              | Extra regular expression flags.                                                |
| `--algorithm <name>`           | `hash` only: digest to use. Default: `sha256`.                                 |
| `--context <n>`                | `diff`/`search`: lines of context. Default: `3` / `0`.                         |
| `--matching <re>`              | `delete` only: remove every line that matches.                                 |
| `--invert`                     | `delete --matching`: keep only the matches.                                    |
| `--before`                     | `insert` only: write above the line instead of below.                          |
| `--recursive`                  | `remove` only: remove a folder and its content.                                |
| `--plan <file>`                | `bulk` only: the plan to apply (same as the positional).                       |
| `--literal`                    | Treat the pattern as a literal string.                                         |
| `--expect <n>`                 | `replace` only. Require exactly `n` substitutions after limits.                |
| `--count <n>`                  | Replace at most `n` matches. Must be a positive integer.                       |
| `--first`                      | Replace only the first match.                                                  |
| `--all`                        | Replace every match (the default).                                             |
| `--regex`                      | Accepted for symmetry with `--literal`.                                        |
| `--glob <g>`                   | `search` and `replace-all`. Filter files by glob.                              |
| `--ignore-file <p>`            | Use this file instead of the closest `.gitignore`.                             |
| `--no-ignore`                  | Walk every file, ignoring `.gitignore` entirely.                               |
| `--root <dir>`                 | Anchor the sandbox at this folder.                                             |
| `--allow <glob>`               | Re-enable a path the sandbox would reject.                                     |
| `--deny <glob>`                | Block a path the sandbox would accept.                                         |
| `--no-sandbox`                 | Disable the sandbox.                                                           |
| `--validate <cmd>`             | Run this command after writing. Non zero rolls back.                           |
| `--validate-timeout <ms>`      | Kill the validator after this long. Default: 120000.                           |
| `--prettier` / `--no-prettier` | Enable or skip automatic formatting for this command.                          |
| `--no-validate`                | Skip the validator configured by `.tiny-edit.json`.                            |
| `--comments <dir>`             | Override the comment folder for this invocation.                               |
| `--attachments <dir>`          | Override the attachment folder for this invocation.                            |
| `--comment <id>`               | Select a comment for attachment add, link or list.                             |
| `--task <list>`                | Select a task list for attachment add, link or list.                           |
| `--item <id>`                  | Select an item within the list specified by `--task`.                          |
| `--tasks <dir>`                | Override the task list folder for this invocation.                             |
| `--title <text>`               | Required title for `tasks create`.                                             |
| `--description <text>`         | Optional description for `tasks create`.                                       |
| `--author <name>`              | Author for new comments, lists and attachments.                                |
| `--env <file>`                 | Select TinyCoder storage settings.                                             |
| `--history <dir>`              | Select the edit history directory or SQL scope.                                |
| `--history-note <t>`           | Note stored with the history entry.                                            |
| `--limit <n>`                  | `history` only: how many entries to print.                                     |
| `--file <path>`                | `history` only: filter by path.                                                |
| `--since <when>`               | `history` only: entries at or after this time.                                 |
| `--until <when>`               | `history` only: entries at or before this time.                                |
| `--grep <text>`                | `history` only: filter by note, path or diff.                                  |
| `--command <name>`             | `history` only: filter by the command that edited.                             |
| `--content-from <f>`           | Read the new content from a file (`-` for stdin).                              |
| `--ignore-case`                | `search` only: case insensitive (the default).                                 |
| `--no-ignore-case`             | `search` only: make the pattern case sensitive.                                |
| `--encoding <name>`            | File encoding. Default: `utf8`.                                                |
| `--eol <lf\|crlf>`             | Rewrite the end of line.                                                       |
| `--ensure-newline`             | Ensure the file ends with a newline.                                           |
| `--check`                      | Preview text, comment or task changes. Unsafe for `copy`, `move` or `remove`.  |
| `--diff`                       | Show a unified diff for single-file text edits and `replace-all` in text mode. |
| `--force`                      | `create` overwrites an existing file.                                          |
| `--no-clobber`                 | `write`/`copy`/`move` refuse an existing target.                               |
| `--dry-run`                    | Do not write anything.                                                         |
| `--backup[=suffix]`            | Write a backup before editing. Default suffix: `.bak`.                         |
| `--json`                       | Request structured output. `read`, `diff` and `history diff` emit text.        |
| `--quiet`                      | Only print errors.                                                             |
| `--no-color`                   | Disable ANSI colors.                                                           |
| `--help`, `-h`                 | Show the help message.                                                         |
| `--version`, `-v`              | Show the version.                                                              |

## Exit codes

| Code | Meaning                                                                                               |
| :--- | :---------------------------------------------------------------------------------------------------- |
| `0`  | Success, including a successful preview or an unchanged file.                                         |
| `1`  | `diff` found differences, `search` found no matches, or a supported `--check` detected pending edits. |
| `2`  | Error, including an invalid pattern, a failed expectation or a failed validator.                      |

For `replace`, zero substitutions normally exit with `2`. Use `--expect 0` to assert
absence or `--allow-empty` to permit a missing pattern. For `replace-all`, inspect
`files` and `replacements` even on exit `0`. Its `--check` reports matching files
even when replacement text is identical.

## Safety

Text edits use a temporary sibling and rename per file. A batch can be partially
written if an I/O error interrupts it. A failed validator restores the current file
for `replace-all` and triggers rollback of the written plan for `bulk`. Check the
result after errors. Validator side effects are outside this rollback.

For text edits, `--backup` copies the previous contents to `<file>.bak`. Use
`--backup=.orig` for a custom suffix. Check for existing backups before writing.
Only clean up files you created for the task.

## Pair source edits with JSDoc

Put `--prompt` first on `tiny-edit`, `tiny-jsdoc` or `tiny-coder` for guidance on stderr.
Keep stdout separate for JSON. For example, given a documented TypeScript function
`export function next(x: number) { return x + 1; }`, change the increment and its description together.

```bash
tiny-jsdoc --prompt src/math.ts list --kind function --name '/^next$/' --json
tiny-edit --prompt view src/math.ts --json
tiny-edit replace src/math.ts --literal --expect 1 --pattern 'return x + 1;' --replacement 'return x + 2;' --dry-run --diff
```

Check that the single hunk belongs to the selected function. After approval repeat the replacement
without `--dry-run`. Refresh the selection before editing documentation.

```bash
tiny-jsdoc src/math.ts list --kind function --name '/^next$/' --json
tiny-jsdoc src/math.ts edit --kind function --name '/^next$/' --description 'Add two to x.'
```

Review the preview and repeat only the last command with `--fix`. Repeat the list and view
commands, check the final diff and test the behavior. A successful empty query is a reason to
stop and check the selector. For methods, add `--kind method --in Counter --depth 1` in place
of `--kind function`. Never reuse line numbers from a previous revision.

For JavaScript without a block, run `tiny-jsdoc src/math.js coverage --no-jsdoc --json`,
read the declaration with `tiny-edit view src/math.js --range 8:20` using the reported range,
then preview `tiny-jsdoc src/math.js add --line 12 --description 'Add two to x.'` with the
actual declaration line. Verify parameter names and return types before applying with `--fix`.
See the [browser workflow](../coder/TinyCoder.md#browser-workspace) for asynchronous editing.
