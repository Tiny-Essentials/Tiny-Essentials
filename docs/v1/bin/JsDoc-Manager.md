# JSDoc Manager (`tiny-jsdoc`) — Beta

> 🏷️ **Since v1.30.3**

> **Beta.** The command is usable and tested, but the flags and the output format may
> still change in a backwards incompatible way. `tiny-jsdoc --version` prints
> `1.0.0-beta` while the beta lasts.

`tiny-jsdoc` finds JSDoc blocks, checks coverage and edits documentation in JavaScript
and TypeScript files. Its scanners use heuristics. Verify the source when a result is
ambiguous or a declaration is missing from a report.

```bash
# Find undocumented functions exported directly from one module
npx tiny-jsdoc src/math.mjs coverage --no-jsdoc --kind function --top-level --modifier export --json

# Inspect the existing block for Calculator.add
npx tiny-jsdoc src/math.mjs list --kind method --in Calculator --depth 1 --name '/^add$/' --json
```

## Workflow for AI agents

Use the project's installed `tiny-jsdoc` binary. The examples use `npx` from a project
with `tiny-essentials` installed. From the root of the Tiny Essentials repository, use
`npm run jsdoc --`. For machine-readable output, use `npm run --silent jsdoc --` so npm
does not prepend its script banner. Parse stdout only. The beta notice goes to stderr.

