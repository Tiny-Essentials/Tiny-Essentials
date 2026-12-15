# AGENTS.md — test environment

Inherits the root [`AGENTS.md`](../AGENTS.md). This file only documents the test
environment: how to run it, how it is wired and what will silently break it.

## Project overview

- **Purpose:** test environment for `tiny-essentials`, a zero-dependency, multi-entrypoint ESM library (200+ subpaths).
- **Family:** Node.js **library** (primary) + **browser** modules exercised through a hand-rolled DOM shim.
- **Runtime:** Node.js `>= 20` (CI: 20, 22, 24) · npm.
- **Test runner:** none. The suite is plain ESM executed by `node`.

There is **no test framework**. No Vitest, no Jest, no Mocha, no `describe`/`it`.
Adding one is a design decision, not a refactor — see [Boundaries](#boundaries).

## Essential commands

| Task                                    | Command                                       |
| :-------------------------------------- | :-------------------------------------------- |
| Build (required first)                  | `npm run build`                               |
| Test (everything)                       | `npm test`                                    |
| Test (ESM suite only)                   | `npm run test:mjs`                            |
| Test (CJS smoke)                        | `npm run test:cjs`                            |
| Test (event types)                      | `npm run test:types:events`                   |
| Test (published types)                  | `npm run test:types`                          |
| Test (Babel smoke)                      | `npm run test:js`                             |
| Test a single suite                     | `npm run test:mjs -- <command>`               |
| List the commands                       | `grep -o 'test:mjs:[a-z:]*' package.json`     |
| Check `exports` map                     | `npm run check-exports`                       |
| Sync `exports` map                      | `npm run sync-exports`                        |
| Check source release tags               | `npm run check-since`                         |
| Check Markdown release lines separately | `npm run --silent check-since:docs -- --json` |
| Browser playground                      | `npm run dev`                                 |

`npm test` is `test:mjs && test:cjs && test:js && test:types && check-exports && check-since`.
It needs a `dist/` from `npm run build`; the suite imports from `dist/`, never
from `src/`.

`npm run test:types` checks [the package root](./fixtures/consumer.mts) and runs
the [consumer type tests](#consumer-type-tests) against the compiled declarations.

### Running one suite

`test/index.mjs` dispatches on `process.argv[2]`:

```bash
npm run test:mjs -- array        # or: npm run test:mjs:array
```

With no argument **every** suite runs. The `--` is required, otherwise npm eats
the flag. After `npm run build` generates `dist/api.json`, use `npm run test:mjs:browse`
to check `tiny-browse` searches, output modes and API events.
Use `npm run test:mjs:verifyhash` to run the CLI comparison suite.

## Test layout

```
test/
├── index.mjs                        # the runner: imports every suite, dispatches on argv[2]
├── index.cjs                        # CJS smoke test (requires dist/v1/index.cjs)
├── index.js                         # Babel/ESM smoke test (runs through @babel/register)
├── pinEnv.mjs                       # pins TZ/LANG — must stay the first import of index.mjs
├── registerWebTemplatesResolver.mjs # installs the `webTemplates` resolve hooks
├── webTemplatesResolver.mjs         # maps bare `webTemplates/...` to src/ or dist/
├── webTemplatesResolverLoader.mjs   # async flavour of the hook (Node 20.x)
├── package.json                     # deps for the playground only (jquery, marked)
├── libs/                            # one file per suite, default-exports an async function
│   ├── _helpers.mjs                 # TestRunner + colors. Use it.
│   ├── _dom.mjs                     # minimal DOM shim (no jsdom)
│   └── <Suite>.mjs
├── fileManager/                     # fixture-driven suite
├── html/                            # browser playground, served by `npm run dev`
└── errors/                          # static pages for the dev-server
```

A suite is a module whose **default export is an async function**. It returns
the number of failed checks (i.e. `return t.summary()`).

## The `webTemplates` resolver (read this before debugging a weird import error)

Four suites import code that lives in `src/v1/webTemplates/**`, whose third-party
dependencies (`multiformats`, `ag-psd`, `socket.io`, `sharp`, …) are installed
**next to each template**, not in the root `node_modules`. Without the resolver
they fail with `ERR_MODULE_NOT_FOUND`:

- `test/libs/MediaValidator.mjs`
- `test/libs/ProcessSolidFilters.mjs`
- `test/libs/TinyIPFSHasher.mjs`
- `test/libs/TinySocketStream.mjs`

This is why every `test:mjs*` script passes
`--import ./test/registerWebTemplatesResolver.mjs`. If you add a script that runs
`test/index.mjs`, copy the flag from a neighbour — `node test/index.mjs` alone is
not equivalent and will fail on those four suites.

## Adding a suite

1. Create `test/libs/MyThing.mjs`:

   ```js
   import MyThing from '../../dist/v1/libs/path/MyThing.mjs';
   import { TestRunner } from './_helpers.mjs';

   const testMyThing = async () => {
     const t = new TestRunner('MyThing');
     t.equal(new MyThing().answer, 42, 'answers the ultimate question');
     return t.summary();
   };

   export default testMyThing;
   ```

2. Register it in the `suites` object of [`test/index.mjs`](./index.mjs).
3. Add a `test:mjs:<name>` script to `package.json` (one line, copy a neighbour
   and keep the `--import ./test/registerWebTemplatesResolver.mjs` flag).
4. Add [consumer type tests](#consumer-type-tests) for the public contract.
5. Run `npm run build`, `npm run test:types` and `npm run test:mjs -- <name>`.

Step 3 is not optional: `npm test` runs the whole file, but the per-suite
scripts are how a contributor runs one thing without waiting for 62 suites.

## Consumer type tests

When adding or expanding a suite for a public API, test its types as well as its
runtime behavior. For a types-only module, a compile-only fixture is the suite.

1. Add a `.mts` fixture in [types](./types/) for Node and browser declarations or
   [types/worker](./types/worker/) for worker globals. The projects discover files
   directly in those directories. Keep DOM and WebWorker libraries separate.
2. Import compiled entry points from `dist/`. Exercise the real consumer surface
   without executing the fixture. Use `declare const` for environment-dependent objects.
3. Check valid inputs, inferred return types, generics and callback payloads. Put
   `// @ts-expect-error` with a reason immediately above each invalid call. Include
   a wrong operation on an inferred value so a regression to `any` fails the test.
   Keep strict mode and declaration checking enabled.
4. For event emitters, extend [EventEmitter.mts](./types/EventEmitter.mts) or its
   [worker counterpart](./types/worker/EventEmitter.mts). Check every named event
   against the listener keys and test inherited, custom and invalid payloads on
   real class types. Test dynamic routes separately. For autocomplete changes,
   also inspect editor or language service suggestions on source and built types.
5. Run `npm run build && npm run test:types`, then `npm test`. New projects must
   be wired into `test:types`. Compile-only fixtures do not use the runtime runner.

## Rules

- **Never import from `src/`.** Import from `dist/`. The only exceptions are
  `test/index.mjs` (which loads `TinyPkgExportValidator` from `src/`) and the
  `webTemplates` resolver.
- **Always `return t.summary()`.** `TestRunner.summary()` is what sets
  `process.exitCode = 1` on failure. A suite that forgets it can never fail.
- **Never use `console.assert`.** It prints to stderr and exits `0`. Use
  `t.ok()`, `t.equal()`, `t.deepEqual()`, `t.match()`, `t.throws()`.
- **Never call `process.exit()`** inside a suite. Throw, or return a non-zero
  count. `test/index.mjs` owns the exit code.
- **A suite that throws is caught** by `execCommandTester({ continueOnError: true })`
  and reported as `[FAILED] <name>`. It no longer aborts the remaining suites.
- **No network.** The suite must pass offline. `TZ` and `LANG` are pinned to
  `UTC`/`C` by [`test/pinEnv.mjs`](./pinEnv.mjs), which **must stay the first
  import** of `test/index.mjs` — ES imports are hoisted, so an inline
  `process.env.TZ = 'UTC'` in `index.mjs` would run after every module was
  already evaluated and would be dead code.
- **No new dependency** without a very good reason: the whole point of
  `_dom.mjs` is that the package has zero runtime dependencies and the test
  tree follows.

## Known gaps

These are real and currently accepted. Do not assume they are covered.

| Gap                                                                | Consequence                                                                                           |
| :----------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| No coverage tooling                                                | Nothing measures which of the 200+ entrypoints are untested.                                          |
| No CI step for `test/html/`                                        | The browser playground is manual (`npm run dev`).                                                     |
| `test/index.cjs` and `test/index.js` only `console.log` the module | They prove the bundle _loads_, not that it works.                                                     |
| No `test:watch`                                                    | Re-run the single suite instead.                                                                      |
| `test/libs/MediaValidator.mjs` is not a suite                      | It is a manual CLI: `npm run test:mediavalidator <type> <file>`. It is not registered in `index.mjs`. |
| `test/package.json` is a second install                            | `npm run dev` needs `npm --prefix test install` for `jquery`/`marked`. CI never runs it.              |

## Boundaries

- **Do not** edit `dist/` to make a test pass. Rebuild.
- **Do not** add a `test.only` equivalent: there is none, and a commented-out
  suite is a deleted suite.
- **Do not** make `summary()` throw. It is called in a `finally`-ish position and
  must stay total.
- **Do not** silence a failing suite by removing it from `test/index.mjs`. If it
  is flaky, fix it or open an issue and mark it in the table above.

## Verification before finishing

```bash
npm run build
npm test
```

Both must be green. `npm test` alone is not enough: it does not build, and a
stale `dist/` will happily test yesterday's code.

## Scheduled maintenance reports

Follow the [root review procedure](../AGENTS.md#scheduled-maintenance-reviews).
Explain the pending work and obtain explicit user approval before starting research,
running review commands or writing reports. Keep external research separate from the offline suite.

- **HtmlEscape** — Review the [plugin](../src/v1/libs/text/TinyProcessTextFilter/plugins/HtmlEscape.mjs)
  and [browser safety checks](./html/text/TinyProcessTextFilter/htmlSafety.mjs) against
  current [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html).
  Build, run `npm run test:mjs:processtextfilter` and exercise the browser checks.
  Document any gaps in encoding, selective policies and restoration. Use the
  [earlier assessment](./reports/HtmlEscape.md) as a reference.
- **Unicode Emoji** — Compare the version in the [generated header](../src/v1/regexp/_/emoji.mjs)
  and local fixture with the latest stable release listed by [Unicode](https://www.unicode.org/emoji/charts/).
  Record both versions and whether an upgrade is needed. Follow the regression instructions
  below when performing an upgrade.

Write each report only once its review is complete. Include the project version, date,
sources, checks performed, results and recommended actions. If blocked, describe the
blocker to the user and leave the report absent so another agent can retry.

## Unicode emoji regression tests

Run `npm run build && npm run test:mjs:emoji`. The suite reads the unmodified
[Unicode Emoji 17.0 test file](https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt)
from `test/fixtures/unicode/` offline. See [Unicode License](../src/v1/regexp/_/Unicode-LICENSE.txt).
The SHA-256 digest, qualification totals and literal lookup are independent of
the generated expressions. Keep the fixture unchanged when refactoring the parser.

For a Unicode upgrade, obtain the new official file, review the version, digest and
status totals, then update the fixture, generator and test expectations together.
Run `node build/emoji.mjs test/fixtures/unicode/emoji-test-17.0.txt` with the relevant
filename before rebuilding. Never derive expected entries from the generated regex.

The Emoji suite also pins a SHA-256 digest per list over the JSON serialization of
its compiled length groups. When the generator or Unicode data changes intentionally,
review the changed patterns and compare membership against the official fixture
before updating the affected digests in `test/libs/Emoji.mjs`.

The search suite derives expected catalog records, aliases and category paths
from the pinned fixture. Compare complete records, order and page metadata.
For typo checks, an independent exact filter isolates each intended sequence.
The unrestricted name and category checks verify the full result sets. Keep
temporary translations inside `try`/`finally` and restore the original catalog.
