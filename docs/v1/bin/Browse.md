# Browse

> 🏷️ **Since v1.30.15**

Find a Tiny Essentials module by its exported symbols, executable name, import path or documentation summary.

## Find a command or import

Run these examples in a project with `tiny-essentials` installed.

```sh
npx tiny-browse --group bin --no-color
npx tiny-browse tiny-check-exports --exact --json
npx tiny-browse shuffleArray --exact --json
```

The first command lists the [command APIs](../Exports.md#command-apis), including the shared
event registry. The second maps the executable to `tiny-essentials/bin/checkExports`.
The third finds the module that exports `shuffleArray`. Use the returned `specifier` in your import.

```js
import { shuffleArray } from 'tiny-essentials/basics/array';
```

An executable name matches exactly when its target is also the API entrypoint.
For commands with separate CLI and API files, pass the API subpath to `--exact`.

| Executable             | Query            |
| ---------------------- | ---------------- |
| `tiny-edit`            | `bin/edit`       |
| `tiny-essentials-fork` | `bin/fork`       |
| `tiny-jsdoc`           | `bin/jsdoc`      |
| `tiny-trace-usage`     | `bin/traceUsage` |

## Workflow for AI agents

Run `npm run build` in the repository after changing exports or documentation. The installed command reads its own package's `dist/api.json` from any working directory. It searches indexed entrypoints only. Private files and full document contents are outside the index.

```sh
npm run --silent browse -- shuffleArray --exact --json
npx tiny-browse --group basics --limit 5 --offset 5 --json
npx tiny-browse tiny-browse --no-color
```

Parse stdout on exit 0. Check `version` and `total`, then inspect `matches[].symbols`, `source` and `doc`. Paths are relative to the package root. Source files are available in the repository. A missing guide or CommonJS entry is represented by null. Each match includes the canonical `subpath`, aliases and the executable `command` when available.

Omit the query to list modules. Searches ignore case and rank whole identifiers and paths ahead of substrings, then summary matches. Use `--exact` to keep only whole identifiers and paths. Use `--group` for one category. Advance `offset` by `limit` until you reach `total`. Defaults are 0 and 20 respectively. Empty pages succeed. Invalid arguments and unreadable indexes exit 2 with a diagnostic on stderr.

Terminal output uses color by default. Use `--no-color` for plain text or `--json` for one JSON object. Run `tiny-browse --help` for usage.

## JavaScript API

```js
import browse, { events } from 'tiny-essentials/bin/browse';

events.once('complete', ({ operation }) => console.log(operation));
const page = browse('shuffleArray', { exact: true, group: 'basics', limit: 5, offset: 0 });
console.log(page.matches.map((entry) => entry.specifier));
```

The default and named `browse` exports are the same synchronous function. It returns the JSON report as an object and throws on failure. The [shared channel](./events.md) emits start, complete and failure for the API operation `browse` and the enclosing CLI operation `cli`.