1. **Read the source first.** Identify the declaration, its contract and any existing
   local changes. Choose an explicit file and [select the API surface](#targeting-functions-methods-and-exports). Omitting the path scans the working directory.
2. **Check the selection.** Use `list --json` for existing blocks. For missing documentation,
   use `coverage --no-jsdoc --json`. A plain name is a substring. Use an anchored pattern
   such as `--name '/^sum$/'` and check the file, scope, line and match count. For a
   single-target task, resolve zero or multiple matches before writing.
3. **Preview the intended operation.** Omit `--fix`. Check the selected files and counts.
   `order` shows the proposed indexes. Other previews may only summarize the change.
   Use `--help` to check flag spellings because unsupported flags can be ignored.
4. **Apply the verified operation once.** Keep the path, filters and operation unchanged
   and append `--fix`. Only do this for requested edits. For a review, report findings
   without modifying files.
5. **Read back and verify.** Query by stable name and scope, inspect the diff, and run
   relevant checks. Re-read line numbers and tag indexes after each change. A successful
   exit can mean zero matches. If a command fails, inspect the files before retrying.

For example, place the parameters of `sum` before its return tag in one file.
Replace the example path and name with the actual target.

```bash
npx tiny-jsdoc src/math.mjs list --name '/^sum$/' --json
npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --json
npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --priority param,returns
# After verifying the preview
npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --priority param,returns --fix
npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --priority param,returns --check
git diff -- src/math.mjs
```

Priority moves all listed groups ahead of unlisted tags. To keep other positions
fixed, inspect the indexes and use `--swap` instead. Never replay a swap to verify it.

Follow the repository's release policy. In the Tiny Essentials repository, use `npm run check-since`
and `npm run check-since:fix` for release provenance. Never assign a version with
`tiny-jsdoc edit` or the JavaScript API.

### Writing comments from a temporary JSON file

Quote each text argument, including the entire `tag=value` pair. Use `\n` for a new line
and `\n\n` for a blank line. The writer supplies indentation and a leading `*` on each
line. Do not put comment delimiters or leading stars in the text.

```bash
npx tiny-jsdoc src/images.js edit --name '/^format$/' \
  --description "Formats the local fave data object.\n\nKeeps the original image." \
  --set "param={ImageObj|ImageResult} img - The image object to format." \
  --set "returns={ImageObj}"
```

For several edits, save a reusable JSON object in a temporary directory outside the
source tree. Use `--ops` for input. The `--json` flag selects report output.
This shell example previews an edit to an existing block with two parameters.

```bash
work=$(mktemp -d)
cat > "$work/search.json" <<'JSON'
{
  "description": "Submits the search query.\n\nUses the selected mode.",
  "set": [
    "param={string} newQuery - Search text.",
    "param={string} newMode - Search mode."
  ],
  "prefix": "-"
}
JSON
npx tiny-jsdoc src/search.js list --name '/^submit$/' --json
npx tiny-jsdoc src/search.js edit --name '/^submit$/' --ops "$work/search.json"
```

Verify the selection and preview before repeating the edit with `--fix`. Read the
block again and check that **both names and both types** survived. Keep temporary
plans out of commits. Use a separate plan per selection. Every match receives the
same operations. Keep paths, filters, `--sort` and `--fix` on the command line.

For a missing block, save the following as `$work/format.json` and preview with
`npx tiny-jsdoc src/images.js add --name '/^format$/' --ops "$work/format.json"`.

```json
{
  "description": "Formats the local fave data object.",
  "add-tag": [
    "param={ImageObj|ImageResult} img - The image object to format.",
    "returns={ImageObj}"
  ]
}
```

Both commands accept `description`, `set` and `add-tag`. Only `edit` accepts
`remove-tag`, `replace`, `with` and `prefix`. Use strings, or arrays of strings for
repeatable tag operations. Supply each field in one place only.

```bash
npx tiny-jsdoc src/search.js edit --name '/^submit$/' --replace "Search text." --with "Query text.\nMay be empty."
npx tiny-jsdoc src/search.js edit --name '/^submit$/' --prefix "-"
npx tiny-jsdoc src/types.js edit --kind typedef --name '/^Dispatch$/' --description "Dispatches a value."
```

Replacement runs last and matches literal single-line text anywhere inside selected
comments, including types and names. Use a narrow selection. A prefix standardizes
the separator before existing descriptions on typed or named tags, for example
`@param {string} newQuery - Search text.`. It leaves templates, typedefs and callbacks
alone. Keep `@template T` in the same block as each generic alias, such as
`@typedef {import('react').Dispatch<T>} Dispatch`. Select by alias name because
several adjacent blocks can declare their own `T`.

TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`) are included by default. Use
`--kind typedef` for interfaces and type aliases. Only omit a type when it already
exists in the tag or the TypeScript signature. For example, `--set "param=query - Text."`
can document `declare function submit(query: string): void;`. The CLI checks common
explicit annotations heuristically. Supply the full type for complex signatures.

### Targeting functions, methods and exports

Start with one implementation file. Reserve `src list` and unfiltered `src coverage`
for project-wide inventories. `search` looks through comment text, so it can return
unrelated mentions and cannot find a declaration that has no block.

Choose one row for the task. Append its filters to `npx tiny-jsdoc src/math.mjs coverage --no-jsdoc`
and finish with `--json`. To inspect existing blocks, replace `coverage --no-jsdoc` with `list`.

| Target                                                        | Filters                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| Module functions, including local helpers and assigned arrows | `--kind function --top-level`                               |
| Directly exported functions only                              | `--kind function --top-level --modifier export`             |
| Directly exported classes only                                | `--kind class --top-level --modifier export`                |
| Both exported functions and classes                           | `--kind function,class --top-level --modifier export`       |
| Direct methods of a top-level class                           | `--kind method --in Calculator --depth 1`                   |
| Only its static methods                                       | `--kind method --in Calculator --depth 1 --modifier static` |
| Its constructor and accessors                                 | `--kind constructor,get,set --in Calculator --depth 1`      |

**Follow exports to their declarations.** For `export { sum as total }` or a re-export
from an index file, open the defining module and select the local name with
`--kind function --top-level --name '/^sum$/'`. Use `--modifier export` only when
the declaration itself carries `export`. An exported arrow such as `export const twice = n => n * 2`
matches `--kind function` even when the coverage report labels it `const`.

**Check class members separately.** Once you identify an exported class, drop
`--modifier export` and `--top-level` for its members. Methods do not inherit the
class's export modifier. `--kind method` also matches object methods, and `--in`
matches any enclosing scope. For a top-level class, `--depth 1` excludes methods
inside nested objects. Check the parent and skip private or internal members when
documenting the public API. For a nested class, adjust the depth to match the source.

#### Add one missing method block

Suppose `Calculator.add(a, b)` takes two numbers and returns their sum. Check the
signature and contract first. Keep the same selection throughout the operation.

```bash
npx tiny-jsdoc src/math.mjs coverage --no-jsdoc --kind method --in Calculator --depth 1 --name '/^add$/' --json

# Preview only after finding exactly one missing entry under Calculator
npx tiny-jsdoc src/math.mjs add --kind method --in Calculator --depth 1 --name '/^add$/' \
  --description 'Adds two numbers.' \
  --add-tag 'param={number} a - First operand.' \
  --add-tag 'param={number} b - Second operand.' \
  --add-tag 'returns={number} The sum.'
```

If `missing` is empty, run the `list` query below before widening the scope.
Use `edit` for an existing block. If both queries are empty, check the file,
local name, kind and depth against the source. For a verified preview, append
`--fix` to the `add` command once, then confirm the block and review the diff.

```bash
npx tiny-jsdoc src/math.mjs list --kind method --in Calculator --depth 1 --name '/^add$/' --json
git diff -- src/math.mjs
```

## Argument order

Place optional paths **before** the command.

```text
tiny-jsdoc [path...] <command> [arguments] [options]
```

```bash
tiny-jsdoc src list            # every block under src/
tiny-jsdoc src coverage        # coverage of src/
tiny-jsdoc src search 'cache'  # search inside src/
tiny-jsdoc list                # no path: the current folder is used
tiny-jsdoc src                 # no command: `list` is used
```

## Commands

| Command         | What it does                                              |
| :-------------- | :-------------------------------------------------------- |
| `list`          | Lists the blocks (default command).                       |
| `search <text>` | Lists the blocks that contain `text`.                     |
| `coverage`      | Reports the declarations that have no JSDoc block.        |
| `add`           | Adds a block above a declaration.                         |
| `edit`          | Adds, sets or removes tags.                               |
| `remove`        | Removes the matching blocks.                              |
| `order`         | Inspects and reorders tags within each block.             |
| `tags`          | Counts how many times each tag is used.                   |
| `templates`     | Reports `@template` parameters that no type uses.         |
| `describe`      | Moves a description written below the first tag above it. |

See [which selection applies](#which-selection-applies) before reusing filters across commands.

## Selecting blocks

> This page documents the flags that are specific to `tiny-jsdoc`. The core selection flags
> (`--kind`, `--not-kind`, `--name`, `--in`, `--modifier`) are shared by every binary;
> `--all-kinds`, `--file`, `--line` and the depth family (`--depth`, `--min-depth`,
> `--max-depth`, `--top-level`, `--nested`) are `tiny-jsdoc`-only. Both groups are described
> once in [**The filter language**](./Filters.md).

```bash
# Free text, anywhere in the block
npx tiny-jsdoc src list --text 'rate limit'

# Blocks that have a tag
npx tiny-jsdoc src list --tag deprecated

# Blocks that have none of these tags
npx tiny-jsdoc src list --missing-tag since --missing-tag example

# Blocks without any tag at all
npx tiny-jsdoc src list --no-tags

# Blocks without a description and without tags
npx tiny-jsdoc src list --empty

# Blocks that have at least one of these tags
npx tiny-jsdoc src list --any-tag deprecated --any-tag internal

# A single tag value
npx tiny-jsdoc src list --tag-value 'param=callback'

# Only the blocks that document a given kind of declaration
npx tiny-jsdoc src list --kind function
npx tiny-jsdoc src list --kind class --kind typedef
npx tiny-jsdoc src list --kind method,get,set

# Negation and intersection
npx tiny-jsdoc src list --not-kind function
npx tiny-jsdoc src list --all-kinds function,const

# Where the block lives
npx tiny-jsdoc src list --in TinyRouter
npx tiny-jsdoc src list --top-level
npx tiny-jsdoc src list --nested --depth 2

# What the declaration is called and which modifiers it carries
npx tiny-jsdoc src list --name render
npx tiny-jsdoc src list --name '/^_/'
npx tiny-jsdoc src list --modifier async --kind function

# A regular expression over the raw block
npx tiny-jsdoc src list --regex 'TODO|FIXME'

# Only files whose path contains a substring
npx tiny-jsdoc src list --file libs/math

# Only files with these extensions (default: mjs, js, cjs, mts, ts, cts, jsx, tsx)
npx tiny-jsdoc src list --ext .mjs,.ts
```

### Filtering by declaration kind

`--kind` keeps only the blocks that document a given kind of declaration. It is the
question you actually ask when you want to review every function, every class or every
getter of the tree (see [The filter language](./Filters.md#kinds) for the full table of
kinds and aliases):

```bash
npx tiny-jsdoc src list --kind function          # function declarations and values
npx tiny-jsdoc src list --kind class             # only classes
npx tiny-jsdoc src list --kind method,get,set    # comma separated
npx tiny-jsdoc src list --kind class --kind typedef  # or repeated
```

The kind is read from the declaration after the block (blank lines, `//` comments and
decorators are skipped), so it works on the declaration and not on the tag list. A block
that carries `@typedef`, `@callback` or `@interface` is always `typedef`, because it has
no declaration to inspect.

