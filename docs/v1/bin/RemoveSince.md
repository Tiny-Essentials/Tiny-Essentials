# Remove Since (`tiny-remove-since`)

`tiny-remove-since` removes every `@since` tag from a source tree. It is the inverse of
[`tiny-check-since --fix`](./CheckSince.md) and exists so the `@since` pipeline can be tested
from scratch: wipe every tag, run the checker again and compare the result with what was there
before.

The tag is removed from the JSDoc block, never the block itself. When the block is left with no
content at all it is dropped, so the file goes back to what it looked like before `--fix` ran.

```bash
npx tiny-remove-since <dir>            # remove every @since under <dir>
npx tiny-remove-since <dir> --dry-run  # show what would change
npx tiny-remove-since <dir> --quiet    # only print errors
```

The folder defaults to the current working directory.

## Options

| Option                                    | Description                                                               |
| :---------------------------------------- | :------------------------------------------------------------------------ |
| `--cwd <dir>`                             | Folder to scan. Default: the current working directory.                   |
| `--src <dir>`                             | Only scan this sub folder of `--cwd`.                                     |
| `--ext <list>`                            | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts`.       |
| `--kind <kind>`                           | Only symbols of this kind. Repeatable, comma separated, aliases accepted. |
| `--not-kind <k>`                          | Exclude this kind. Repeatable.                                            |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                   |
| `--in <name>`                             | Only symbols nested in this scope.                                        |
| `--modifier <m>`                          | The symbol must carry this modifier.                                      |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                          |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                     |
| `--tag-has-description <tag>`             | The tag must exist and have a description. Repeatable.                    |
| `--tag-no-description <tag>`              | The tag must exist and have no description. Repeatable.                   |
| `--description-length <range>`            | Range over the description length (`10`, `10..20`, `>=10`).               |
| `--tag-description-length <tag=range>`    | Range over a tag description length. Repeatable.                          |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                               |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag. Repeatable.              |
| `--dry-run`                               | Report without writing anything.                                          |
| `--quiet`                                 | Only print errors.                                                        |
| `--help`, `-h`                            | Show the help message.                                                    |
| `--version`, `-v`                         | Show the version of the command.                                          |

## Filtering the tags

The same query language as [`tiny-jsdoc`](./JsDoc-Manager.md) selects which tags are removed — the
full reference is [**The filter language**](./Filters.md) — so a round trip can be scoped to one
kind of symbol:

```bash
npx tiny-remove-since src --kind method   # wipe the methods only
npx tiny-remove-since src --in Widget     # only the members of a class
```

Only the `@since` tags of the selected symbols are removed; everything else is left untouched, so a
scoped round trip is safe:

```bash
npx tiny-remove-since src --in Widget   # wipe the tags of one class
npx tiny-check-since src --members --in Widget --fix  # rebuild them from git
```

> **`tiny-remove-since` always looks inside classes.** Unlike
> [`tiny-check-since`](./CheckSince.md), it has no `--members` flag: methods, accessors and
> fields are always part of the selection, so `--kind method` works out of the box.

## Exit codes

| Code | Meaning                                                 |
| :--: | :------------------------------------------------------ |
| `0`  | Every tag was removed (or there was nothing to remove). |
| `2`  | The command could not run (unreadable file, ...).       |

## Inside the Tiny Essentials repository

```bash
npm run remove-since   # node src/v1/bin/removeSince.mjs src
```

A full round trip looks like this:

```bash
npm run remove-since      # wipe every @since
npm run check-since:fix   # rebuild them from the git history
npm test                  # check-since must be green again
```
