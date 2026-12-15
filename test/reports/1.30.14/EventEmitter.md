# EventEmitter declaration audit

Tiny Essentials 1.30.14 · 2026-12-15 · base revision `7201d144` with local fixes · Node.js 24.17.0 · TypeScript 7.0.2

The strict type fixtures passed for both exported helpers and all **19 direct
consumer modules** identified by `rg -l 'jsdoc/EventEmitter' src/v1`. The working
tree already included the TinyDebugger autocomplete change and root type fixture
when the audit began. The shared [definitions](../../../src/v1/jsdoc/EventEmitter.mjs)
did not require changes.

## Evidence

- [Node and browser checks](../../types/EventEmitter.mts) exercise the 12 typed
  event methods, chaining, symbol keys, constructor arguments, static properties,
  nominal base compatibility and real consumer calls.
- [Worker checks](../../types/worker/EventEmitter.mts) compile the two engines with
  WebWorker globals separately from DOM declarations. Across both fixtures, 35
  negative examples must produce diagnostics. An unused `@ts-expect-error` fails
  the build. The fixtures do not run JavaScript.
- The TypeScript language service returned **353/353** expected suggestions on
  source and **353/353** on built declarations. A temporary LSP probe requested
  completions inside empty string arguments of `on` and `emit` for 18 consumers
  with 178 named events. The Web Worker engine's three local events apply to
  `on` only because its public `emit` posts messages. Iframe routes and push
  topics are dynamic and were checked by signature. This probe measured the
  presence of declared names, not completion ranking or every editor version.
- Temporary external `.mts` and `.cts` consumers compiled both
  `tiny-essentials/jsdoc/EventEmitter` and its `.js` alias with strict NodeNext
  resolution. ESM and CommonJS loaded both paths with no runtime exports, as
  expected for type aliases. Runtime function coverage is inapplicable.

## Failures reproduced and fixed

| Probe                                                            | Previous behavior                            | Correction                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------- |
| Import the Socket.IO stream client declarations                  | Seven quoted keys contained JSDoc asterisks  | Computed literal keys preserve valid declarations                           |
| Read `data.missing` in a cache set listener for `{id: number}`   | The value type widened to `any`              | Forward the cache generic through the emitter constructor                   |
| Read `event.missing` in a `win:ready` listener                   | A generic string index obscured MessageEvent | Use a specific template index alongside the open index                      |
| Call `player.emit('trackChange', 'wrong')`                       | An inherited overload accepted a string      | Carry subclass keys through the debugger and plugin base types              |
| Compile the service worker without internal ambient declarations | SyncEvent was unresolved                     | Describe the native event using ExtendableEvent and the two sync properties |

The registration failure listener now accepts unknown input before narrowing it.
This audit does not establish which events are dispatched at runtime or validate
the contents of third-party messages.

## Reproduction

Build before running either type project. An early worker check ran before the
build copied the worker declarations and failed to resolve the modules. A retry
after the completed build passed.

- `npm run build` passed.
- `npm run test:types:events` passed in both strict projects.
- `npm run test:types` passed including the root fixture.
- `npm run --silent check-exports -- --cwd . --json` passed all 1,269 checks.
- `npm test` passed, including the compiled consumer fixtures and repository checks.

Keep the type fixtures in sync with new consumers, including examples of both
accepted and rejected calls. See the [test guide](../../AGENTS.md#consumer-type-tests).