A declaration can have **more than one kind**, and `--kind` matches any of them. This is
what makes `--kind function` find the arrow functions and `--kind const` find every
constant, including the ones that hold a function:

```js
/** Arrow. */
export const arrow = () => 1; // ["function", "const"]

/** Plain. */
export const plain = 1; // ["const"]

/** Decl. */
export function fn() {} // ["function"]
```

```bash
npx tiny-jsdoc src list --kind function   # arrow and fn, but not `plain`
npx tiny-jsdoc src list --kind const      # arrow and plain, but not `fn`
```

| Kind          | Matches                                                             |
| :------------ | :------------------------------------------------------------------ |
| `class`       | `class A {}`, `const A = class {}`                                  |
| `function`    | `function a() {}`, `const a = () => {}`, `const a = function () {}` |
| `method`      | `a() {}` inside a class or object literal                           |
| `constructor` | `constructor() {}` inside a class                                   |
| `get`         | `get a() {}` inside a class                                         |
| `set`         | `set a(v) {}` inside a class                                        |
| `field`       | `a = 1;` inside a class                                             |
| `static`      | `static { ... }` inside a class                                     |
| `const`       | `const a = 1;`                                                      |
| `let`         | `let a = 1;`                                                        |
| `var`         | `var a = 1;`                                                        |
| `typedef`     | a block with `@typedef`, `@callback` or `@interface`                |
| `unknown`     | anything the classifier does not recognise                          |

