# The filter language (`--kind`, `--name`, `--in`, ...)

Every binary that walks a source tree — [`tiny-jsdoc`](./JsDoc-Manager.md),
[`tiny-check-since`](./CheckSince.md), [`tiny-remove-since`](./RemoveSince.md) and
[`tiny-trace-usage`](./TraceUsage.md) — accepts the **same** selection flags. This page is the
single reference for them; the page of each command only documents the flags that are specific to
it, and the [table below](#which-commands-honour-which-flag) records the few places where the
behaviour differs.

```bash
# The same query, three commands
npx tiny-jsdoc       src list     --kind method --in TinyRouter
npx tiny-check-since src          --kind method --in TinyRouter
npx tiny-remove-since src         --kind method --in TinyRouter
```

## The mental model

A filter describes **one declaration**: a name, a kind, where it lives and which modifiers it
carries. The command walks the tree, builds one subject per declaration (or per JSDoc block) and
keeps the ones that match.

Two rules explain almost everything:

1. **Different flags are combined with `AND`.** `--kind function --name parse` means _a function
   **and** whose name contains `parse`_.
2. **Repeating a flag is `OR`, unless the flag says otherwise.** `--kind class --kind typedef`
   keeps the classes **or** the typedefs, but `--modifier async --modifier export` requires the
   declaration to be **both** `async` **and** `export` (see [modifiers](#modifiers)).

| Flag                 | Matches when…                                                   | Repeatable |
| :------------------- | :-------------------------------------------------------------- | :--------: |
| `--kind <kind>`      | the declaration has **at least one** of the kinds (OR).         |     ✅     |
| `--all-kinds <k>`    | the declaration has **every** one of the kinds (AND).           |     ✅     |
| `--not-kind <kind>`  | the declaration has **none** of the kinds.                      |     ✅     |
| `--name <pattern>`   | the declared name matches a substring or a `/regex/`.           |     ❌     |
| `--in <name>`        | one of the enclosing declarations matches the name.             |     ✅     |
| `--modifier <name>`  | the declaration carries **every** one of the modifiers (AND).   |     ✅     |
| `--depth <n>`        | the declaration is nested exactly `n` levels deep.              |     ❌     |
| `--min-depth <n>`    | the declaration is nested at least `n` levels deep.             |     ❌     |
| `--max-depth <n>`    | the declaration is nested at most `n` levels deep.              |     ❌     |
| `--top-level`        | the declaration is not nested in anything (`--depth 0`).        |     ❌     |
| `--nested`           | the declaration is nested at least one level (`--min-depth 1`). |     ❌     |
| `--file <substring>` | the file path contains the substring.                           |     ❌     |
| `--line <n>`         | the declaration starts on line `n` (or the block contains it).  |     ❌     |

Every value is **case insensitive** and every list flag accepts `--kind a,b` and
`--kind a --kind b` interchangeably.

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
npx tiny-jsdoc src list --kind function --not-kind const  # named functions only
npx tiny-jsdoc src list --all-kinds function,const        # arrow functions only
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
**fields** are ignored (a property is not callable) and so is the `constructor`.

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

## Which commands honour which flag

| Command             | Honours the query | `--members` | Notes                                               |
| :------------------ | :---------------- | :---------: | :-------------------------------------------------- |
| `tiny-jsdoc`        | ✅                |     n/a     | The reference implementation.                       |
| `tiny-check-since`  | ✅                |   opt-in    | The filters apply to the report **and** to `--fix`. |
| `tiny-remove-since` | ✅                |  always on  | Only the selected `@since` tags are removed.        |
| `tiny-trace-usage`  | ✅                |     n/a     | Filters the declarations the trace reached.         |

`tiny-jsdoc` additionally understands the flags that only make sense for a JSDoc block
(`--tag`, `--any-tag`, `--missing-tag`, `--no-tags`, `--empty`, `--since`, `--tag-value`,
`--text`, `--regex`). The other commands ignore them instead of failing, so the same command line
can be reused.

## Exit codes

A filter that matches nothing is **not** an error: the command prints `OK: every public symbol …`
and exits with `0`. Only a real failure (unreadable file, not a git checkout, …) changes the exit
code — see the page of each command.

## Recipes

```bash
# Every exported async function that is not a constant
npx tiny-jsdoc src list --kind function --modifier export --modifier async --not-kind const

# Every method of one class, without the getters
npx tiny-jsdoc src list --in TinyRouter --kind method --not-kind get

# The @since of the methods that are still missing it
npx tiny-check-since src --members --kind method

# Wipe the @since of a single class before replaying the pipeline
npx tiny-remove-since src --in TinyRouter --members

# Which functions of the entry point pull in the router?
npx tiny-trace-usage src/index.mjs --kind function --name router
```
