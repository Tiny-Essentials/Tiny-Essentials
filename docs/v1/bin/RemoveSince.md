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

| Option            | Description                                                               |
| :---------------- | :------------------------------------------------------------------------ |
| `--cwd <dir>`     | Folder to scan. Default: the current working directory.                   |
| `--src <dir>`     | Only scan this sub folder of `--cwd`.                                     |
| `--ext <list>`    | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts`.       |
| `--kind <kind>`   | Only symbols of this kind. Repeatable, comma separated, aliases accepted. |
| `--not-kind <k>`  | Exclude this kind. Repeatable.                                            |
| `--name <pat>`    | Substring or `/regex/` matched against the symbol name.                   |
| `--in <name>`     | Only symbols nested in this scope.                                        |
| `--modifier <m>`  | The symbol must carry this modifier.                                      |
| `--dry-run`       | Report without writing anything.                                          |
| `--quiet`         | Only print errors.                                                        |
| `--help`, `-h`    | Show the help message.                                                    |
| `--version`, `-v` | Show the version of the command.                                          |

## Filtering the tags

The same query language as [`tiny-jsdoc`](./JsDoc-Manager.md) selects which tags are removed, so a
round trip can be scoped to one kind of symbol:

```bash
npx tiny-remove-since src --kind method   # wipe the methods only
npx tiny-remove-since src --in Widget     # only the members of a class
```

## Exit codes

| Code | Meaning                                                 |
| :--: | :------------------------------------------------------ |
| `0`  | Every tag was removed (or there was nothing to remove). |
| `2`  | The command could not run (unreadable file, ...).       |

## In this repository

```bash
npm run remove-since   # node src/v1/bin/removeSince.mjs src
```

A full round trip looks like this:

```bash
npm run remove-since      # wipe every @since
npm run check-since:fix   # rebuild them from the git history
npm test                  # check-since must be green again
```