A declaration that spans several lines is joined before it is classified, so
`export const handler =` on one line and `() => {}` on the next is still a `function`.

#### Combining the kind filters

| Flag                | Meaning                                                   |
| :------------------ | :-------------------------------------------------------- |
| `--kind <kind>`     | The declaration has **at least one** of these kinds (OR). |
| `--all-kinds <k>`   | The declaration has **every** one of these kinds (AND).   |
| `--not-kind <kind>` | The declaration has **none** of these kinds.              |

```bash
npx tiny-jsdoc src list --kind function --not-kind const  # exclude const bindings
npx tiny-jsdoc src list --all-kinds function,const        # function-valued constants
```

Every kind accepts the aliases `fn`, `func`, `ctor`, `getter`, `setter`, `property`,
`constant` and `type`, and is case insensitive. `tiny-jsdoc --list-kinds` prints the
canonical list.

### Filtering by scope

The scope filters answer _where_ the block lives, which is what makes it possible to look
inside a single class:

```bash
npx tiny-jsdoc src list --in TinyRouter        # any block nested in TinyRouter
npx tiny-jsdoc src list --in TinyRouter --kind method
npx tiny-jsdoc src list --top-level            # not nested in anything
npx tiny-jsdoc src list --nested               # nested at least one level
npx tiny-jsdoc src list --depth 1              # exactly one level deep
npx tiny-jsdoc src list --min-depth 2          # two levels or more
npx tiny-jsdoc src list --max-depth 1          # at most one level
```

`--in` matches the name of any enclosing class, function or object literal, so
`--in Widget --kind method` can include methods nested inside other members of `Widget`.

### Filtering by name and modifier

```bash
npx tiny-jsdoc src list --name render          # substring, case insensitive
npx tiny-jsdoc src list --name '/^_/'          # /regex/ syntax
npx tiny-jsdoc src list --modifier async       # async declarations
npx tiny-jsdoc src list --modifier export --kind class
```

The known modifiers are `export`, `default`, `async`, `static`, `get`, `set`, `generator`,
`private`, `readonly`, `abstract` and `override`.

### The JSON output

`list --json` and `search --json` return an array. An empty result is `[]`. Each match looks like this example.

