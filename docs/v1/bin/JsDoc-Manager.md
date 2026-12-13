# JSDoc Manager (`tiny-jsdoc`) — Beta

> **Beta.** The command is usable and tested, but the flags and the output format may
> still change in a backwards incompatible way. `tiny-jsdoc --version` prints
> `1.0.0-beta` while the beta lasts.

`tiny-jsdoc` is the command line tool that keeps the JSDoc of the repository healthy. It parses every
`/** ... */` block, lets you query them like a database and writes the result back without ever
touching the code around the block.

```bash
npx tiny-jsdoc src list                 # every block under src/
npx tiny-jsdoc src coverage --check     # fail the build when a declaration is undocumented
npx tiny-jsdoc src search 'cache'       # free text search
```

## Why

The repository has hundreds of public symbols and a `@since` on every one of them. Keeping that
in sync by hand is error prone, so the manager treats the documentation as data: a block is a
record, a tag is a field and every command is a query.

## Argument order

The path is optional and comes **first**; the command comes after it:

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

`list`, `search`, `edit`, `remove`, `order` and `tags` accept the same selection flags, so a query can be
built once and reused. `coverage` and `templates` inspect the whole tree instead.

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
npx tiny-jsdoc src list --kind function          # only functions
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
export function fn {} // ["function"]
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
npx tiny-jsdoc src list --kind function --not-kind const  # named functions only
npx tiny-jsdoc src list --all-kinds function,const        # arrow functions only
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
`--in Widget --kind method` is the list of the methods of `Widget`.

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

`--json` reports everything the filters know about a block:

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

### Every command speaks the same query language

The filters are not a feature of `list`: every command that walks the tree accepts the
same flags, so a query you build once works everywhere.

```bash
# Which functions are still undocumented inside the router?
npx tiny-jsdoc src coverage --in TinyRouter --kind function

# The same question, but only the methods of the class
npx tiny-jsdoc src coverage --in TinyRouter --kind method --check

# Are there unused @template parameters in the new code only?
npx tiny-jsdoc src templates --name '/^_/'

# Document every function that has no block yet
npx tiny-jsdoc src add --kind function --description 'TODO' --fix
```

| Command     | Honours the query | Notes                                                       |
| :---------- | :---------------- | :---------------------------------------------------------- |
| `list`      | ✅                | The reference implementation.                               |
| `search`    | ✅                | `list` with a positional `--text`.                          |
| `order`     | ✅                | Each selected block has its own indexes.                    |
| `tags`      | ✅                | Counts the tags of the selected blocks.                     |
| `coverage`  | ✅                | The summary is computed over the selection.                 |
| `templates` | ✅                | Only the selected blocks are inspected.                     |
| `edit`      | ✅                | Only the selected blocks are rewritten.                     |
| `remove`    | ✅                | Only the selected blocks are removed.                       |
| `add`       | ✅                | Without `--line`, documents every declaration that matches. |
| `edit`      | ✅                | `--description` rewrites the prose of every match.          |

Because `coverage` and `templates` work on declarations instead of blocks, the filters
that only make sense for a block (`--tag`, `--since`, `--text`, `--regex`, `--empty`,
`--no-tags`, `--tag-value`) are ignored there instead of failing.

### Filtering by version

`--since` accepts the same ranges as `semver`, without the dependency:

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
const query = { name: 'sum' };
const order = { op: 'move', indexes: [0, 2] };
for (const { block } of manager.query(query)) {
  console.table(block.tags.map(({ tag, name, line }, index) => ({ index, tag, name, line })));
  console.log(sortTags(block.tags, order).map((tag) => tag.raw));
}
manager.edit(query, [], { order });
await manager.save();
```

Use `op: 'swap'`, `'move'` or `'permutation'` with `indexes`, or pass a priority
array such as `{ order: ['param', 'returns'] }` to `edit` or `applyTagOperations`.
If you also add or remove tags, indexes refer to the list after those edits.
Use an empty operation list for a formatting-preserving reorder.

## Adding and editing

Every mutation is a dry run until `--fix` is passed.

```bash
# Add a tag to every block that matches the query
npx tiny-jsdoc src edit --text 'rate limit' --set 'since=1.31.0' --fix

# Add a tag without replacing the existing ones
npx tiny-jsdoc src edit --tag internal --add-tag 'deprecated' --fix

# Remove a tag
npx tiny-jsdoc src edit --missing-tag since --remove-tag todo --fix

# Add a block above line 42
npx tiny-jsdoc src/file.mjs add --line 42 \
  --description 'Does the thing.' \
  --add-tag 'since=1.31.0' --fix

# Replace the description of every match, keeping the tags
npx tiny-jsdoc src edit --kind function --no-description \
  --description 'Explains what the function does.' --fix

# Clear the description of a single block
npx tiny-jsdoc src/file.mjs edit --line 42 --description '' --fix

# Remove every block that matches
npx tiny-jsdoc src remove --text 'obsolete' --fix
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

It is part of `npm run prettier`, so a misplaced description is fixed by the same command
that formats the code.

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

