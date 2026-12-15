---
name: '@since (Release Provenance)'
description: Mandatory rule for the `@since` JSDoc tag. The tag is NEVER written by hand - it is applied only by `npm run check-since:fix` and verified by `npm run check-since`. Use for source symbols and Markdown release lines under docs/.
---

# Skill: `@since` — Release Provenance

## 1. The rule

> **Every public symbol in `src/` declares the release that introduced it, using
> `@since — vX.Y.Z` inside its own JSDoc block — and that tag is written only by
> `npm run check-since:fix`, never by hand.**

This is not optional and it is not a file header. It is a per-symbol contract:

- One `@since` per `class`, `function`, `const`, `let` or `var` that is exported (directly or
  through a barrel).
- It goes **inside** the JSDoc block that documents the symbol, as the last tag.
- It is **never** added to a file-level `@fileoverview` / `@module` block, and never to a
  `@typedef`-only block.
- It is **never** added, edited or removed manually. See section 2.

```javascript
/**
 * A class that performs deep cloning using a plugin-based architecture.
 *
 * @since — v1.29.0
 */
class TinyCloner {}
```

```javascript
/**
 * Counts the number of elements in an array or the number of properties in an object.
 *
 * @param {Array<*>|Record<string | number | symbol, any>} obj - The array or object to count.
 * @returns {number} The count of items.
 * @since — v1.18.1
 */
export function countObj(obj) {}
```

### Format

| Part    | Value                                                       |
| :------ | :---------------------------------------------------------- |
| Tag     | `@since`                                                    |
| Spacing | exactly one space, an em dash, one space: `@since — v1.2.3` |
| Prefix  | `v` before the semver, no `^`/`~`                           |
| Version | the **first released version** that contained the symbol    |

If the JSDoc block is a single line, expand it so the tag is a real tag:

```javascript
// before
/** @type {number} */
export const DEFAULT_FILE_MODE = 0o666;

// after
/**
 * @type {number}
 * @since — v1.29.0
 */
export const DEFAULT_FILE_MODE = 0o666;
```

---

## 2. Never write the tag by hand

> **Forbidden.** While generating a response you must **not** add, edit or remove a `@since`
> tag — not in a new file, not in an existing one, not as a "while I am here" cleanup. The
> tag is owned exclusively by the two commands below.

| Task                                        | Command                   |
| :------------------------------------------ | :------------------------ |
| Check whether any `@since` is missing       | `npm run check-since`     |
| Write the missing `@since` from git history | `npm run check-since:fix` |

```bash
npm run check-since       # report only, never writes
npm run check-since:fix   # applies the tags resolved from the git history
```

`check-since:fix` resolves the version of every symbol from the git history (section 3) and is
idempotent, so a hand-written tag only creates a diff the next run has to undo. When you add a
symbol, stop after the code and the JSDoc description: run `npm run check-since` to confirm
nothing is missing and let `npm run check-since:fix` write the tag.

---

## 3. Existing symbol without `@since`? Find the release that introduced it

Never guess and never use the current version for old code. Recover the real origin from git:

### 3.1. Find the commit that introduced the declaration

```bash
# `-S` looks for the string that declares the symbol, `--reverse` puts the
# oldest commit first, so the first line is the one that created it.
git log --follow --reverse --format='%H %ad %s' --date=short \
  -S'class TinyRateLimiter' -- src/v1/libs/math/TinyRateLimiter.mjs | head -1
```

Use the exact declaration text (`class X`, `function x`, `const x`). If the symbol was renamed,
add `--follow` and search for the old name too.

### 3.2. Map that commit to the first release tag that contains it

```bash
git tag --contains <commit> | sort -V | head -1
```

`sort -V` is required: plain `sort` puts `1.29.10` before `1.29.2`.

### 3.3. Cross-check with the changelog

The tag must have a matching `changelog/<major>/<minor>/<patch>.md`, and that file should
mention the symbol. If it does not, the changelog is incomplete — mention the symbol there as
part of the same change.

### 3.4. The `tiny-check-since` command

This repository ships the whole procedure as a `bin`, so you never have to run the
commands by hand. It works in **any** git repository, not only here:

```bash
npx tiny-check-since src --members --json
npx tiny-check-since src --members --fix --dry-run --json
```

Omitting the directory scans the working directory, including Markdown.
For a report, parse JSON on exit 0 or 1. On exit 2, inspect stderr.
Check paths and versions before applying a requested fix without `--dry-run`.