```json
{
  "file": "src/Widget.mjs",
  "line": 12,
  "endLine": 18,
  "kind": "method",
  "kinds": ["method"],
  "name": "render",
  "parent": "Widget",
  "parentKind": "class",
  "depth": 1,
  "scope": [{ "type": "class", "name": "Widget" }],
  "description": "Renders the widget.",
  "tags": []
}
```

### Which selection applies?

| Command                                                          | Unit selected                          | How to target it                                                            |
| :--------------------------------------------------------------- | :------------------------------------- | :-------------------------------------------------------------------------- |
| `list`, `search`, `tags`, `templates`, `order`, `edit`, `remove` | Existing blocks                        | Use block filters. A one-based `--line` can be anywhere inside the block.   |
| `coverage`                                                       | Recognized declarations                | Use declaration filters. `--line` selects the declaration line.             |
| `add` without `--line`                                           | Undocumented declarations              | Preview with `coverage --no-jsdoc --json` and the same declaration filters. |
| `add --line N`                                                   | Insertion point                        | Use one explicit file. Other query filters do not narrow this operation.    |
| `describe`                                                       | All eligible blocks in the input files | Restrict paths. Block filters such as `--name` and `--line` are ignored.    |

Declaration filters include `--kind`, `--name`, `--in` and `--modifier`. Block-only
conditions such as `--tag`, `--text` and `--no-description` cannot constrain a
declaration scan. Use `list --no-description` to find existing blocks without prose.
Use `coverage --no-jsdoc` for declarations missing the entire block.

```bash
npx tiny-jsdoc src coverage --in TinyRouter --kind method --no-jsdoc --json
npx tiny-jsdoc src templates --name '/^_/' --json
```

### Filtering by version

`--since` reads the first `@since` value in each block. The built-in matcher supports the following range forms, including inclusive hyphen ranges such as `1.2.0 - 1.8.0`. It implements a subset of SemVer range syntax.

```bash
npx tiny-jsdoc src list --since '1.30.0'          # exactly 1.30.0
npx tiny-jsdoc src list --since '>=1.20.0'        # 1.20.0 or newer
npx tiny-jsdoc src list --since '^1.20.0'         # compatible with 1.20.0
npx tiny-jsdoc src list --since '~1.20.0'         # patch releases of 1.20.x
npx tiny-jsdoc src list --since '>=1.0.0 <2.0.0'  # intersection
npx tiny-jsdoc src list --since '1.0.0 || 2.0.0'  # union
```

## Managing tag order

Use `order` to inspect the tags of each selected block. **Indexes start at zero**
and restart in every block. The line beside each tag is its one-based source line.
Use `--line` to select a block or `--name` to select a declaration.

```bash
npx tiny-jsdoc src/math.mjs order --name sum
```

```text
src/math.mjs:8
  [0] line 10  @returns {number} Total.
  [1] line 11  @param {number} left - First value.
  [2] line 12  @param {number} right - Second value.
```

Choose one operation per invocation. Each example starts with the order above.

| Option                     | Resulting indexes | Effect                                                               |
| :------------------------- | :---------------- | :------------------------------------------------------------------- |
| `--swap 1,2`               | `[0,2,1]`         | Exchange the two parameters.                                         |
| `--move 0,2`               | `[1,2,0]`         | Move the return tag to final index 2.                                |
| `--permutation 2,1,0`      | `[2,1,0]`         | Specify every original index exactly once.                           |
| `--priority param,returns` | `[1,2,0]`         | Rank names in the given order. Repeated tags stay in relative order. |
| `--sort`                   | `[1,2,0]`         | Apply the built-in tag order.                                        |

Priority names are case-insensitive and accept an optional `@`. Unlisted tags
follow the named groups in their original relative order. The writer moves
continuation lines with each tag and preserves the description, blank separators,
indentation and line endings. A block without tags has an empty order.

```bash
# Preview the new order, then write it
npx tiny-jsdoc src/math.mjs order --line 8 --move 0,2
npx tiny-jsdoc src/math.mjs order --line 8 --move 0,2 --fix

# Inspect a batch or enforce a stable order in CI
npx tiny-jsdoc src order --min-tags 2 --json
npx tiny-jsdoc src order --priority template,param,returns --check
npx tiny-jsdoc src order --sort --fix
```

