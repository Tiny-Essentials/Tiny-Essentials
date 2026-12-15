# The filter language (`--kind`, `--name`, `--in`, ...)

> 🏷️ **Since v1.30.7**

Every binary that walks a source tree — [`tiny-jsdoc`](./JsDoc-Manager.md),
[`tiny-check-since`](./CheckSince.md), [`tiny-remove-since`](./RemoveSince.md) and
[`tiny-trace-usage`](./TraceUsage.md) — accepts the **same** core selection flags (`--kind`,
`--not-kind`, `--name`, `--in`, `--modifier`). This page is the single reference for them; the
page of each command only documents the flags that are specific to it, and the
[table below](#which-commands-honour-which-flag) records where the behaviour differs — most
importantly, `--all-kinds`, `--file`, `--line` and the depth family belong to `tiny-jsdoc`
alone and are silently ignored by the other three.

```bash
# The same query, three commands
npx tiny-jsdoc       src list     --kind method --in TinyRouter
npx tiny-check-since src --members --kind method --in TinyRouter
npx tiny-remove-since src --dry-run --kind method --in TinyRouter
```

## The mental model

A filter describes **one declaration**: a name, a kind, where it lives and which modifiers it
carries. The command walks the tree, builds one subject per declaration (or per JSDoc block) and
keeps the ones that match.

For `tiny-check-since` and `tiny-remove-since`, pass each value option once. Only the
last occurrence is retained. Use `--kind class,function` for either kind and
`--modifier async,export` for both modifiers. The repeatable column below describes
`tiny-jsdoc`.

1. **Different flags are combined with `AND`.** `--kind function --name parse` means _a function
   **and** whose name contains `parse`_.
2. **In `tiny-jsdoc`, repeating a flag is `OR`, unless the flag says otherwise.** `--kind class --kind typedef`
   keeps the classes **or** the typedefs, but `--modifier async --modifier export` requires the
   declaration to be **both** `async` **and** `export` (see [modifiers](#modifiers)).

| Flag                                   | Matches when…                                                   | Repeatable |
| :------------------------------------- | :-------------------------------------------------------------- | :--------: |
| `--kind <kind>`                        | the declaration has **at least one** of the kinds (OR).         |     ✅     |
| `--all-kinds <k>`                      | the declaration has **every** one of the kinds (AND).           |     ✅     |
| `--not-kind <kind>`                    | the declaration has **none** of the kinds.                      |     ✅     |
| `--name <pattern>`                     | the declared name matches a substring or a `/regex/`.           |     ❌     |
| `--in <name>`                          | one of the enclosing declarations matches the name.             |     ✅     |
| `--modifier <name>`                    | the declaration carries **every** one of the modifiers (AND).   |     ✅     |
| `--depth <n>`                          | the declaration is nested exactly `n` levels deep.              |     ❌     |
| `--min-depth <n>`                      | the declaration is nested at least `n` levels deep.             |     ❌     |
| `--max-depth <n>`                      | the declaration is nested at most `n` levels deep.              |     ❌     |
| `--top-level`                          | the declaration is not nested in anything (`--depth 0`).        |     ❌     |
| `--nested`                             | the declaration is nested at least one level (`--min-depth 1`). |     ❌     |
| `--file <substring>`                   | the file path contains the substring.                           |     ❌     |
| `--line <n>`                           | the declaration starts on line `n` (or the block contains it).  |     ❌     |
| `--has-jsdoc`                          | the declaration has a JSDoc block.                              |     ❌     |
| `--no-jsdoc`                           | the declaration has no JSDoc block.                             |     ❌     |
| `--has-description`                    | the JSDoc block has a description.                              |     ❌     |
| `--no-description`                     | the JSDoc block has no description.                             |     ❌     |
| `--tag-has-description <tag>`          | the tag exists and has a description.                           |     ✅     |
| `--tag-no-description <tag>`           | the tag exists and has no description.                          |     ✅     |
| `--description-length <range>`         | range over the description length.                              |     ❌     |
| `--tag-description-length <tag=range>` | range over a tag description length.                            |     ✅     |
| `--min-tags <n>`                       | the block has at least `n` tags.                                |     ❌     |
| `--max-tags <n>`                       | the block has at most `n` tags.                                 |     ❌     |
| `--has-tag <name>`                     | the block has this tag.                                         |     ✅     |
| `--lacks-tag <name>`                   | the block does not have this tag.                               |     ✅     |

For `tiny-jsdoc`, use `--kind a,b` or repeat `--kind`. Repeat `--tag`, `--any-tag`,
`--missing-tag` and `--tag-value` separately for each value. A comma in those
values is literal. See [command-specific selection](./JsDoc-Manager.md#which-selection-applies).

> **Not every command understands every flag.** Only `--kind`, `--not-kind`, `--name`, `--in`
> and `--modifier` are shared by the four commands. `--all-kinds`, `--file`, `--line` and the
> depth family are `tiny-jsdoc`-only, and `tiny-trace-usage` also accepts just the five shared
> ones. See [which commands honour which flag](#which-commands-honour-which-flag).

## Kinds

`--kind` answers _what kind of thing is this?_. A declaration can have **more than one kind** and
`--kind` matches any of them, which is what makes `--kind function` find the arrow functions and
`--kind const` find every constant, including the ones that hold a function:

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

### Aliases

Every kind accepts the aliases below, so a query can use the name it thinks in. Aliases are case
insensitive and are resolved **before** the comparison.

| Alias                                      | Kind          |
| :----------------------------------------- | :------------ |
| `fn`, `func`, `funcs`, `functions`         | `function`    |
| `methods`                                  | `method`      |
| `ctor`                                     | `constructor` |
| `getter`                                   | `get`         |
| `setter`                                   | `set`         |
| `prop`, `property`, `properties`, `fields` | `field`       |
| `staticblock`, `static-block`              | `static`      |
| `constant`, `constants`                    | `const`       |
| `type`, `types`                            | `typedef`     |
| `classes`                                  | `class`       |
| `anys`                                     | `unknown`     |

`npx tiny-jsdoc --list-kinds` prints the canonical list.

### `--kind` vs `--all-kinds` vs `--not-kind`

| Flag                | Meaning                                                   |
| :------------------ | :-------------------------------------------------------- |
| `--kind <kind>`     | The declaration has **at least one** of these kinds (OR). |
| `--all-kinds <k>`   | The declaration has **every** one of these kinds (AND).   |
| `--not-kind <kind>` | The declaration has **none** of these kinds.              |

```bash
npx tiny-jsdoc src list --kind function --not-kind const  # exclude const bindings
npx tiny-jsdoc src list --all-kinds function,const        # function-valued constants
```

## Names

`--name` is a **case insensitive substring** by default. Wrap the value in slashes to use a
regular expression instead:

```bash
npx tiny-jsdoc src list --name render     # contains "render"
npx tiny-jsdoc src list --name '/^_/'     # starts with an underscore
npx tiny-jsdoc src list --name '/^on[A-Z]/'  # onSomething
```

The regular expression is created with the `i` flag unless the pattern carries its own flags
(`/^_/g`). An invalid pattern simply matches nothing instead of throwing.

## Scope: `--in` and the depth family

`--in` answers _where does the declaration live?_. It is matched against the name of every
enclosing class, function or object literal, so it is how you look inside a single class:

```bash
npx tiny-jsdoc src list --in TinyRouter        # any block nested in TinyRouter
npx tiny-jsdoc src list --in TinyRouter --kind method
```

The depth flags are a shortcut for the same idea when you do not care about the name:

```bash
npx tiny-jsdoc src list --top-level     # not nested in anything (depth 0)
npx tiny-jsdoc src list --nested        # nested at least one level
npx tiny-jsdoc src list --depth 1       # exactly one level deep
npx tiny-jsdoc src list --min-depth 2   # two levels or more
npx tiny-jsdoc src list --max-depth 1   # at most one level
```

> **`--in` is a substring match.** `--in Widget` also matches a class called `WidgetFactory`.
> Use the most specific name you have.

## Modifiers

`--modifier` requires the declaration to carry **every** modifier you list. The known modifiers are
`export`, `default`, `async`, `static`, `get`, `set`, `generator`, `private`, `readonly`,
`abstract` and `override`.

```bash
npx tiny-jsdoc src list --modifier async                 # async declarations
npx tiny-jsdoc src list --modifier export --kind class    # exported classes
```

## `--members`: seeing inside a class

`tiny-check-since` only looks at **top-level** declarations by default, so a method is invisible
until you ask for it. `--members` extends the walk to every function declared inside a `class`
body: methods, `static` methods and `get`/`set` accessors, private (`#name`) included. Class
**fields** and the `constructor` are skipped unless explicitly forced.

```bash
# Nothing to report: the method is not a top-level declaration
npx tiny-check-since src --kind method

# The method is reported
npx tiny-check-since src --kind method --members
```

> **`--kind method` without `--members` never matches anything in `tiny-check-since`.** The same
> is true for `get`, `set` and `field`. If a filter returns nothing, check whether you forgot
> `--members`.

`tiny-remove-since` is the exception: it has **no** `--members` flag because it always walks the
class body, so `--kind method` works there without any extra flag.

## Filtering by JSDoc presence and description

These filters answer questions about the **documentation itself**, which is what makes it
possible to find the symbols that are documented badly instead of the ones that are not
documented at all.

```bash
# Declarations that have (or have no) JSDoc block at all
npx tiny-check-since src --no-jsdoc
npx tiny-check-since src --has-jsdoc

# The block exists but says nothing
npx tiny-jsdoc src list --no-description
npx tiny-jsdoc src list --has-description

# The tag exists but carries no text
npx tiny-jsdoc src list --tag-no-description since
npx tiny-jsdoc src list --tag-has-description deprecated
```

`--has-jsdoc` / `--no-jsdoc` and `--has-description` / `--no-description` are pairs: the
last one on the command line wins, so a shell alias can be overridden without editing it.
A declaration **without** a block counts as having no description, which is what makes
`--no-description` the right tool to find both cases at once.

### Length of a description

`--description-length` and `--tag-description-length` accept a range instead of a value.
The syntax is the one you already type in a search box:

| Range    | Matches                                 |
| :------- | :-------------------------------------- |
| `10`     | exactly 10 characters                   |
| `10..20` | between 10 and 20 characters, inclusive |
| `>=10`   | 10 characters or more                   |
| `>10`    | more than 10 characters                 |
| `<=20`   | 20 characters or less                   |
| `<20`    | fewer than 20 characters                |
| `10..`   | 10 characters or more                   |
| `..20`   | 20 characters or less                   |

The length is measured on the **trimmed** description, so a block that only has
whitespace counts as empty.

```bash
# Descriptions that are too short to be useful
npx tiny-jsdoc src list --description-length '<10'

# A @param without any text is almost always a leftover
npx tiny-jsdoc src list --tag-description-length 'param=0'

# The @since of the symbols whose description is a single word
npx tiny-check-since src --description-length '..15'
```

### Narrowing by tag count and tag presence

`--min-tags`, `--max-tags`, `--has-tag` and `--lacks-tag` exist to cut the noise
before the description filters run. `--no-description` on its own matches every
`/** @type {string} */` in the tree; combining the two keeps only the blocks that
are worth reading.

```bash
# A block with no description and no tags at all
npx tiny-jsdoc src list --no-description --max-tags 0

# A documented function (not a field) that still has no description
npx tiny-jsdoc src list --no-description --kind function --min-tags 1

# Every block that documents a parameter but never mentions @returns
npx tiny-jsdoc src list --has-tag param --lacks-tag returns

# The same, ignoring the blocks that only carry @since
npx tiny-jsdoc src list --has-tag param --lacks-tag since
```

`--has-tag` and `--lacks-tag` are repeatable and combine with `AND`: every name
passed to `--has-tag` must be present and every name passed to `--lacks-tag` must
be absent.

## Case study: triaging an inflated count

This section is the worked example behind `--min-tags` / `--max-tags` / `--has-tag` /
`--lacks-tag`. It is written down because the raw number is misleading and the next
person (or agent) will hit the same wall.

### The symptom

Asking how many blocks have no description returns a number big enough to close the
editor and go for a walk:

```bash
$ npx tiny-jsdoc src list --no-description --json | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).length'
2631
```

2.631 blocks. It looks like the documentation is in ruins. It is not — the filter is
correct and the number is real, but it answers a question nobody asked. A getter like
this one is **not** under-documented:

```js
/**
 * @returns {string} Absolute path of the opened file.
 * @since — v1.29.0
 */
get path() {}
```

The `@returns` already says everything. Adding a description above it would only repeat
the tag in worse words.

### Step 1 — break the number down by kind

Never triage a total. Split it first:

```bash
$ for k in class function method constructor get set; do
    printf '%-12s ' "$k"
    npx tiny-jsdoc src list --no-description --kind "$k" --json | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).length'
  done

class        0
function     117
method       74
constructor  38
get          512
set          354
```

Now there is a shape. `class` is already at zero, and 866 of the 1.095 remaining
blocks are accessors — the category where a description is most likely redundant.

### Step 2 — separate "empty" from "has tags but no prose"

`--no-description` matches both a truly empty block and a block full of tags. The tag
count tells them apart:

```bash
# Truly empty: no description and no tags at all
$ npx tiny-jsdoc src list --no-description --max-tags 0 --no-color
No JSDoc block matched.

# Has tags, just no prose above them
$ npx tiny-jsdoc src list --no-description --min-tags 1 --json | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).length'
2631
```

Zero empty blocks. Every single one of the 2.631 already carries tags, which means the
work is _rewriting_, not _writing from scratch_ — a completely different task.

### Step 3 — ask the question that actually matters

`--has-tag` and `--lacks-tag` express the real quality question. A function that
documents its parameters but never its return value is a genuine gap; a getter that
only has `@returns` is not:

```bash
# Documents a parameter but never a return value
$ npx tiny-jsdoc src list --has-tag param --lacks-tag returns --json | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).length'
1117

# A getter whose only tag is @returns — almost always fine as is
$ npx tiny-jsdoc src list --no-description --kind get --has-tag returns --json | node -p 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).length'
512
```

### Step 4 — fix what is left, one file at a time

What remains after the filters is small enough to read. Group by file so the fix is a
single pass per file:

```bash
npx tiny-jsdoc src list --no-description --kind class --no-color
```

```text
src/v1/libs/storage/TinyMapCache.mjs:82-86 — (no description)
  /**
   * @template {any} T
   * In-memory cache manager to prevent duplicate requests.
   * @since — v1.29.0
   */
```

This one is the interesting failure: the description **exists**, but it sits _after_
`@template`, so the parser folds it into that tag and the block reads as undocumented.
The fix is to move it above the tags — not to write a new sentence:

```js
/**
 * In-memory cache manager to prevent duplicate requests.
 *
 * @template {any} T
 * @since — v1.29.0
 */
```

> **Rule of thumb.** A description goes **above** the first tag. Anything after a tag
> belongs to that tag, so a sentence placed there silently disappears from the summary.

### Step 5 — keep it from coming back

```bash
# Fail the build when a new block has no description and no tags to hide behind
npx tiny-jsdoc src coverage --check

# Review only what the current branch touched
npx tiny-jsdoc src list --no-description --kind function --name '/^_/'
```

### What the numbers meant

| Query                                 | Blocks | What it actually is                               |
| :------------------------------------ | -----: | :------------------------------------------------ |
| `--no-description`                    |  2.631 | Everything, including the accessors that are fine |
| `--no-description --max-tags 0`       |      0 | Genuinely empty blocks                            |
| `--no-description --kind get`         |    512 | Getters whose `@returns` is the description       |
| `--has-tag param --lacks-tag returns` |  1.117 | Documents the input, forgets the output           |
| `--no-description --kind class`       |      0 | ✅ done                                           |

Start from the narrowest row, not from the total.

## Which commands honour which flag

| Command             | Honours the query | `--members` | Notes                                               |
| :------------------ | :---------------- | :---------: | :-------------------------------------------------- |
| `tiny-jsdoc`        | ✅                |     n/a     | The reference implementation.                       |
| `tiny-check-since`  | ✅                |   opt-in    | The filters apply to the report **and** to `--fix`. |
| `tiny-remove-since` | ✅                |  always on  | Only the selected `@since` tags are removed.        |
| `tiny-trace-usage`  | ✅                |     n/a     | Filters the declarations the trace reached.         |

For both since commands, `--kind markdown` selects one entry per document.
`--name` matches the opening title or the filename without its extension when
untitled. The title supplies the description. Documents have no parent, modifiers
or JSDoc. A recognized release line supplies the `since` tag for removal filters.
Use the same [Markdown template](./CheckSince.md#custom-release-lines) for both commands.

All four commands share `--kind`, `--not-kind`, `--name`, `--in` and `--modifier`.
The two release commands also support description and tag filters such as
`--has-description` and `--has-tag`. The following flags are specific to `tiny-jsdoc`.

- the kind intersection and location flags: `--all-kinds`, `--file`, `--line` and the depth
  family (`--depth`, `--min-depth`, `--max-depth`, `--top-level`, `--nested`);
- the block flags: `--tag`, `--any-tag`, `--missing-tag`, `--no-tags`, `--empty`, `--since`,
  `--tag-value`, `--text`, `--regex`.

The other commands ignore them instead of failing, so the same command line can be reused.

## Exit codes

For `tiny-jsdoc`, an empty `list --json` returns `[]` with exit code 0. Check the
number of results before editing. `add` returns 1 when there are no eligible targets.
See [the exit codes for each operation](./JsDoc-Manager.md#exit-codes).

## Recipes

```bash
# Every exported async function that is not a constant
npx tiny-jsdoc src list --kind function --modifier export --modifier async --not-kind const

# Every method of one class, without the getters
npx tiny-jsdoc src list --in TinyRouter --kind method --not-kind get

# The @since of the methods that are still missing it
npx tiny-check-since src --members --kind method

# Preview removal from the members of one class
npx tiny-remove-since src --in TinyRouter --dry-run

# Show reached functions whose names contain router
npx tiny-trace-usage src/index.mjs --kind function --name router

# Apply the same filters to project files and installed dependencies
npx tiny-trace-usage src/index.mjs --follow-external --kind function --name router
```

For `tiny-trace-usage`, [`--follow-external`](./TraceUsage.md#following-external-packages)
extends traversal to installed packages before declaration filters run. It works in every
output format. In a JSON tree, filtering out a parent also removes its descendants.