| Option                                    | Meaning                                                                   |
| :---------------------------------------- | :------------------------------------------------------------------------ |
| `--cwd <dir>`                             | Folder to scan. Default: `process.cwd()`.                                 |
| `--src <dir>`                             | Source folder inside `--cwd`. Default: the whole `--cwd` folder.          |
| `--ext <list>`                            | Extensions to scan. Default: `.mjs,.js,.cjs,.mts,.ts,.cts,.md,.markdown`. |
| `--markdown-format <text>`                | One line containing exactly one `{version}`. Defaults to an HTML comment. |
| `--members`                               | Also check the functions declared inside classes.                         |
| `--kind <k>`                              | Only symbols of this kind. Use a comma-separated list.                    |
| `--not-kind <k>`                          | Exclude a comma-separated list of kinds.                                  |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                   |
| `--in <name>`                             | Only symbols nested in this scope.                                        |
| `--modifier <m>`                          | The symbol must carry this modifier.                                      |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                          |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                     |
| `--tag-has-description <tag>`             | The tag must exist and have a description.                                |
| `--tag-no-description <tag>`              | The tag must exist and have no description.                               |
| `--description-length <r>`                | Range over the description length (`10`, `10..20`, `>=10`).               |
| `--tag-description-length <tag=range>`    | Range over a tag description length.                                      |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                               |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag.                          |
| `--fix`                                   | Insert the missing tags using the git history.                            |
| `--dry-run`                               | With `--fix`, report without writing.                                     |
| `--json`                                  | Print the report as JSON.                                                 |
| `--quiet`                                 | Only print errors.                                                        |

#### Filtering the symbols

`--kind`, `--not-kind`, `--name`, `--in` and `--modifier` accept the same query
language as `tiny-jsdoc`, so a run can be scoped to one kind of symbol, one class
or one name:

```bash
npx tiny-check-since src --kind class       # only classes
npx tiny-check-since src --members --in TinyRouter    # only the members of a class
npx tiny-check-since src --name '/^_/'      # only the private helpers
npx tiny-check-since src --not-kind const   # everything but constants
```

`--kind` accepts the aliases `fn`, `func`, `ctor`, `getter`, `setter`, `property`,
`constant` and `type`, and is case insensitive. The filters apply to both the report
and `--fix`, so `--kind class --fix` only writes the tags of the classes.

The complete reference for these flags (every kind, every alias, the `AND`/`OR` rules and
the depth family) lives in [`docs/v1/bin/Filters.md`](../../../../docs/v1/bin/Filters.md).
Read it before writing a query: the two mistakes below are silent and cost a lot of time.

- **`--kind method` needs `--members`.** Without it only top-level declarations are
  inspected, so a method filter matches nothing and the command happily reports
  `OK: every public symbol ... has a @since tag`.
- **`--in` is a substring match.** `--in Widget` also matches `WidgetFactory`.

### 3.4.1. Class members

`--members` extends the check to every **function** declared inside a `class` body:
methods, `static` methods and `get`/`set` accessors. Private members (`#name`) are
included, because they are still functions with a body that can be documented.

Class **fields** are ignored, with or without `#`: a property is not callable and has
no behaviour of its own. The `constructor` is ignored as well.

#### What counts as public

A declaration only needs `@since` when it is reachable from an export:

| Situation                                        | Needs `@since`? |
| :----------------------------------------------- | :-------------- |
| `export class A {}`                              | ✅ yes          |
| `class A {}` + `export { A }`                    | ✅ yes          |
| `class A {}` that is never exported              | ❌ no           |
| `class A extends B {}` where `B` is public       | ✅ yes          |
| `class A extends B {}` where neither is exported | ❌ no           |

The `extends` chain is followed in both directions, so a long hierarchy is covered:

```js
class Base {} // public: GrandChild is exported
class Middle extends Base {} // public: same chain
class GrandChild extends Middle {} // public: exported below

class Orphan {} // private: nothing exports it
class OrphanChild extends Orphan {} // private: same

export { GrandChild };
```

A missing JSDoc block is **not** a reason to skip a symbol: if the symbol is public,
`--fix` writes a new block for it.

#### Forcing a tag with `@force-tiny-check-since`

Some symbols are not reachable from an export but still deserve a `@since`: a private
field that holds a migration, an internal constant that documents a protocol. Put
`@force-tiny-check-since` in the comment right above the declaration and the checker
stops ignoring it.

```js
// @force-tiny-check-since
const INTERNAL_PROTOCOL_VERSION = 3;

class Store {
  // @force-tiny-check-since
  #migration = 1;

  /**
   * @force-tiny-check-since
   */
  #upgrade() {}
}
```

The marker works in a `//` comment, in a `/* */` block and inside the JSDoc of the
declaration. It also promotes a class field (which is normally ignored) to a
documented member.

The marker may sit **above or below** the JSDoc block. Both of these document the
same declaration, and `--fix` always extends the existing block instead of creating a
second one:

```js
// @force-tiny-check-since
/** Documentation. */
const A = 1;

/** Documentation. */
// @force-tiny-check-since
const B = 2;
```

The version of a member follows two rules, in this order:

1. **The member is newer than the class** → the release that introduced the member is
   used, found with the same `git log -S` + `git tag --contains` dance.
2. **The member was born with the class** (same commit, or the history is not
   conclusive) → the class version is copied. A member can never be older than the
   class that owns it, so a member that resolves to an earlier tag also inherits the
   class version.

```bash
npx tiny-check-since src --members            # report
npx tiny-check-since src --members --fix --dry-run # preview
```

```javascript
/**
 * @since — v1.0.0
 */
class Thing {
  /**
   * Born with the class.
   *
   * @since — v1.0.0
   */
  bornWithClass() {}

  /**
   * Added in a later release.
   *
   * @since — v1.4.0
   */
  addedLater() {}
}
```

Inside this repository the same command is available as `npm run check-since` and
`npm run check-since:fix`, and it runs as part of `npm test`.

### 3.4.2. Removing release markers

`tiny-remove-since` writes by default. Only remove markers on explicit request.
Preview with the intended [filters](../../../../docs/v1/bin/Filters.md).
Methods are included automatically. The removal command has no JSON mode.

```bash
npm run --silent remove-since -- --kind method --in Widget --dry-run --no-color
```

Check paths and counts before dropping `--dry-run`. Inspect the diff and repeat
the preview. Removing the last tag can delete an empty JSDoc block. A later
fix may skip a declaration without a block.

### 3.4.3. Markdown guides

Use the separate documentation scripts for `.md` and `.markdown`. Never write
release lines by hand. Each guide has one line after its opening title or before
the body when untitled. Git history follows the file across renames. Its first
release can differ from the release of the documented symbol.

```bash
npm run --silent check-since:docs -- --json
npm run --silent check-since:fix:docs -- --dry-run --json
npm run --silent remove-since:docs -- --dry-run --no-color
```

These scripts supply `> 🏷️ **Since v{version}**`. The standalone CLI uses
HTML comments by default. Keep `--markdown-format` (`markdownFormat` in JavaScript)
consistent across checking, fixing and removal to avoid duplicate lines.
Use `--kind markdown` in mixed trees. Match titles or untitled file stems with
`--name`. Follow the [checker](../../../../docs/v1/bin/CheckSince.md#workflow-for-ai-agents)
and [removal](../../../../docs/v1/bin/RemoveSince.md#workflow-for-ai-agents) workflows.

### 3.5. One-shot helper

```bash
# usage: node -e "..." <file> <declaration>
node --input-type=module -e "
import { execSync as sh } from 'node:child_process';
const [file, decl] = process.argv.slice(1);
const commit = sh(\`git log --follow --reverse --format=%H -S'\${decl}' -- '\${file}'\`)
  .toString().trim().split('\n')[0];
const tag = sh(\`git tag --contains \${commit} | sort -V | head -1\`).toString().trim();
console.log(\`\${file}: \${decl} -> v\${tag}\`);
" src/v1/libs/math/TinyRateLimiter.mjs 'class TinyRateLimiter'
# src/v1/libs/math/TinyRateLimiter.mjs: class TinyRateLimiter -> v1.9.0
```

### 3.6. Known origins (sanity check)

| Symbol            | File                                   | `@since`  |
| :---------------- | :------------------------------------- | :-------- |
| `shuffleArray`    | `src/v1/basics/array.mjs`              | `v1.1.0`  |
| `TinyRateLimiter` | `src/v1/libs/math/TinyRateLimiter.mjs` | `v1.9.0`  |
| `countObj`        | `src/v1/basics/objChecker.mjs`         | `v1.18.1` |
| `TinyCloner`      | `src/v1/libs/utils/TinyCloner.mjs`     | `v1.29.0` |
| `TinyMapCache`    | `src/v1/libs/storage/TinyMapCache.mjs` | `v1.29.0` |

---

## 4. Where the tag does **not** belong

| Situation                                          | Why                                                            |
| :------------------------------------------------- | :------------------------------------------------------------- |
| `src/v1/build/*.mjs` re-export shims               | No declaration of their own.                                   |
| `src/v1/index.mjs` and other barrels (`index.mjs`) | Only `export { ... }`, the symbol is documented at the source. |
| `@typedef` / `@callback` blocks                    | Not runtime symbols.                                           |
| `export const sw = self;` style aliases            | Not part of the API surface.                                   |
| Documentation examples (`libs/tools/examples/**`)  | Not published.                                                 |

---

## 5. Checklist

- [ ] No `@since` was added, edited or removed by hand.
- [ ] `npm run check-since` is clean (it reports every symbol still missing the tag).
- [ ] `npm run check-since:fix` was the only thing that wrote the tags.
- [ ] `npx prettier --check 'src/**/*.mjs'` and `npx tsc -p tsconfig.json --noEmit` are clean.
