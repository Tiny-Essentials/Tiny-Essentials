# AGENTS.md — Working on Tiny Essentials

This file tells AI coding agents (Roo Code, Cline, Copilot, Cursor, Codex, …) how this
repository is organized and what has to be touched when something changes.

> **Consuming the package?** You are in the wrong file. Read
> [`dist/AGENTS.md`](./dist/AGENTS.md) (generated) or [`llms.txt`](./llms.txt) instead.
> This file is about **maintaining** the repository.
>
> This file is **not published to npm** (see [section 9.1](#91-what-is-published-and-what-is-not)),
> and neither is the root [`llms.txt`](./llms.txt). The consumer-facing guides are the ones
> generated inside `dist/`.

---

## Before editing sensitive code

Before writing, check the [human review register](./test/reports/human/README.md)
by path and symbol, follow nearby `Human review:` comments and inspect staged and
unstaged changes. Either a register entry or a marker activates protection, even
when the decision is **Pending**. If a reference is broken, keep protection in place.

**Ask the maintainer and wait for explicit permission before changing protected work.**
This includes the identified code, expert edits, review markers, recorded safeguards
and human decisions. Follow the [permission procedure](./test/reports/human/README.md#before-writing)
for indirect changes, formatting and recording decisions. Explain the specific risk,
status, proposed diff and checks. Honor permission already given for that exact scope.
A general cleanup request does not authorize changing protected work.

Continue unrelated work and read-only analysis. After an authorized change, run the
listed checks and record the new scope. Permission to edit does not approve the result.

## Changelog entry for every task

**Every task ends with a changelog entry, and it comes before the Prettier step.**
After the code, the tests and the docs are done, and before you format anything:

1. Read the exact `version` in the root [`package.json`](./package.json). Never guess it and
   never bump it as part of this step.
2. Translate the version to a path: `MAJOR.MINOR.PATCH` becomes
   `changelog/<major>/<minor>/<patch>.md`, with the minor and the patch **without** leading
   zeros. For example, `1.30.10` is [`changelog/1/30/10.md`](./changelog/1/30/10.md) and
   `1.30.15` is [`changelog/1/30/15.md`](./changelog/1/30/15.md).
3. If the file does not exist, create it. If it already exists, **edit it** and keep the
   existing entries — never overwrite or reorder what is already there.
4. Describe only what the current task changed, written for the person reading the release
   notes.

The file feeds the GitHub release notes, so it must stay publishable as-is:

- **Always write it in English**, regardless of the language of the request or of the
  conversation.
- Use GitHub-flavored Markdown: `##` headings from a small, stable vocabulary
  (`## Added`, `## Changed`, `## Fixed`, `## Deprecated`, `## Removed`, `## Security`,
  `## Documentation`) with `-` bullets underneath. Never add a top-level `#` heading and
  never repeat a heading that already exists in the file — append to the existing list.
- Start each bullet with the public symbol, module or command it touches, in backticks, and
  keep the entry to one or two lines. Follow the style of
  [`changelog/1/30/15.md`](./changelog/1/30/15.md).
- **Never link to files inside this repository.** Relative links such as
  `[Emoji](./src/v1/regexp/Emoji.mjs)` or `[guide](../docs/v1/README.md)` break in the
  GitHub release notes, because the notes are not rendered from the repository tree. Write
  the path as inline code instead: `` `src/v1/regexp/Emoji.mjs` ``. Third-party URLs
  (`https://…`), issue and pull request references (`#123`), `@mentions` and plain text
  mentions of a module are all allowed.
- **Never use emoji** anywhere in the file — not in headings, not in bullets, not as a
  status marker. Release notes are plain text.
- Never leave `TODO`, placeholders or commented-out drafts behind.

## Required final step for every task list

**Always run Prettier after finishing the edits on a task list, and only after the
[changelog entry](#changelog-entry-for-every-task) exists.** Before reporting
completion, format every supported file you created or changed for the task and
verify the same files. Replace the example paths with the actual paths.

```bash
npx prettier --write src/v1/regexp/Emoji.mjs docs/v1/regexp/Emoji.md
npx prettier --check src/v1/regexp/Emoji.mjs docs/v1/regexp/Emoji.md
```

Follow [`.prettierrc.json`](./.prettierrc.json) and [`.prettierignore`](./.prettierignore).
Review the diff, preserve unrelated edits and resolve formatting failures before
finishing. If you make further edits, repeat both commands on the affected files.
Reserve `npm run prettier` for repository-wide formatting because it also runs
JSDoc maintenance and `check-since:fix`.

## Scheduled maintenance reviews

At the start of each maintenance task and after changing the root `package.json` version,
read its exact `version`. Run the following reviews only for stable `MAJOR.MINOR.0`
releases where the minor number is a positive multiple of 10. For example, `1.30.0`
and `1.40.0` qualify. Skip `1.30.0-rc.1`, `1.30.12` and `1.31.0`. Never round the
version or catch up on a missed review in a later patch.

Check each report independently under `test/reports/<version>/` using the full project
version (for example, `test/reports/1.40.0/`). If the corresponding report exists,
skip that review and preserve the file. If no reviews are pending, skip the permission request.

Before starting any pending review, explain which project version triggered it, what
each review will check, which external sources and commands you will use, and where
you will write each report. Ask the user for permission and wait for explicit approval.
Run only the approved reviews following the
[test guide](./test/AGENTS.md#scheduled-maintenance-reports).
Write approved reports in English following [Test reports](#test-reports).

- `HtmlEscape.md` records whether the security scripts and regression checks are current.
- `UnicodeEmoji.md` records whether a newer stable Unicode Emoji release is available.

## 1. What this project is

`tiny-essentials` is a zero-dependency JavaScript utility library published to npm as a
**multi-entrypoint package**: 200+ subpaths, each one a small module you can import on its
own. There is no runtime dependency — everything is plain ESM with JSDoc types, compiled to
ESM + CJS + `.d.mts` by `tsc` and bundled by Rollup/Webpack.

|                 |                                                              |
| :-------------- | :----------------------------------------------------------- |
| Language        | JavaScript (ESM) + JSDoc, checked by `tsc` (`checkJs: true`) |
| Node            | >= 20 (CI runs 20, 22 and 24)                                |
| Package manager | npm                                                          |
| Output          | `dist/` (never committed)                                    |
| License         | LGPL-3.0                                                     |

---

## 2. Repository map

```
.
├── src/                        # everything that is published (compiled into dist/)
│   ├── global.d.ts             # ambient types shared by the whole project
│   ├── _/                      # tiny internal helpers (numbers.mjs, ...)
│   └── v1/
│       ├── index.mjs           # root barrel — re-exports the whole public API
│       ├── bin/                # CLI entry points (see section 3.1)
│       │   └── shared/         # helpers shared by the binaries (not published)
│       ├── basics/             # pure helpers, no DOM, no Node APIs
│       ├── regexp/             # regex builders and validators
│       ├── fileManager/        # fs wrappers (normalFuncs / asyncFuncs)
│       ├── jsdoc/              # types only (EventEmitter)
│       ├── scss/               # stylesheets shipped as css/*.css
│       ├── webTemplates/       # optional integrations (bootstrap, vite, ag-psd, ...)
│       └── libs/               # everything else, grouped by category
│           ├── array/  color/  fs/  game/  html/  math/  media/
│           └── plugin/ router/ storage/ sw/ text/ tools/ utils/ worker/
├── build/                      # build helpers (sass, scss, llms, ...)
├── build.mjs                   # build orchestrator (npm run build)
├── docs/                       # hand-written Markdown documentation (published)
├── test/                       # Node test-suite + browser playground
├── types/                      # extra ambient declarations
├── changelog/                  # one file per release: changelog/<major>/<minor>/<patch>.md
└── .agents/skills/             # repo skills (see section 7)
```

---

## 3. The build pipeline

`npm run build` runs [`build.mjs`](./build.mjs) from the repository root. It removes
the generated `dist/` directory first so renamed or deleted modules cannot survive a rebuild.
The `prepack` hook runs this full build for both `npm pack` and `npm publish`. Use
`npm pack --dry-run --ignore-scripts --json` to inspect an existing build without rebuilding.
The full build then executes these steps in order.

| #   | Step                 | Command                                                   |
| :-- | :------------------- | :-------------------------------------------------------- |
| 1   | Service worker types | `tsc -p src/v1/libs/sw/service/tsconfig.json`             |
| 2   | Web worker types     | `tsc -p src/v1/libs/worker/engine/tsconfig.json`          |
| 3   | Main types + emit    | `tsc -p tsconfig.json`                                    |
| 4   | **CLI binaries**     | `tsc -p src/v1/bin/tsconfig.json` → `dist/v1/bin/**`      |
| 5   | Styles               | `node build/sass.mjs && node build/scss.mjs`              |
| 6   | Bundles              | `rollup -c` then `webpack --mode production`              |
| 7   | PWA assets           | copies the service worker / worker output into `dist/`    |
| 8   | Cleanup              | removes every `node_modules` copied from `webTemplates`   |
| 9   | **LLM docs**         | `npm run docs:llm` → `dist/llms.txt`, `dist/AGENTS.md`, … |

`dist/` is generated. Never edit it by hand and never commit it.

### 3.1. The CLI binaries (`src/v1/bin`)

The commands installed by `package.json#bin` live in [`src/v1/bin`](./src/v1/bin) and are
compiled by their own project ([`src/v1/bin/tsconfig.json`](./src/v1/bin/tsconfig.json)) to
`dist/v1/bin`, emitting the same `.mjs` + `.d.mts` + `.d.mts.map` triple as the rest of the
package. They are **excluded** from the root `tsconfig.json` and from the Rollup input
(they use top-level `await`, which the CJS bundle cannot represent).

| Binary                 | Source                            | Published as                   | In this repository       | Docs                                                                                  |
| :--------------------- | :-------------------------------- | :----------------------------- | :----------------------- | :------------------------------------------------------------------------------------ |
| `tiny-essentials-fork` | `src/v1/bin/TinyFork.mjs`         | `dist/v1/bin/TinyFork.mjs`     | `npm run tinyfork --`    | [`docs/TinyFork.md`](./docs/TinyFork.md#workflow-for-ai-agents)                       |
| `tiny-check-exports`   | `src/v1/bin/checkExports.mjs`     | `dist/v1/bin/checkExports.mjs` | `npm run check-exports`  | [`docs/v1/bin/CheckExports.md`](./docs/v1/bin/CheckExports.md#workflow-for-ai-agents) |
| `tiny-sync-exports`    | `src/v1/bin/syncExports.mjs`      | `dist/v1/bin/syncExports.mjs`  | `npm run sync-exports`   | [`docs/v1/bin/SyncExports.md`](./docs/v1/bin/SyncExports.md#workflow-for-ai-agents)   |
| `tiny-check-since`     | `src/v1/bin/checkSince.mjs`       | `dist/v1/bin/checkSince.mjs`   | `npm run check-since`    | [`docs/v1/bin/CheckSince.md`](./docs/v1/bin/CheckSince.md#workflow-for-ai-agents)     |
| `tiny-jsdoc`           | `src/v1/bin/jsdoc.mjs` + `jsdoc/` | `dist/v1/bin/jsdoc.mjs`        | `npm run jsdoc --`       | [`docs/v1/bin/JsDoc-Manager.md`](./docs/v1/bin/JsDoc-Manager.md)                      |
| `tiny-remove-since`    | `src/v1/bin/removeSince.mjs`      | `dist/v1/bin/removeSince.mjs`  | `npm run remove-since`   | [`docs/v1/bin/RemoveSince.md`](./docs/v1/bin/RemoveSince.md#workflow-for-ai-agents)   |
| `tiny-trace-usage`     | `src/v1/bin/traceUsage.mjs`       | `dist/v1/bin/traceUsage.mjs`   | `npm run trace-usage --` | [`docs/v1/bin/TraceUsage.md`](./docs/v1/bin/TraceUsage.md)                            |
| `tiny-coder`           | `src/v1/bin/coder.mjs`            | `dist/v1/bin/coder.mjs`        | `npm run coder --`       | [TinyCoder](./docs/v1/coder/TinyCoder.md#local-command)                               |
| `tiny-edit`            | `src/v1/bin/edit.mjs` + `edit/`   | `dist/v1/bin/edit.mjs`         | `npm run edit --`        | [`docs/v1/bin/Edit.md`](./docs/v1/bin/Edit.md#workflow-for-ai-agents)                 |
| `tiny-browse`          | `src/v1/bin/browse.mjs`           | `dist/v1/bin/browse.mjs`       | `npm run browse --`      | [`docs/v1/bin/Browse.md`](./docs/v1/bin/Browse.md#workflow-for-ai-agents)             |
| `tiny-verify-hash`     | `src/v1/bin/verifyHash.mjs`       | `dist/v1/bin/verifyHash.mjs`   | `npm run verify:hash --` | [`docs/v1/bin/VerifyHash.md`](./docs/v1/bin/VerifyHash.md)                            |

Use the npm scripts above to run the source commands locally. TinyFork reads compiled
modules from `dist/`, so run `npm run build` before extraction. Preview with `fork` from
`tiny-essentials/bin/fork` before writing. The CLI writes immediately, for example
`npm run tinyfork -- --no-color --out-dir=./vendor/example basics/array`.
Use `--no-color` for logs without ANSI escape sequences.

To locate a public symbol or executable, follow the [`tiny-browse` workflow](./docs/v1/bin/Browse.md#workflow-for-ai-agents).
Build first if `dist/api.json` is missing or stale. Run
`npm run --silent browse -- shuffleArray --exact --json` with the desired name.
On exit 0, check `version` against `package.json` and inspect `total` and `matches`.
Use `specifier` for imports, `source` for implementation and `doc` for the guide.
Drop `--exact` for partial matches. If an executable name returns no matches, use
`--group bin` without a query and look up the API subpath. Some CLI files differ from their APIs.
On exit 2, read stderr. Search the repository separately for private declarations.

When using `tiny-check-exports`, follow the [AI workflow](./docs/v1/bin/CheckExports.md#workflow-for-ai-agents).
After building, run `npm run --silent check-exports -- --cwd . --json` from the repository root.
Parse stdout on exit 0 or 1. On exit 2, inspect stderr. Verify `packageJson` and the result
kinds before reporting coverage. An empty report checks no files.

When using `tiny-sync-exports`, follow the [AI workflow](./docs/v1/bin/SyncExports.md#workflow-for-ai-agents).
Preview with `npm run --silent sync-exports -- --stdout` and parse stdout only on exit 0.
Run `npm run check:sync-exports` separately. Exit 1 means the manifest would change.
On exit 2, inspect stderr. For reviews, stop before writing. For requested updates, edit
the owning source map, preview again, run `npm run sync-exports`, inspect the diff and recheck.

Follow the [checker workflow](./docs/v1/bin/CheckSince.md#workflow-for-ai-agents).
Run `npm run --silent check-since -- --json`. Parse stdout on exit 0 or 1. Inspect stderr on
exit 2. Preview requested fixes with `npm run --silent check-since:fix -- --dry-run --json`.
Check versions, skipped declarations and unresolved entries. Apply once, review the diff and recheck.

Follow the [removal workflow](./docs/v1/bin/RemoveSince.md#workflow-for-ai-agents).
Removal writes by default. Preview with `npm run --silent remove-since -- --dry-run --no-color`
and the intended filters. Check paths and counts. Only remove tags when explicitly requested.
For missing tags, use the checker directly.

When using `tiny-trace-usage`, follow the [AI workflow](./docs/v1/bin/TraceUsage.md#workflow-for-ai-agents).
Start with an explicit file and an exact top-level name. Use
`npm run --silent trace-usage -- <file> -f <name> --json` and parse stdout only after exit code 0.
Use `--json --tree` for dependency paths grouped by file. Each node has `name`, `type`, `file` and
`tree`. By default, the trace records package imports and stops there. Following installed
packages is optional. The CLI offers [`--follow-external`](./docs/v1/bin/TraceUsage.md#following-external-packages)
for text, full JSON and tree output. In JavaScript, `traceUsage()` accepts the optional
`followExternal` flag, which defaults to `false`. An external label alone
does not establish that the package was installed or its source was traced.
Verify the entry and dependencies against the source before editing. Search separately for callers.

When using `tiny-verify-hash`, follow the [AI workflow](./docs/v1/bin/VerifyHash.md#workflow-for-ai-agents).
Use `npm run --silent verify:hash -- <referenceDir> --json --no-diff` for the compiled local
`dist` target. Parse stdout on exit 0 or 1. Check the file count and exclusions before reporting
a match. Omit `--no-diff` to inspect changes from target to reference.

Use the [binary selector](./docs/v1/README.md#choosing-a-command) and [paired JS/TS workflow](./docs/v1/bin/Edit.md#pair-source-edits-with-jsdoc).
For agent hints put `--prompt` first after the npm separator. Keep stderr separate.
Run `npm run --silent coder -- --prompt --env .env.coder list` with a selected file.
Both `read` and `jsdoc` append content to a saved conversation. Check for sensitive data first.

For JS/TS changes use `jsdoc list` to identify the scope, then `edit view` and a unique
replacement preview. Re-query after writing. Preview the documentation change without
`--fix`, verify the parameter names, apply once and check both the final diff and tests.

When using `tiny-edit`, follow the [AI workflow](./docs/v1/bin/Edit.md#workflow-for-ai-agents).
Inspect existing changes, read the target and preview text edits with `--dry-run --diff`.
For a unique replacement use `--literal --expect 1`. Review the preview, apply once and
verify the diff and tests. For `copy`, `move` and `remove`, only `--dry-run` previews safely.

For [comments and task lists](./docs/v1/bin/Edit.md#comments-and-task-lists), start with
`npm run --silent edit -- comments list --json` or `npm run --silent edit -- tasks list --json`.
Keep the working directory and any `--comments` or `--tasks` override consistent.
Use full IDs from saved records. Preview deletions with `--dry-run` and verify with
`show` or `list`. Use `tasks remove <list> <item>` for one item and `tasks delete <list>`
for the whole file. These operations have no automatic history or backup.
For [attachments](./docs/v1/bin/Edit.md#attachments), start with
`npm run --silent edit -- attachments list --json`. Keep `--attachments <dir>` or the
`attachments` setting in `.tiny-edit.json` consistent. Use `--comment <id>` or
`--task <list> [--item <id>]` with `list`, `add` or `link`. Omit the target on `add`
for a standalone copy. Use the saved `record.id`. Deleting a parent keeps the file
and target IDs. Use `unlink` to detach or preview `delete <id> --dry-run` before removal.
For [JavaScript](./docs/v1/bin/Edit.md#comments-and-task-lists-in-javascript), import
`comments`, `tasks` and `attachments` from `tiny-essentials/bin/edit`. Pass `write: true` to persist changes.

Four of them (`tiny-jsdoc`, `tiny-check-since`, `tiny-remove-since`, `tiny-trace-usage`) share
one selection language: `--kind`, `--not-kind`, `--name`, `--in` and `--modifier`. Only
`tiny-jsdoc` also understands `--all-kinds`, `--file`, `--line` and the depth family
(`--depth`, `--min-depth`, `--max-depth`, `--top-level`, `--nested`); the other three silently
ignore them. It is documented once, in [`docs/v1/bin/Filters.md`](./docs/v1/bin/Filters.md) —
read it before changing a filter. `tiny-check-since` needs `--members` to find methods.
`tiny-jsdoc` and `tiny-remove-since` include methods by default. For both since commands, supply each option once.
Use `--kind class,function` for either kind and `--modifier async,export` for both modifiers.

Most consumer guides live in [`docs/v1/bin/`](./docs/v1/bin) and are
indexed by [section 6 of the documentation menu](./docs/v1/README.md#6-bin). The page for
`src/v1/bin/TinyFork.mjs` is [`docs/TinyFork.md`](./docs/TinyFork.md).

---

## 4. Adding or changing a module

The full checklist lives in
[`.agents/skills/workflow/Adding a New Project/SKILL.md`](./.agents/skills/workflow/Adding%20a%20New%20Project/SKILL.md).
Short version:

1. Create the source under `src/v1/...` with full JSDoc (`@typedef` for every option bag).
2. Export it from `src/v1/index.mjs` (skip when the module is subpath-only).
3. Add the subpath to `build/exports.json` (the source of truth) and run
   `npm run sync-exports` to regenerate `package.json#exports` — `types`, `require` and
   `import`, plus the alias that `NodeNext` resolution needs (`.js` for `require` +
   `import`, `.mjs` for `import` only, `.cjs` for `require` only).
4. Register every new browser-compatible public class with `addModule` in `webpack.config.mjs`.
   Use a named export shim in `src/v1/build/` for default exports. After building, load
   `dist/v1/<Name>.min.js` alone and verify the constructor on `window.<Name>`.
5. Write `test/libs/<Name>.mjs`, register it in `test/index.mjs` and add a
   `test:mjs:<name>` script to `package.json`. Add [consumer type tests](./test/AGENTS.md#consumer-type-tests)
   for the public API alongside the runtime tests.
6. Write `docs/v1/<same/path/as/src>/<Name>.md` and link it from `docs/v1/README.md`
   and `docs/v1/Exports.md`.
7. Add the [changelog entry](#changelog-entry-for-every-task) for the current version.
8. [Format and verify the edited files with Prettier](#required-final-step-for-every-task-list).
9. Run `npm run build && npm test` on the formatted code.

`npm run check-exports` (part of `npm test`) checks declared export targets on disk.
Inspect both the export map and build outputs when validation fails.
`npm run check:sync-exports` fails when `package.json#exports` was
not regenerated from `build/exports.json` with `npm run sync-exports`.

---

### 4.1. Universal Browser and Node exports

When a module ships both variants, expose the base subpath and keep explicit
`/Browser` and `/Node` subpaths. Preserve any specialized paths such as
`/Browser-NON-DOM`. Follow `TinyI18` in `build/exports/libs/text.json`.

- Prefer compact entries in `build/exports.json` and its included maps. Use
  `{ "$module": "./dist/v1/path" }` for dual modules and `$esm` for ESM-only entries.
  Omit file extensions. Keep custom conditions and asset strings in full form.
- Use `{ "$universal": "./dist/v1/libs/text/TinyI18/{env}" }` for paired variants.
  Place `{env}` before `/index` for directory variants. This generates both explicit
  subpaths and the base with `browser` before `node`, then the Browser fallback with
  `default` last. Use `$variant` for a standalone dual target with an ESM default
  or to keep an explicit variant at its original position in the map.
- For syntax-only migrations, compare the generated manifest byte for byte with
  the original. See [compact entries](./docs/v1/bin/SyncExports.md#compact-entries).
- Regenerate the manifest with `npm run sync-exports`. Check the base and its
  `.js` alias against the explicit variants using `import.meta.resolve` and
  `require.resolve` in Node, then repeat with `node --conditions=browser`.
  Verify TypeScript resolution with NodeNext and the browser condition.

## 5. Conventions that break the build

| Rule                                             | Why                                                      |
| :----------------------------------------------- | :------------------------------------------------------- |
| Never use `@readonly` on a getter                | `tsc` fails with `TS1024`. Use `@returns {T}`.           |
| Every public symbol needs JSDoc                  | `checkJs` is on and declarations are emitted from JSDoc. |
| **Never write `@since` by hand**                 | See [section 5.1](#51-never-edit-since-manually).        |
| Prettier: `printWidth: 100`, `singleQuote: true` | Required before completing every task list.              |
| No new runtime dependency                        | The package ships with zero dependencies.                |
| `src/v1/basics/` must stay DOM/Node free         | It is imported by browser and Node entrypoints alike.    |
| Use `src/v1/basics/objChecker.mjs`               | Do not hand-roll `typeof`/`instanceof` checks.           |

### 5.1. Never edit `@since` manually

Never add, change or remove release markers by hand. This covers JSDoc tags and
the release line after a Markdown title. Use the scripts for the intended tree.

| Operation       | JavaScript and TypeScript in `src/`                     | Markdown in `docs/`                                          |
| --------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| Report          | `npm run --silent check-since -- --json`                | `npm run --silent check-since:docs -- --json`                |
| Preview a fix   | `npm run --silent check-since:fix -- --dry-run --json`  | `npm run --silent check-since:fix:docs -- --dry-run --json`  |
| Preview removal | `npm run --silent remove-since -- --dry-run --no-color` | `npm run --silent remove-since:docs -- --dry-run --no-color` |

For a review, stop at the report or preview. For a requested fix, check the paths,
versions, `skipped` and `unresolved`. Remove only on explicit request after checking
paths and counts. Apply the reviewed command once without `--dry-run`, inspect the
diff and repeat the report or removal preview with the same filters.

- Source checks include members. Add the JSDoc description and let the checker
  recover the symbol's first release from Git. Existing versions are left alone.
- Each guide has one release line. The checker follows file renames and uses the
  first release containing the document's creation commit. A guide and its API
  can have different versions. Unreleased guides normally use the package version.
- The three `:docs` scripts already select `.md` and `.markdown` and pass
  `--markdown-format "> 🏷️ **Since v{version}**"`. Keep this template consistent.
  The standalone commands default to HTML comments. Running a fix with a different
  template can add a second line. Use `--name` for the title or the filename stem
  of an untitled guide. Verify paths because titles can repeat.
- Run the Markdown report separately when working on guides. Neither `npm test`
  nor `npm run prettier` runs the documentation scripts.

Full procedure: [`.agents/skills/jsdoc/@since (Release Provenance)/SKILL.md`](<./.agents/skills/jsdoc/@since%20(Release%20Provenance)/SKILL.md>).

---

## 6. Tests

```bash
npm run build           # required first: the suite imports from dist/
npm test                # mjs + cjs + js + types + check-exports + check-since
npm run test:types      # strict consumer checks for compiled declarations
npm run test:types:events # EventEmitter contracts in browser/Node and worker environments
npm run test:mjs        # Node ESM suite only
npm run test:mjs:color  # a single module
npm run dev             # browser playground on test/html
npm run check-exports   # validate export targets on disk
npm run check-since     # every public symbol has @since
npm run check-since:fix # backfill @since from git history
npm run --silent remove-since -- --dry-run --no-color # preview source removal
npm run --silent check-since:docs -- --json # separate Markdown check
npm run verify:hash -- <referenceDir> # diff a reference build against dist/
npm run jsdoc -- --help # the JSDoc manager (see section 8)
```

The test environment has its own guide: [`test/AGENTS.md`](./test/AGENTS.md).
Read it before touching `test/`, and keep it in sync when the runner changes.

When creating or expanding a test suite for a public API, include compile-only
tests of the published types. Cover valid calls, inferred results and invalid calls
that must fail. For type-only modules, test their declarations directly. Follow
[Consumer type tests](./test/AGENTS.md#consumer-type-tests) and run `npm run test:types`
after building. Runtime assertions alone cannot detect a lost generic or autocomplete.

### Test reports

**Write every test report in English, regardless of the language of the request.**
This applies to requested module audits and scheduled reviews, including headings,
tables, example comments and recommendations. Preserve literal test inputs, identifiers,
commands and quoted output exactly so readers can reproduce the results.

For a requested module audit, save the report as `test/reports/<version>/<Module>.md`.
Use the exact root package version. See the [Emoji report](./test/reports/1.30.14/Emoji.md)
for an example. Scheduled reviews retain their own triggers, approval requirements,
filenames and preservation rules under [Scheduled maintenance reviews](#scheduled-maintenance-reviews).

1. **Establish scope.** Record the date, version, Git revision, relevant local changes
   and runtime. Read the source, public documentation, existing tests and fixtures.
   Identify the expected behavior of each export and any gaps in the suite.
2. **Run the baseline.** Run `npm run build`, the focused suite and `npm test`.
   Record commands and outcomes separately. For function coverage, run the focused
   suite with `NODE_V8_COVERAGE` set to a fresh temporary directory and inspect the
   compiled module's entry. Give the numerator, denominator and metric. Calling every
   function does not establish branch coverage.
3. **Check behavior independently.** Use the documented contract and independent
   fixtures to derive expectations. Probe boundaries, invalid inputs, option combinations
   and state restoration. Compare ESM and CommonJS where available. Keep temporary
   probes separate from permanent tests and restore shared state in `finally`.
4. **Write the findings.** Lead with the verdict. Separate suite results from additional
   probes. Give counts and denominators, link to evidence and include minimal reproductions
   with expected and observed results, impact and recommended action. Distinguish confirmed
   failures from ambiguous requirements and environment errors.
5. **Verify the report.** Check links, counts and examples against the recorded runs.
   State which environments or cases remain untested and disclose any retries or blockers.
   For blocked scheduled reviews, follow the test guide and leave the report absent.

---

## 7. Agent skills in this repository

Reusable procedures live in [`.agents/skills`](./.agents/skills):

| Skill                                                                                                                              | Use it when                                                       |
| :--------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| [`workflow/Adding a New Project`](./.agents/skills/workflow/Adding%20a%20New%20Project/SKILL.md)                                   | Adding any new public module end to end.                          |
| [`basics/Object & Type Checking (objChecker)`](<./.agents/skills/basics/Object%20%26%20Type%20Checking%20(objChecker)/SKILL.md>)   | You are about to write `typeof` / `instanceof` / `Array.isArray`. |
| [`jsdoc/Typed EventEmitter (ICustomEventEmitter)`](<./.agents/skills/jsdoc/Typed%20EventEmitter%20(ICustomEventEmitter)/SKILL.md>) | A class extends `TinyDebugger` / `EventEmitter`.                  |
| [`jsdoc/@since (Release Provenance)`](<./.agents/skills/jsdoc/@since%20(Release%20Provenance)/SKILL.md>)                           | You add a symbol or find one without `@since`.                    |

---

## 8. Managing the JSDoc of the project

Use the [AI workflow](./docs/v1/bin/JsDoc-Manager.md#workflow-for-ai-agents) when inspecting
or changing documentation. Run the local source with `npm run jsdoc --`. For JSON, use
`npm run --silent jsdoc --` and parse stdout separately from stderr.

Use [targeted queries](./docs/v1/bin/JsDoc-Manager.md#targeting-functions-methods-and-exports)
before scanning a directory. For directly exported functions, use
`--kind function --top-level --modifier export`. For direct methods of a top-level class,
use `--kind method --in Calculator --depth 1` with the actual class name.
Keep the same filters for coverage, preview and verification.

1. Read the declaration and check existing edits. Start with a file and a narrow query.
   Verify the name, scope and match count. An empty JSON array can still mean exit code 0.
2. Use `list` for existing blocks and `coverage --no-jsdoc` for missing blocks.
   `--line` is one-based. For `add --line`, give one file and the declaration line.
   For `describe`, restrict the paths because the command ignores block filters.
3. Preview requested edits without `--fix`. For tag order, inspect `order --json`
   and use zero-based indexes per block. Quote text such as `--description "First line.\nSecond line."`.
   For multiple edits, save JSON such as `{"set":["param={string} query - Search text."]}`
   in a temporary directory and use `--ops "$work/search.json"`. Match parameters by name
   and verify every type and sibling after writing. See the guide for complete examples.
4. Apply the verified command once with `--fix`, then re-query and inspect the diff.
   For a review only, stop after the preview. Never assign release versions through
   this CLI or its API. Follow [section 5.1](#51-never-edit-since-manually).

```bash
npm run --silent jsdoc -- src/v1/bin/jsdoc/parser.mjs list --name '/^parseTag$/' --json
npm run --silent jsdoc -- src/v1/bin/jsdoc/parser.mjs order --name '/^parseTag$/' --json
npm run jsdoc -- src/v1/bin/jsdoc/parser.mjs order --name '/^parseTag$/' --sort
npm run jsdoc -- src/v1/bin/jsdoc/parser.mjs coverage --check
```

The implementation lives in [`src/v1/bin/jsdoc/`](./src/v1/bin/jsdoc): `parser.mjs`, `filter.mjs`,
`writer.mjs`, `coverage.mjs`, `report.mjs`, `files.mjs`, `version.mjs`, `args.mjs`,
`api.mjs` (the programmatic API) and `cli.mjs` (the commands). Full guide in
[`docs/v1/bin/JsDoc-Manager.md`](./docs/v1/bin/JsDoc-Manager.md).

---

## 9. Documentation for LLMs

Two different audiences, two different sets of files:

| File                                                                     | Audience                          | Generated by       | Published to npm |
| :----------------------------------------------------------------------- | :-------------------------------- | :----------------- | :--------------- |
| `AGENTS.md` (this file)                                                  | Someone **changing** the repo     | Hand written       | ❌ no            |
| `llms.txt` (repository root)                                             | Someone **browsing** the repo     | Hand written       | ❌ no            |
| `dist/AGENTS.md`, `dist/llms.txt`, `dist/llms-full.txt`, `dist/api.json` | Someone **consuming** the package | `npm run docs:llm` | ✅ yes           |

`npm run docs:llm` runs [`build/llms.mjs`](./build/llms.mjs) and regenerates the
consumer-facing files without running the whole build. It reads `package.json#exports` and
`docs/`, so a new module is documented as soon as it is exported and documented.

`package.json#exports` is read as a map of **modules**: the extension aliases that
`tiny-sync-exports` adds (`./foo.js`, `./foo.mjs`, `./foo.cjs`) are folded into the
entrypoint they resolve to and exposed through the `aliases` field of `api.json`, so the
same module is never documented twice.

### 9.1. What is published and what is not

The root `AGENTS.md` and the root `llms.txt` are **maintainer** files: they describe the
repository (build pipeline, skills, changelog rules) and are useless inside
`node_modules`. Both are listed in [`.npmignore`](./.npmignore) with a **leading slash**:

```gitignore
/AGENTS.md
/llms.txt
```

The slash is mandatory. Without it the pattern is not anchored and npm would also drop
`dist/AGENTS.md` and `dist/llms.txt`, which are the files a consumer actually reads.

When you add a new agent-facing file at the repository root, add it to `.npmignore` the
same way and confirm with:

```bash
npm pack --dry-run 2>&1 | grep -iE 'agents|llms'
# dist/AGENTS.md, dist/llms-full.txt and dist/llms.txt must be the only matches
```