The JSON array contains one record per block. Each record includes `file`, `line`,
`current` (entries with `index`, `line`, `tag`, `name` and `text`), `order` (original
indexes in target order) and `changed`. Even with `--fix`, `current` describes the input.

An invalid index in any match cancels the operation before any file is written
and exits with code 2. Narrow mixed selections with `--min-tags` or `--max-tags`.
`--check` exits with code 1 if a change is needed and 0 otherwise. It defaults
to canonical order. Use `--priority` or `--sort` for repeatable checks because
a swap or move acts on the positions present at each run.

### JavaScript API

```js
import { load, sortTags } from 'tiny-essentials/bin/jsdoc';

const manager = await load(['src/math.mjs']);
const query = { name: '/^sum$/' };
const order = { op: 'move', indexes: [0, 2] };
const selected = manager.query(query);
if (selected.length !== 1) throw new Error('Expected one sum block');
for (const { block } of selected) {
  console.table(block.tags.map(({ tag, name, line }, index) => ({ index, tag, name, line })));
  console.log(sortTags(block.tags, order).map((tag) => tag.raw));
}
manager.edit(query, [], { order });
console.log(await manager.save({ dryRun: true }));
```

Use `op: 'swap'`, `'move'` or `'permutation'` with `indexes`, or pass a priority
array such as `{ order: ['param', 'returns'] }` to `edit` or `applyTagOperations`.
If you also add or remove tags, indexes refer to the list after those edits.
Use an empty operation list for a formatting-preserving reorder.

## Adding and editing

Omit `--fix` to preview. Append it after checking the selection. Use tag names without
the leading `@` in edit flags. The CLI processes all `--set` operations first, then
`--add-tag`, then `--remove-tag`.

- `--set` updates the first matching entry and preserves its omitted fields. Parameters,
  properties, templates, callbacks and typedefs match by name. Other occurrences stay
  in place. If no entry matches, the writer appends one.
- `--add-tag` appends a new occurrence. Repeating the command can create duplicates.
- `--remove-tag` removes every occurrence of the name. `remove` deletes whole blocks.
- `--description` alone replaces the prose. Tag edits may normalize formatting.
  Use `order` for position-only changes.
- `add --line` inserts above the specified line. Verify the declaration there first.
  With multiple input files it can insert at the same line in each file.

```bash
# Preview a single-valued tag replacement
npx tiny-jsdoc src/math.mjs edit --name '/^sum$/' --set 'deprecated=Use add instead.'

# Append a parameter only after checking existing parameter names
npx tiny-jsdoc src/math.mjs edit --name '/^sum$/' --add-tag 'param={number} right - Second value.'

# Remove all todo tags from the selected block
npx tiny-jsdoc src/math.mjs edit --name '/^sum$/' --remove-tag todo

# Add a block above the declaration on line 42
npx tiny-jsdoc src/math.mjs add --line 42 --description 'Adds two numbers.'

# Fill in missing prose or clear it
npx tiny-jsdoc src/math.mjs edit --name '/^sum$/' --no-description --description 'Adds two numbers.'
npx tiny-jsdoc src/math.mjs edit --name '/^sum$/' --description ''

# Preview removal of the entire block
npx tiny-jsdoc src/math.mjs remove --name '/^sum$/'
```

## Fixing a misplaced description

A `@tag` has no closing delimiter: once it starts, every following line belongs to it. A
sentence written between two tags is therefore invisible to every tool, and the block reads
as undocumented:

```js
/**
 * @template {any} T
 * In-memory cache manager to prevent duplicate requests.
 * @since — v1.29.0
 */
```

`describe` moves that sentence above the first tag. It never invents text, and it only
touches a block whose first tag is one that carries prose (`@template`, `@class`,
`@extends`, `@implements`, `@augments`, `@mixes`), so a `@param` phrase is never moved by
mistake.

```bash
npx tiny-jsdoc src describe           # show what would move
npx tiny-jsdoc src describe --fix     # write the changes
```

In the Tiny Essentials repository, `npm run prettier` also fixes misplaced descriptions.

## Coverage

`coverage` walks the AST-less declaration list and reports what has no block above it.

```bash
npx tiny-jsdoc src coverage
npx tiny-jsdoc src coverage --check   # exit code 1 when something is missing
npx tiny-jsdoc src coverage --json    # machine readable report
```

