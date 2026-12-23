# ProcessSolidFilters

**Critical rendering failure with real PSD data.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [baseline](FunctionalAudit.md) and [guide](../../../docs/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters.md).

`npm run test:mjs -- processSolidFilters` passed 13/13. The [suite](../../libs/ProcessSolidFilters.mjs) uses fake canvases and a supplied parser. V8 recorded 18/26 functions in the template. The adapters were absent from that run.

## Independent reproduction

Use ag-psd `writePsd` with width 2, height 1 and two children named X. Give each an opaque 1×1 canvas, top 0, left 0 and 1 respectively and opacity 1. Wrap the bytes in a Blob. Use a single filter with id x and default color `#000`.

1. In [Browser](../../../src/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters/Browser.mjs), use `matches: /X/` and `color: '#fff'`. Both vectors matched x. Expected opacity 1 and two white pixels. Both vectors reported 0.00392156862745098, with `stats.x = 0` and `stats.unclaimed = 2`. The [template](../../../src/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters/Template.mjs#L390) divides an already normalized opacity by 255. The largest possible alpha then equals 1 and fails the strict threshold. Consume normalized values directly and test opaque, partial and transparent layers.
2. In [FileInput](../../../src/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters/FileInput.mjs), use `matches: /X/g` and `color: '#xyz'`. The promised invalid-color error never occurred. The vectors were x and unfiltered despite identical names. Validate the entire three- or six-digit hex string before parsing. Isolate RegExp state per layer because repeated test calls advance lastIndex. Recheck these two issues independently in regression tests.

The [Node adapter](../../../src/v1/webTemplates/ag-psd/31.0/ProcessSolidFilters/Node.mjs) could not load the local canvas binding `../build/Release/canvas.node`. This is an environment limitation. Verify it in a native canvas installation. Browser URL fetch, actual input selection, deep folder policies, masks and blend fidelity remain unverified.
