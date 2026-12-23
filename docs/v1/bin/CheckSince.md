# Check Since (`tiny-check-since`)

> 🏷️ **Since v1.30.3**

`tiny-check-since` reports missing `@since` tags in a Git work tree. It checks for a tag
on recognized declarations and a release line in each Markdown header. It does not verify the version in an existing tag. Only
`--fix` can write files.

When stderr is a terminal, the CLI shows the percentage and estimated time remaining
for the current phase. `Elapsed` shows the total time since the command started
and updates every second, even while the percentage stays the same.
`TinyTimeRemaining` displays `--:--:--` until it can estimate
the duration from average speed and `00:00:00` at completion.
The percentage tracks files checked. With `--fix`, a second percentage tracks
version lookups by symbol, including skipped and unresolved symbols.
Use `--quiet` or `--json` to hide the terminal indicator.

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

The checker follows file renames in Git and uses the earliest release containing
the file's creation commit. Unreleased files use the same fallback as JavaScript.
Existing versions are left alone. A guide can first appear in a different release
from the API it describes.

The standalone CLI and JavaScript API default to `<!-- @since — vX.Y.Z -->`.
The Tiny Essentials repository uses `> 🏷️ **Since v{version}**` instead.
Its npm scripts already set the extensions and template.

```sh
npm run --silent check-since:docs -- --json
npm run --silent check-since:fix:docs -- --dry-run --json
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

For this repository, the equivalent JavaScript report uses the following options.

```js
import { checkSince } from 'tiny-essentials/bin/checkSince';

const report = checkSince({
  src: 'docs',
  extensions: ['md', 'markdown'],
  markdownFormat: '> 🏷️ **Since v{version}**',
});
```

Pass the same `markdownFormat` to `inspectFile` when inspecting a single guide.

## JavaScript API

```js
import { checkSince } from 'tiny-essentials/bin/checkSince';

const options = { cwd: '.', src: 'src', members: true };
const report = checkSince(options);
if (!report.ok) console.log(checkSince({ ...options, fix: true }));
```

Run inside a Git repository. A check returns `{ ok, missing, progress }`. With `fix: true`, inspect
`changes`, `skipped` and `unresolved` before adding `write: true` to apply the resolved changes.
Use `extensions: ['.mjs']` or `query: { kind: ['function'] }` to narrow the scan.
`inspectFile(absolutePath, { members: true })` inspects one file without running Git.

## Progress

Pass `onProgress` for one call or subscribe to the binary's `progress` event across calls.
Both receive the same updates stored in `report.progress`. `check` counts files and `resolve` counts symbols when a fix needs version lookups.

```js
import { checkSince, events } from 'tiny-essentials/bin/checkSince';

const show = ({ phase, percentage }) => console.log(phase, percentage + '%');
const report = checkSince({ cwd: '.', onProgress: show });