```
src/v1/libs/math/TinyRateLimiter.mjs:42  method TinyRateLimiter.reset

Documented  128/130 (98.5%)
Missing     2
Coverage    ████████████████████████ 98.5%
```

## `@template`

`templates` reports a `@template` that no type of the block uses, which is almost always a
leftover from a refactor:

```bash
npx tiny-jsdoc src templates
```

## Output

The default text report for `list` and `search` uses `file:start-end` for multiline blocks and `file:line` for single-line blocks.

```text
src/v1/libs/math/TinyRateLimiter.mjs:12-28 — A token bucket rate limiter.
```

`list` and `search` speak three formats:

```bash
npx tiny-jsdoc src list              # text, use --no-color to disable ANSI
npx tiny-jsdoc src list --json       # JSON
npx tiny-jsdoc src list --markdown   # Markdown, one fenced block per match
```

Set `NO_COLOR=1` or pass `--no-color` to disable ANSI colors in both the report and
the beta banner. Redirected output defaults to plain text. Use `FORCE_COLOR=1`
to request colors unless either opt-out is active.

`coverage --json` returns `{ summary, missing }`. `tags --json` maps tag names to counts.
`templates --json` lists unused template parameters. `order --json` reports current
and proposed positions. Only `list` and `search` support `--markdown`.
`--quiet` suppresses normal output unless `--json` is explicit.

## Exit codes

| Code | Meaning                                                                           |
| :--: | :-------------------------------------------------------------------------------- |
| `0`  | Success.                                                                          |
| `1`  | `--check`/`templates` found something, or a block could not be added.             |
| `2`  | The command could not run (bad arguments, no file matched, unreadable file, ...). |

## Programmatic API

The command is a thin layer on top of a small, dependency-free API. The package exposes it as
`tiny-essentials/bin/jsdoc`. The source file in the Tiny Essentials repository is
`src/v1/bin/jsdoc/index.mjs`.

```js
import { JsdocManager, load, parseSource } from 'tiny-essentials/bin/jsdoc';
```

### Quick start

```js
import { load } from 'tiny-essentials/bin/jsdoc';

const manager = await load(['src']);

console.log(manager.query({ tag: ['param'] }).length);
console.log(manager.coverage().summary);
```

### `load(targets?, options?)`

