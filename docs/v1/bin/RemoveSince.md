# Remove Since (`tiny-remove-since`)

**This command writes by default.** It removes standalone `@since` lines inside JSDoc
blocks. Use `--dry-run` to preview. For missing tags, use
[`tiny-check-since`](./CheckSince.md#workflow-for-ai-agents) directly.

## JavaScript API

```js
import { removeSince } from 'tiny-essentials/bin/removeSince';

const preview = removeSince({ cwd: '.', src: 'src', query: { name: '/^read$/' } });
console.log(preview.total, preview.touched, preview.changes);
```

The API previews by default, even though the CLI writes by default. Pass `write: true`
to remove the selected tags. Set `extensions` to an array of extensions to restrict files.
`stripSince(source, shouldRemove?)` returns `{ source, removed }` in memory. The optional
predicate receives the one-based tag line.

## Workflow for AI agents

1. Confirm the requested scope and inspect existing edits. Use an explicit directory.
   Without one, the command scans the current directory. `--cwd` overrides a positional
   directory. Git is optional, so preserve a copy if there is no recoverable baseline.
2. Preview with the intended filters. This example targets methods inside `Widget`.

   ```bash
   npx tiny-remove-since src --in Widget --kind method --dry-run --no-color
   ```

   Read stdout as text. Check the relative paths, per-file counts and total against
   the source. The preview does not list individual symbols. Exit 0 also covers zero
   matches. On exit 2, inspect stderr. For a review, stop here.

3. Only for a requested removal, verify the selected blocks and repeat the command
   once without `--dry-run`. Keep all other arguments unchanged.

   ```bash
   npx tiny-remove-since src --in Widget --kind method --no-color
   git diff -- src
   npx tiny-remove-since src --in Widget --kind method --dry-run --no-color
   ```

   Inspect untracked files separately. Confirm the diff contains only intended edits
   and the second preview finds no remaining matches. After an error, check for
   partial edits before retrying.

**Option safety.** There is no JSON mode or `--fix` switch. Unknown flags can be
ignored, so `--json`, `--file` and `--line` cannot prevent writes or reliably limit
their scope. `--quiet` hides the preview. Supply every option value explicitly so
a missing value cannot consume `--dry-run`.

## Options

| Option                                    | Description                                                                      |
| :---------------------------------------- | :------------------------------------------------------------------------------- |
| `--cwd <dir>`                             | Folder to scan. Default: the current working directory.                          |
| `--src <dir>`                             | Only scan this sub folder of `--cwd`.                                            |
| `--ext <list>`                            | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts`.              |
| `--kind <kind>`                           | Only symbols of this kind. Use a comma-separated list.                           |
| `--not-kind <k>`                          | Exclude this kind. Accepts a comma-separated list.                               |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                          |
| `--in <name>`                             | Only symbols nested in this scope.                                               |
| `--modifier <m>`                          | The symbol must carry this modifier.                                             |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                                 |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                            |
| `--tag-has-description <tag>`             | The tag must exist and have a description. Accepts a comma-separated list.       |
| `--tag-no-description <tag>`              | The tag must exist and have no description. Accepts a comma-separated list.      |
| `--description-length <range>`            | Range over the description length (`10`, `10..20`, `>=10`).                      |
| `--tag-description-length <tag=range>`    | Range over a tag description length. Accepts a comma-separated list.             |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                                      |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag. Accepts a comma-separated list. |
| `--dry-run`                               | Report without writing anything.                                                 |
| `--no-color`                              | Disable ANSI colors.                                                             |
| `--quiet`                                 | Only print errors.                                                               |
| `--help`, `-h`                            | Show the help message.                                                           |
| `--version`, `-v`                         | Show the version of the command.                                                 |

## Filtering the tags

Class members are included automatically. Use `--in Widget` for members and
`--kind class --name '/^Widget$/'` for the class declaration. Pass each option once.
Repeated values overwrite earlier ones. Use `--kind method,get,set` to select several
kinds. See [the filter language](./Filters.md).

Without filters, removal can affect JSDoc on unexported declarations and blocks
without a symbol. With filters, the scanner associates each tag with the next
recognized declaration. Check that association in the source before writing.

## Rebuilding release tags

The remover can also drop a preceding blank comment line and a block left empty.
A later [checker run](./CheckSince.md#workflow-for-ai-agents) may skip declarations
or choose a different version. It cannot guarantee restoration of the original text.
For a requested reconstruction, keep a baseline, preview the checker with the same
filters and `--members`, then compare the resulting diff with the baseline.

## Exit codes

| Code | Meaning                                                     |
| :--: | :---------------------------------------------------------- |
|  0   | Preview or removal finished, possibly with zero matches.    |
|  2   | Command failed. Inspect stderr and check for partial edits. |

## Inside the Tiny Essentials repository

The npm script already targets `src`. Start with a scoped preview.

```bash
npm run --silent remove-since -- --dry-run --no-color --in Widget --kind method
```

For a requested removal, replace the example class with the intended class, verify
the preview and follow the workflow above. Never edit release tags by hand.