// Alternatively, listen across calls and use context to distinguish invocations.
const listener = (context, update) => console.log(context.operation, update);
events.on('progress', listener);
try {
  checkSince({ cwd: '.' });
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

1. Check the working directory, existing edits and intended source folder. The examples
   assume a project with source in `src`. Use a narrower directory when possible.
2. Run the report and capture stdout, stderr and the exit code separately.

   ```bash
   npx tiny-check-since src --members --json
   ```

   Parse stdout as JSON on exit 0 or 1. On exit 2, inspect stderr and stop. Check
   `missing` against the source using `file`, `line` (one-based), `symbol`, `kind` and
   `parent`. An empty list can mean that the filters matched nothing. For an audit,
   report the findings and stop here.

3. For requested corrections, keep the same directory and filters. Preview first.

   ```bash
   npx tiny-check-since src --members --fix --dry-run --json
   ```

   Review the proposed versions in `changes` against release history. Investigate
   `unresolved` and any nonzero `skipped` count. Ordinary top-level declarations need
   an existing documentation block. Members and explicitly forced declarations can
   receive a new block. Add missing documentation within scope, then preview again.

4. Apply the reviewed changes once. Inspect the diff and rerun the original report.

   ```bash
   npx tiny-check-since src --members --fix --json
   git diff -- src
   npx tiny-check-since src --members --json
   ```

   Check untracked files separately. If a write fails, inspect the working tree before
   retrying because earlier files may already have changed. Never guess a release or
   remove existing tags to resolve a missing-tag report.

## How the version is resolved

The checker searches Git history for the declaration and chooses the lowest numeric
`X.Y.Z` or `vX.Y.Z` tag containing its first matching commit. Local export aliases
use the local name. For a re-export, inspect the module that declares the symbol.
Member versions cannot predate the owning class when both releases are known.

When no release is found, the checker tries the version in the nearest `package.json`
from the scan root up to the Git root, then `git describe --tags --abbrev=0`, then
`0.0.0`. This also applies before the first commit. In a monorepo, choose the package
directory as the root, for example `--cwd packages/api --src src`. Incomplete history,
missing tags or renamed declarations can affect the result.

## Options

| Option                                    | Description                                                                                                                                                      |
| :---------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--cwd <dir>`                             | Folder to scan. Default: the current working directory.                                                                                                          |
| `--src <dir>`                             | Only scan this sub folder of `--cwd`.                                                                                                                            |
| `--ext <list>`                            | Comma separated extensions. Default: `.mjs,.js,.cjs,.mts,.ts,.cts,.md,.markdown`.                                                                                |
| `--markdown-format <text>`                | Markdown only. Use one literal line with one `{version}`. Defaults to an HTML comment.                                                                           |
| `--members`                               | Also check the functions declared inside every class: methods, static methods and get/set accessors, private (`#name`) included. Fields require explicit opt-in. |
| `--kind <kind>`                           | Only symbols of this kind. Use a comma-separated list.                                                                                                           |
| `--not-kind <k>`                          | Exclude this kind. Accepts a comma-separated list.                                                                                                               |
| `--name <pat>`                            | Substring or `/regex/` matched against the symbol name.                                                                                                          |
| `--in <name>`                             | Only symbols nested in this scope.                                                                                                                               |
| `--modifier <m>`                          | The symbol must carry this modifier (`export`, `async`, `static`, ...).                                                                                          |
| `--has-jsdoc` / `--no-jsdoc`              | Only symbols that have (or have no) JSDoc block.                                                                                                                 |
| `--has-description` / `--no-description`  | Only symbols whose block has (or has no) description.                                                                                                            |
| `--tag-has-description <tag>`             | The tag must exist and have a description. Accepts a comma-separated list.                                                                                       |
| `--tag-no-description <tag>`              | The tag must exist and have no description. Accepts a comma-separated list.                                                                                      |
| `--description-length <range>`            | Range over the description length (`10`, `10..20`, `>=10`).                                                                                                      |
| `--tag-description-length <tag=range>`    | Range over a tag description length. Accepts a comma-separated list.                                                                                             |
| `--min-tags <n>` / `--max-tags <n>`       | Range over the number of tags of the block.                                                                                                                      |
| `--has-tag <name>` / `--lacks-tag <name>` | The block must have (or must not have) this tag. Accepts a comma-separated list.                                                                                 |
| `--fix`                                   | Insert the missing tags using the git history.                                                                                                                   |
| `--dry-run`                               | With `--fix`, report without writing anything.                                                                                                                   |
| `--json`                                  | Print the report as JSON.                                                                                                                                        |
| `--quiet`                                 | Only print errors.                                                                                                                                               |
| `--no-color`                              | Disable ANSI colors.                                                                                                                                             |
| `--help`, `-h`                            | Show the help message.                                                                                                                                           |
| `--version`, `-v`                         | Show the version of the command.                                                                                                                                 |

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
npx tiny-check-since src --kind class
npx tiny-check-since src --members --in TinyRouter
npx tiny-check-since src --kind function,const --name '/^parse$/'
```

Pass each value option once. The last occurrence wins. Use a comma-separated list for
multiple kinds or modifiers. Unknown flags can be ignored. Do not use `--file` or
`--line` to restrict a fix. The positional directory defaults to the current directory,
and `--cwd` takes precedence over it.

### Methods are opt-in

Only **top-level** declarations are inspected by default. A method, getter or setter is invisible
until `--members` is passed, so `--kind method` on its own matches nothing:

```bash
npx tiny-check-since src --kind method            # nothing: members are not walked
npx tiny-check-since src --kind method --members  # the methods are reported
```

The same is true for `get`, `set` and `field`. See
[`--members`](./Filters.md#members-seeing-inside-a-class) for the exact rules.

## Explicit opt-in

The directive `@force-tiny-check-since` above a declaration opts it into checking.
With `--members`, it can also include normally skipped fields or constructors.

## Exit codes

| Code | Report                          | Fix or preview                                                  |
| :--: | :------------------------------ | :-------------------------------------------------------------- |
|  0   | No selected missing tags.       | No unresolved versions. Check `skipped` even when `ok` is true. |
|  1   | Selected tags are missing.      | A version could not be resolved.                                |
|  2   | Command failed. Inspect stderr. | Command failed. Check stderr and any partial edits.             |

The checker requires a Git working tree. If Git is missing from `PATH` or the system
denies execution (`EACCES` or `EPERM`), the CLI reports the specific problem on stderr
and exits with code 2, even with `--json`. Other Git failures include Git’s diagnostic.
The JavaScript API throws an error with code `ESINCECHECK` for these failures.

## Inside the Tiny Essentials repository

```bash
npm run --silent check-since -- --json
npm run --silent check-since:fix -- --dry-run --json
```

For a requested fix, apply the reviewed plan with `npm run --silent check-since:fix -- --json`,
inspect the diff and repeat the report.

These scripts already select `src` and include `--members`. Use `--silent` to keep npm
banners out of JSON. For a review, run only the report or preview.
