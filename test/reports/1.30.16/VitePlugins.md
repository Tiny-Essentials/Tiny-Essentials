# Vite 7.3 plugins

**High priority. A successful build can omit required files.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [baseline](FunctionalAudit.md), [PWA guide](../../../docs/v1/webTemplates/vite/7.3/plugins/TinyVitePwaPlugin.md) and [GitHub Pages guide](../../../docs/v1/webTemplates/vite/7.3/plugins/githubUtils.md).

There is no dedicated registered suite. A temporary Node integration script using the template resolver and Vite 7.3.8 exercised 15/19 recorded functions in [TinyVitePwaPlugin](../../../src/v1/webTemplates/vite/7.3/plugins/TinyVitePwaPlugin.mjs) and 3/3 in [githubUtils](../../../src/v1/webTemplates/vite/7.3/plugins/githubUtils.mjs). These are probe counts.

## Reproduction

Create a temporary app directory with index.html containing an empty head and two scripts sw.js and ww.js logging 1 and 2 respectively. Call Vite build with configFile false, root set to the absolute app path, base `/demo/`, default relative outDir and both plugins. Use CopyIndexToGithub404() and these PWA options.

```js
const options = {
  manifest: { name: 'app' },
  manifestPath: '/manifest.json',
  srcDir: '.',
  filename: 'sw.js',
  webWorkers: [{ entry: '.', filename: 'ww.js' }],
};
```

| Scenario                                                              | Observed                                                                                                                   | Expected and recommended change                                                         |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Working directory equals app                                          | All five files appeared together, including 404.html                                                                       | Keep as control                                                                         |
| Working directory is the parent                                       | app/dist contained only index.html and manifest.json. The parent's dist contained sw.js and ww.js. No 404.html in app/dist | Resolve relative outDir against Vite root in both plugins and pass root to inner builds |
| Replace filename with missing.js                                      | Error logged, outer build resolved and no missing.js appeared                                                              | Propagate required bundle failures to CI. Repeat for missing worker entries             |
| Deploy under /demo/                                                   | Injected URLs began with /manifest.json and /sw.js plus version queries                                                    | Respect base for subdirectory hosting or document an explicit origin-root requirement   |
| Call handleHotUpdate with absolute ww.js path and a recording ws.send | Received pwa:sw-updated                                                                                                    | Match explicit workers before the broad source directory test and use path boundaries   |

In a separate HTML module, log both `window.__TINY_PWA_MANIFEST__` and bare `__TINY_PWA_MANIFEST__`. The emitted code preserved the window lookup and substituted the bare identifier with the manifest object. The guide promises a window property. Document compile-time replacement or initialize the property explicitly.

Development middleware, live browser registration, offline updates, HTTPS, GitHub hosting and worker dependency hot reload were not exercised. The event check called the hook directly.
