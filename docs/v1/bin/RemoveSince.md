# Remove Since (`tiny-remove-since`)

> 🏷️ **Since v1.30.3**

**This command writes by default.** It removes standalone `@since` lines inside JSDoc
blocks and matching release lines from Markdown headers. Use `--dry-run` to preview. For missing tags, use
[`tiny-check-since`](./CheckSince.md#workflow-for-ai-agents) directly.

When stderr is a terminal, the CLI shows the percentage and estimated time remaining
for the current phase. `Elapsed` shows the total time since the command started
and updates every second, even while the percentage stays the same.
`TinyTimeRemaining` displays `--:--:--` until it can estimate
the duration from average speed and `00:00:00` at completion.
The percentage counts all files processed, including files without matching tags.
It also appears during `--dry-run`. Use `--quiet` to hide the terminal indicator.

The final line shows total elapsed time in seconds, including Node.js startup.
`--quiet` hides this line. JSON reports include the elapsed time in milliseconds
as `durationMs`.

## Markdown documents

Each `.md` or `.markdown` file has one release line after its opening H1
(`# Title` or a title underlined with equals signs). Without a title the line goes
before the body, after optional YAML or TOML front matter. Code samples remain untouched.
Use `--kind markdown` to select documents and `--name` to match the title or, for
untitled files, the filename without its extension. The title serves as the description.
Documents have no JSDoc, modifiers or parent scope.

Removal stops at the first nonblank line that does not match the header template.
The string helper `stripSince` processes JSDoc only. Use `removeSinceFiles` for documents.

The standalone CLI and JavaScript API default to `<!-- @since — vX.Y.Z -->`.
The Tiny Essentials repository uses `> 🏷️ **Since v{version}**` instead.
Its npm scripts already set the extensions and template.

```sh
npm run --silent remove-since:docs -- --dry-run --no-color
```

### Custom release lines

Pass a single line containing exactly one `{version}` to `--markdown-format`.
The placeholder expands to the version number without a leading `v`. All other
characters are literal. JavaScript and TypeScript keep their JSDoc format.
For example, in a project that uses bold release lines, run the following commands.

```sh
npx tiny-check-since docs --kind markdown --markdown-format '**Since v{version}**' --json
npx tiny-check-since docs --kind markdown --markdown-format '**Since v{version}**' --fix --dry-run --json
npx tiny-remove-since docs --kind markdown --markdown-format '**Since v{version}**' --dry-run --no-color
```

Use the same template throughout. A fix with a different template can add a
second line. To migrate, preview removal with the old template, verify the
selected paths, apply the requested removal and preview the fix with the new template.

For this repository, the equivalent JavaScript preview uses the following options.

```js
import { removeSinceFiles } from 'tiny-essentials/bin/removeSince';

const report = removeSinceFiles({
  src: 'docs',
  extensions: ['md', 'markdown'],
  markdownFormat: '> 🏷️ **Since v{version}**',
});
```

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

## Progress

Pass `onProgress` for one call or subscribe to the binary's `progress` event across calls.
Both receive the same updates stored in `report.progress`. `preview` and `remove` count files in preview and write mode respectively.

```js
import { removeSince, events } from 'tiny-essentials/bin/removeSince';

const show = ({ phase, percentage }) => console.log(phase, percentage + '%');
const report = removeSince({ cwd: '.', onProgress: show });

// Alternatively, listen across calls and use context to distinguish invocations.
const listener = (context, update) => console.log(context.operation, update);
events.on('progress', listener);
try {
  removeSince({ cwd: '.' });
} finally {
  events.off('progress', listener);
}
```

`--json` writes one JSON document to stdout. Its first field, `progress`, streams
updates as the integer percentage changes. Each entry contains `phase`, `completed`,
`total` and `percentage`. Each phase ends at 100%, including empty phases.
Use a streaming parser for live updates or call `JSON.parse` after completion.
Discard partial output on exit 2.

## Workflow for AI agents

For [Markdown documents](#markdown-documents), first confirm the project's template.
Use the documentation commands above with the same filters at each step. Check the
matched paths even when using `--name` because several guides can share a title.
The examples below target source declarations.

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

**Option safety.** Use `--dry-run --json` for a JSON preview. With `--json` alone the CLI
still writes changes. Unsupported flags such as `--fix`, `--file` and `--line` can be
ignored. `--quiet` hides the text preview. Supply every option value explicitly so
a missing value cannot consume `--dry-run`.

## Options

| Option                                    | Description                                                                            |
| :---------------------------------------- | :------------------------------------------------------------------------------------- |
| `--cwd <dir>`                             | Folder to scan. Default: the current working directory.                                |
| `--src <dir>`                             | Only scan this sub folder of `--cwd`.                                                  |
| `--ext <list>`                            | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts,.md,.markdown`.      |
| `--markdown-format <text>`                | Markdown only. Use one literal line with one `{version}`. Defaults to an HTML comment. |
| `--kind <kind>`                           | Only symbols of this kind. Use a comma-separated list.                                 |
| `--not-kind <k>`                          | Exclude this kind. Accepts a comma-separated list.                                     |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                                |
| `--in <name>`                             | Only symbols nested in this scope.                                                     |
| `--modifier <m>`                          | The symbol must carry this modifier.                                                   |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                                       |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                                  |
| `--tag-has-description <tag>`             | The tag must exist and have a description. Accepts a comma-separated list.             |
| `--tag-no-description <tag>`              | The tag must exist and have no description. Accepts a comma-separated list.            |
| `--description-length <range>`            | Range over the description length (`10`, `10..20`, `>=10`).                            |
| `--tag-description-length <tag=range>`    | Range over a tag description length. Accepts a comma-separated list.                   |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                                            |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag. Accepts a comma-separated list.       |
| `--dry-run`                               | Report without writing anything.                                                       |
| `--no-color`                              | Disable ANSI colors.                                                                   |
| `--json`                                  | Stream progress and report `dryRun`, `total`, `touched` and `changes`.                 |
| `--quiet`                                 | Only print errors.                                                                     |
| `--help`, `-h`                            | Show the help message.                                                                 |
| `--version`, `-v`                         | Show the version of the command.                                                       |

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