Creates a [`JsdocManager`](#jsdocmanager) and loads every file that matches `targets`
(a file, a folder or a glob). Without `targets` the current folder is used.

```js
const manager = await load('src');
const other = await load(['src', 'build'], { cwd: process.cwd() });
```

### `parseSource(source, file?)`

Parses a string without touching the file system. Useful for tests and for a language
server.

```js
import { parseSource } from 'tiny-essentials/bin/jsdoc';

const parsed = parseSource('/** Hi. */\nexport function a() {}');
console.log(parsed.blocks[0].description); // "Hi."
```

### `JsdocManager`

| Member                                   | Description                                                         |
| :--------------------------------------- | :------------------------------------------------------------------ |
| `load(targets?)`                         | Loads the files. Returns the manager.                               |
| `reload(file)`                           | Re-reads a single file from the disk.                               |
| `parsed`                                 | `ParsedFile[]` with the current state.                              |
| `query(query?)`                          | Blocks that match the query.                                        |
| `matches(block, query)`                  | Tests a single block.                                               |
| `tags(query?)`                           | `[{ tag, count }]`, most used first.                                |
| `coverage(options?)`                     | `{ summary, missing }`.                                             |
| `templates()`                            | `@template` parameters that no type uses.                           |
| `describe()`                             | Moves misplaced descriptions and returns the corrected block count. |
| `edit(query, operations, options?)`      | Applies tag operations. Returns the number of matched blocks.       |
| `remove(query)`                          | Removes the matching blocks. Returns how many were removed.         |
| `add({ file, line, description, tags })` | Inserts a block above `line`.                                       |
| `changed()`                              | Files whose source changed since `load()`.                          |
| `save({ dryRun })`                       | Writes the changed files. Returns the paths.                        |
| `source(file)`                           | Current source of a file, or `undefined`.                           |

### Editing

Nothing is written until `save()` is called, and `save({ dryRun: true })` returns the
files that _would_ change:

```js
import { load } from 'tiny-essentials/bin/jsdoc';

const manager = await load(['src/math.mjs']);
const query = { name: '/^sum$/' };
const matches = manager.query(query);
if (matches.length !== 1) throw new Error('Expected one sum block');

const path = matches[0].file.file;
manager.edit(query, [], { description: 'Adds two numbers.' });
console.log(manager.source(path));
console.log(await manager.save({ dryRun: true }));
// After reviewing the proposed source, call await manager.save().
```

Use absolute paths for `manager.add({ file, line, description })`, `reload(file)` and
`source(file)`. For an undocumented declaration, get the path from
`manager.coverage().missing` and the line from its `declaration.line`.

### Moving misplaced descriptions

`describe()` uses the same rules as `tiny-jsdoc describe` across all loaded files.
It moves existing prose above the first tag and leaves ambiguous text alone.

```js
import { load } from 'tiny-essentials/bin/jsdoc';

const manager = await load(['src']);
const corrected = manager.describe();
if (corrected) await manager.save();
```

### Low level building blocks

Import individual helpers from the public entry point as needed.

```js
import {
  parseFile, // (file, source) => ParsedFile
  matches, // (block, query) => boolean
  renderBlock, // ({ indent, description, tags }) => string
  applyTagOperations,
  collectDeclarations,
  satisfies, // (version, range) => boolean
  resolveFiles,
} from 'tiny-essentials/bin/jsdoc';
```

- `looksLikeProse(text)` checks a line for prose. `fixBlock(raw)` returns the corrected block
  text and `fixSource(source, blocks)` returns `{ source, changed }` with a count of corrected blocks.
- `setDescription(block, description)` returns new block text. Use `replaceBlock(source, block, text)`
  to apply it or `insertBefore(source, line, text)` to insert text before a one-based line.
- `classifyHeader(header)` identifies the scope type and name. The `DECL` and `MEMBER` regular
  expressions match declarations and class members. `SKIP_DIRECTORIES` lists ignored directory names.

### Query object

Combine only the conditions needed for the task. All conditions below apply together.

```js
manager.query({
  text: 'cache', // free text
  tag: ['param'], // every tag must be present
  anyTag: ['deprecated'], // at least one must be present
  missingTag: ['internal'], // none may be present
  hasDescription: true, // has (or has no) description
  since: '>=1.20.0 <2.0.0', // version range for @since
  tagValue: ['param=name'], // tag contains the value
  regex: 'TODO|FIXME', // regular expression over the raw block
  file: 'libs/math', // path filter
  kind: ['function', 'class'], // declaration the block documents
});
```

## Architecture

The CLI dispatches commands to modules under
[`src/v1/bin/jsdoc/`](../../../src/v1/bin/jsdoc):

| File              | Responsibility                                       |
| :---------------- | :--------------------------------------------------- |
| `declaration.mjs` | Classifies declarations, names and modifiers.        |
| `scope.mjs`       | Identifies enclosing declarations.                   |
| `describe.mjs`    | Detects misplaced prose.                             |
| `constants.mjs`   | Tags, extensions and folders that are never scanned. |
| `parser.mjs`      | Turns a file into a list of JSDoc blocks.            |
| `files.mjs`       | Resolves the paths and walks the tree.               |
| `filter.mjs`      | The query engine used by every command.              |
| `writer.mjs`      | Safe rewriting of a block.                           |
| `coverage.mjs`    | Finds the declarations without a block.              |
| `report.mjs`      | Text, JSON and Markdown output.                      |
| `version.mjs`     | Semver parsing and the `--since` range matcher.      |
| `args.mjs`        | The dependency-free command line parser.             |
| `api.mjs`         | `JsdocManager`, `load()` and `parseSource()`.        |
| `index.mjs`       | Public entry point that re-exports the API.          |
| `cli.mjs`         | The commands themselves.                             |

The parser records block offsets. The writer uses those offsets to replace selected
ranges. Inspect the diff after edits because tag operations can reformat the block.

## Combine with the editor

Use `tiny-jsdoc --prompt src/math.ts list --json` for agent instructions on stderr and blocks
on stdout. Follow the [paired editing recipe](./Edit.md#pair-source-edits-with-jsdoc) for
existing and missing blocks, or use the [browser workspace](../coder/TinyCoder.md#browser-workspace).
