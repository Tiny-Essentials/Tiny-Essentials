# Functional audit of six module groups

**Fix file loss, blank PSD output and premature timeouts first.** All 172 registered focused checks passed. Independent tests reproduced failures in five groups. The CID generator passed its byte-level contract.

| Report                                        |  Registered checks | Main result                                         |
| --------------------------------------------- | -----------------: | --------------------------------------------------- |
| [TinyFS](TinyFS.md)                           |              30/30 | Two operations silently removed a file              |
| [ProcessSolidFilters](ProcessSolidFilters.md) |              13/13 | Two opaque pixels produced zero claimed pixels      |
| [TinyMediaLoader](TinyMediaLoader.md)         |            112/112 | Default timeout interrupted all three browser loads |
| [MediaValidator](MediaValidator.md)           |             Manual | Truncated image and invalid durations accepted      |
| [Vite plugins](VitePlugins.md)                | No dedicated suite | Successful builds can lack required artifacts       |
| [IPFSHasher](IPFSHasher.md)                   |              17/17 | Eight independent digest comparisons passed         |

## Shared baseline and method

On 2026-12-23 the checkout was clean at `daf54b75`, version 1.30.16, Linux, Node v24.17.0. The audit covered 31 JavaScript implementation files, their available guides and the [test runner](../../index.mjs). Only reports and release notes changed.

- `npm run build` passed. The build indexed 232 entrypoints and 145 guides.
- `npm test` initially reported ten command failures in the restricted environment, including `spawnSync git EPERM` and empty CLI output. The complete retry outside that environment exited 0, including consumer types, exports and release tags. No code changed between runs.
- Each registered group ran separately with `NODE_V8_COVERAGE=$(mktemp -d) npm run test:mjs -- <name>`. Counts below use functions whose first V8 range ran at least once divided by all recorded functions in the matching compiled ESM file, excluding the script wrapper. This includes callbacks and initializers. Lazy compilation can change denominators. Unloaded files have no denominator. These metrics exclude independent probes unless explicitly labeled and do not measure branches.
- CommonJS smoke imports with the [template resolver](../../registerWebTemplatesResolver.mjs) succeeded for 30/31 compiled counterparts. The PSD Node adapter lacked a native binding. Behavioral tests used ESM unless specified.
- Browser probes used esbuild with compiled modules, Playwright and Chromium 160.0.8195.19 in a disposable context. The sandbox blocked launch, so the retry ran outside it with requests intercepted locally at `https://audit.test/`. Fixtures were a red 3×2 RGB Sharp PNG, one second each of FFmpeg sine WAV and 64×48 solid-color WebM, and a generated PSD. Temporary scripts and fixtures stayed outside the repository. No external services were used.
- No runs on Node 20/22, Firefox, Safari, mobile devices or production hosting. The reports distinguish runtime results, source observations and contract questions. A pass covers the stated inputs only.

## Recommended regression order

1. Add preservation assertions before changing OPFS operations. Verify bytes after failed operations and equivalent paths.
2. Add real PSD pixels and delayed network responses to CI. Keep the lightweight simulated tests for isolated logic.
3. Exercise request isolation, decoder failures and missing build outputs. Ensure the test commands themselves fail on unexpected results.