Each result is printed as `file:start-end`, where `start` is the line of the opening
`/**` and `end` the line of the closing `*/`:

```text
src/v1/libs/math/TinyRateLimiter.mjs:12-28 — A token bucket rate limiter.
```

`list` and `search` speak three formats:

```bash
npx tiny-jsdoc src list              # text, colored when stdout is a TTY
npx tiny-jsdoc src list --json       # JSON
npx tiny-jsdoc src list --markdown   # Markdown, one fenced block per match
```

`coverage`, `tags` and `templates` support `--json`; `--markdown` is only
implemented by `list` and `search`.

## Exit codes

| Code | Meaning                                                                           |
| :--: | :-------------------------------------------------------------------------------- |
| `0`  | Success.                                                                          |
| `1`  | `--check`/`templates` found something, or a block could not be added.             |
| `2`  | The command could not run (bad arguments, no file matched, unreadable file, ...). |

## Programmatic API

The command is a thin layer on top of a small, dependency-free API. The package exposes it as
`tiny-essentials/bin/jsdoc` (see `package.json#exports`); inside this repository the same module
is `src/v1/bin/jsdoc/index.mjs`:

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

| Member                                   | Description                                                 |
| :--------------------------------------- | :---------------------------------------------------------- |
| `load(targets?)`                         | Loads the files. Returns the manager.                       |
| `reload(file)`                           | Re-reads a single file from the disk.                       |
| `parsed`                                 | `ParsedFile[]` with the current state.                      |
| `query(query?)`                          | Blocks that match the query.                                |
| `matches(block, query)`                  | Tests a single block.                                       |
| `tags(query?)`                           | `[{ tag, count }]`, most used first.                        |
| `coverage(options?)`                     | `{ summary, missing }`.                                     |
| `templates()`                            | `@template` parameters that no type uses.                   |
| `edit(query, operations, options?)`      | Applies tag operations. Returns how many blocks changed.    |
| `remove(query)`                          | Removes the matching blocks. Returns how many were removed. |
| `add({ file, line, description, tags })` | Inserts a block above `line`.                               |
| `changed()`                              | Files whose source changed since `load()`.                  |
| `save({ dryRun })`                       | Writes the changed files. Returns the paths.                |
| `source(file)`                           | Current source of a file, or `undefined`.                   |
| `source(file)`                           | Current source of a file.                                   |

### Editing

Nothing is written until `save()` is called, and `save({ dryRun: true })` returns the
files that _would_ change:

```js
const manager = await load(['src']);

// Add @since to every block that does not have one.
manager.edit({ missingTag: ['since'] }, [{ op: 'set', tag: 'since', description: '1.31.0' }]);

// Remove the blocks that only say "deprecated".
manager.remove({ text: 'deprecated' });

// Insert a block above line 42 of a file.
manager.add({
  file: 'src/foo.mjs',
  line: 42,
  description: 'Does the thing.',
  tags: [{ tag: 'since', description: '1.31.0' }],
});

console.log(manager.changed()); // files that would change
await manager.save(); // write them
```

### Low level building blocks

Every helper is exported, so a consumer can use only the part it needs:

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

### Query object

The query object is the same one the CLI builds from the flags:

```js
manager.query({
  text: 'cache', // free text
  tag: ['param'], // every tag must be present
  anyTag: ['deprecated'], // at least one must be present
  missingTag: ['since'], // none may be present
  noTags: false, // block has no tags at all
  empty: false, // no description and no tags
  hasDescription: true, // has (or has no) description
  since: '>=1.20.0 <2.0.0', // version range for @since
  tagValue: ['param=name'], // tag contains the value
  regex: 'TODO|FIXME', // regular expression over the raw block
  file: 'libs/math', // path filter
  kind: ['function', 'class'], // declaration the block documents
});
```

## Architecture

The command is a thin dispatcher; each responsibility lives in its own file under
[`src/v1/bin/jsdoc/`](../../../src/v1/bin/jsdoc):

| File            | Responsibility                                       |
| :-------------- | :--------------------------------------------------- |
| `constants.mjs` | Tags, extensions and folders that are never scanned. |
| `parser.mjs`    | Turns a file into a list of JSDoc blocks.            |
| `files.mjs`     | Resolves the paths and walks the tree.               |
| `filter.mjs`    | The query engine used by every command.              |
| `writer.mjs`    | Safe rewriting of a block.                           |
| `coverage.mjs`  | Finds the declarations without a block.              |
| `report.mjs`    | Text, JSON and Markdown output.                      |
| `version.mjs`   | Semver parsing and the `--since` range matcher.      |
| `args.mjs`      | The dependency-free command line parser.             |
| `api.mjs`       | `JsdocManager`, `load()` and `parseSource()`.        |
| `index.mjs`     | Public entry point that re-exports the API.          |
| `cli.mjs`       | The commands themselves.                             |

Because the parser keeps the absolute offset of every block, a write is always a `slice` of the
original string: the code around the block is never re-printed, so formatting, comments and
line endings survive untouched.
