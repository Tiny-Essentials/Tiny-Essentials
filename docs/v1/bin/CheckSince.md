# Check Since (`tiny-check-since`)

`tiny-check-since` verifies that every public symbol carries a `@since` tag and, when asked,
writes the missing ones back using the git history.

The `@since` tag records the first release that shipped a symbol. It is the only way a consumer
can tell whether a helper exists in the version they have installed, so it is mandatory for every
exported class, function and constant.

```bash
npx tiny-check-since <dir>                 # report the symbols that are missing @since
npx tiny-check-since <dir> --json          # machine readable report
npx tiny-check-since <dir> --fix           # backfill the missing tags from git history
npx tiny-check-since <dir> --fix --dry-run # show what --fix would change
npx tiny-check-since <dir> --members       # also check class methods and accessors
```

In any project, the command defaults to the current working directory.

## How the version is resolved

The version of a symbol is the first release tag that contains the commit that introduced it.
This is the same rule described in
[`@since` (Release Provenance)](<../../../.agents/skills/jsdoc/@since%20(Release%20Provenance)/SKILL.md>).

Class members follow one extra rule: a member can never be older than the class that owns it.
When the member and the class were introduced by the same commit (or when the member is older
than the class, which happens after a rename) the class version wins. A member that does not
belong to any release yet receives the version being prepared, exactly like a top-level symbol.

## Options

| Option                                    | Description                                                                                                                                                |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--cwd <dir>`                             | Folder to scan. Default: the current working directory.                                                                                                    |
| `--src <dir>`                             | Only scan this sub folder of `--cwd`.                                                                                                                      |
| `--ext <list>`                            | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts`.                                                                                        |
| `--members`                               | Also check the functions declared inside every class: methods, static methods and get/set accessors, private (`#name`) included. Class fields are ignored. |
| `--kind <kind>`                           | Only symbols of this kind. Repeatable, comma separated, aliases accepted.                                                                                  |
| `--not-kind <k>`                          | Exclude this kind. Repeatable.                                                                                                                             |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                                                                                                    |
| `--in <name>`                             | Only symbols nested in this scope.                                                                                                                         |
| `--modifier <m>`                          | The symbol must carry this modifier (`export`, `async`, `static`, ...).                                                                                    |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                                                                                                           |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                                                                                                      |
| `--tag-has-description <tag>`             | The tag must exist and have a description. Repeatable.                                                                                                     |
| `--tag-no-description <tag>`              | The tag must exist and have no description. Repeatable.                                                                                                    |
| `--description-length <range>`            | Range over the description length (`10`, `10..20`, `>=10`).                                                                                                |
| `--tag-description-length <tag=range>`    | Range over a tag description length. Repeatable.                                                                                                           |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                                                                                                                |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag. Repeatable.                                                                                               |
| `--fix`                                   | Insert the missing tags using the git history.                                                                                                             |
| `--dry-run`                               | With `--fix`, report without writing anything.                                                                                                             |
| `--json`                                  | Print the report as JSON.                                                                                                                                  |
| `--quiet`                                 | Only print errors.                                                                                                                                         |
| `--no-color`                              | Disable ANSI colors.                                                                                                                                       |
| `--help`, `-h`                            | Show the help message.                                                                                                                                     |
| `--version`, `-v`                         | Show the version of the command.                                                                                                                           |

## JSON reports

Report mode returns `ok` and `missing`. With `--fix --json`, the result contains `ok`, `dryRun`,
`changes`, `skipped` (a count) and `unresolved`. Each change includes the relative file path,
original line number, symbol, parent and version. Add `--dry-run` to preview the same changes
without writing files.

## Filtering the symbols

`--kind`, `--not-kind`, `--name`, `--in` and `--modifier` accept the same query language as
[`tiny-jsdoc`](./JsDoc-Manager.md) — the full reference is
[**The filter language**](./Filters.md) — so a run can be scoped to one kind of symbol, one class
or one name:

```bash
npx tiny-check-since src --kind class       # only classes
npx tiny-check-since src --in TinyRouter    # only the members of a class
npx tiny-check-since src --name '/^_/'      # only the private helpers
npx tiny-check-since src --not-kind const   # everything but constants
```

`--kind` accepts the aliases `fn`, `func`, `ctor`, `getter`, `setter`, `property`, `constant`
and `type`, and is case insensitive. The filters apply to **both** the report and `--fix`, so
`--kind class --fix` only writes the tags of the classes.

### Methods are opt-in

Only **top-level** declarations are inspected by default. A method, getter or setter is invisible
until `--members` is passed, so `--kind method` on its own matches nothing:

```bash
npx tiny-check-since src --kind method            # nothing: members are not walked
npx tiny-check-since src --kind method --members  # the methods are reported
```

The same is true for `get`, `set` and `field`. See
[`--members`](./Filters.md#members-seeing-inside-a-class) for the exact rules.

## Opting a symbol in or out

A declaration is only checked when it is part of the public API. When a symbol is not exported
but still needs a `@since`, mark it with `@force-tiny-check-since` on the line above the
declaration to force the check.

## Exit codes

| Code | Meaning                                                                     |
| :--: | :-------------------------------------------------------------------------- |
| `0`  | Every public symbol has a `@since` tag (or `--fix` wrote the missing ones). |
| `1`  | At least one symbol is missing `@since` (report mode only).                 |
| `2`  | The command could not run (not a git checkout, unreadable file, ...).       |

## Inside the Tiny Essentials repository

```bash
npm run check-since       # node src/v1/bin/checkSince.mjs src --members
npm run check-since:fix   # backfill the missing tags from git history
```

`check-since` is part of `npm test`, and `npm run prettier` runs `check-since:fix` so a new
symbol never reaches a commit without its provenance.
