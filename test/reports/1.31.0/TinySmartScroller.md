# TinySmartScroller correction report

Tiny Essentials 1.31.0 · revision `fdff63a4` · 2026-12-30 · Node.js 24.17.0 · Linux

**Verdict.** All 6 original finding groups passed their regression checks. The verification started from a clean working tree. This update changes the report only.

## Verification

- `npm run build` passed. The [focused suite](../../libs/TinySmartScroller.mjs) passed **215/215** checks with `npm run test:mjs:smartscroller`.
- `npm test` passed separately, including the consumer type checks.
- A fresh `NODE_V8_COVERAGE` directory for the focused command recorded **64/81** functions with a positive outer range count in `dist/v1/libs/html/scroll/TinySmartScroller.mjs`. The denominator includes initialization and anonymous functions. Branch coverage was not measured. The focused run left 17 records uncalled, including visibility and boundary getters and the scrollbar-layer exclusion callback.

## Retest of the six original findings

| Case                         | Original failure                                                    | Result at `fdff63a4`                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Append during debounce       | The panel jumped to 450 px.                                         | Starting at the bottom required `initialPosition: 'bottom'` in this replay. With a 200 ms debounce, scrolling from 400 to 100 px and appending after 60 ms left the reader at **100 px**. |
| Prepend                      | A saved row moved down 50 px.                                       | The offset advanced from 200 to 250 px. The row stayed at **0 px** relative to the viewport.                                                                                              |
| Teardown                     | A boundary callback threw and detached media still triggered scans. | Destroying inside the listener produced **0 errors**. A video load after disposal triggered **0 scans**.                                                                                  |
| Initial state and visibility | Wrong flags, distance and previous visibility.                      | Both top flags were true, the bottom distance was 400 px and the first row transitioned from visible to hidden at 200 px.                                                                 |
| Observation                  | Excluded rows were measured and live filters had no effect.         | One match, no measurement for the excluded row. Adding `title`, removing `class` and changing `data-read` triggered **1, 0, 1** corrections respectively.                                 |
| Size validation              | A string height passed validation.                                  | The malformed height raised a `TypeError`. The focused suite also accepts finite negative deltas.                                                                                         |

## Additional regression evidence

The browser probes below used source ESM in headless Chromium 160.0.8195.19. They ran separately from the Node checks. The geometry matrices used temporary fixtures. The [playground checks](../../html/html/scroll/TinySmartScroller/suite.js) are available through **Run checks** in the [browser playground](../../html/html/scroll/TinySmartScroller/index.html).

| Probe                        | Result                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial position             | Compiled ESM and CommonJS both opened a 500 px feed with a 100 px viewport at 0 px by default, 400 px for `bottom` and 125 px for `preserve` given a 125 px starting offset. The focused suite covers delayed content and both values of `autoScrollBottom`.                                               |
| Image without reserved space | **96/96** expected offsets after decoding a 120 px image. Four insertion points × three reading positions × two native anchoring settings × two scrollbar routes × two height-filter settings.                                                                                                             |
| Nested content               | **96/96** expected offsets with a fixed-height parent. Six size changes × four element types (`iframe`, `video`, `canvas`, `div`) × two native anchoring settings × two scrollbar routes. These probes changed CSS heights. Video metadata delivery was simulated in Node.                                 |
| Repeated resize              | **16/16** runs ended with zero drift after 24 changes. Quarter-pixel steps showed at most 0.5 px transient error. Two-pixel steps under CSS smooth scrolling showed zero drift. Both directions and scrollbar routes ran with native anchoring off and position-only mode on, then with the opposite pair. |
| Pointer anchoring            | **8/8** combinations of mouse or emulated touch, selector on or off and native or TinyScrollbar. A button growing from 20 to 160 px and shrinking back kept its center at the input coordinate of 165 px. Swipes released the selection.                                                                   |
| Shared transport             | **4/4** movements each produced one boundary update and one watcher scroll/stop pair across mounted, unmounted, remounted and disposed scrollbar states.                                                                                                                                                   |
| Playground                   | **18/18** embedded checks passed. Separate interaction checks covered remounts, filtering, message edits, reset, timer cancellation, the 100-entry limits and mobile expansion. The page fit widths from 320 to 1360 px in six sampled layouts.                                                            |

The [current guide](../../../docs/v1/libs/html/scroll/TinySmartScroller.md) distinguishes startup position, bottom following and subsequent layout correction. The default is now the top. The original debounce reproduction below assumed a bottom start.

**Limits.** Physical touch devices, Firefox, Safari, real video decoding and cross-frame navigation remain unverified in this retest. The measured drift bound applies to these fixtures only.

## Historical audit · 2026-12-29

<details>
<summary>Original evidence and reproductions at revision <code>0c5755ea</code></summary>

The following findings, recommendations and test counts describe the earlier revision. Line references point to that snapshot.

Tiny Essentials 1.31.0 · revision `0c5755ea` · 2026-12-29 · Node.js 24.17.0 · Linux

**Original verdict.** Corrections were needed. A content update can pull the reader back to the bottom during the debounce interval. Prepending content can displace the visible row. Destruction inside a boundary listener causes an uncaught exception.

### Scope and evidence

The working tree was clean at the start. The review covered the [default export](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs), [guide](../../../docs/v1/libs/html/scroll/TinySmartScroller.md), [Node fixtures](../../libs/TinySmartScroller.mjs), [browser example](../../html/html/scroll/TinySmartScroller/app.js) and [consumer types](../../types/TinyScrollbar.mts). Expected behavior includes position tracking, boundary events, layout compensation, filtering, automatic following, TinyScrollbar integration and resource cleanup.

- `npm run build` succeeded. `npm run test:mjs:smartscroller` passed **37/37** checks. `npm test` passed independently.
- A fresh `NODE_V8_COVERAGE` directory recorded **35/64** function records with a positive outer range count in `dist/v1/libs/html/scroll/TinySmartScroller.mjs`. This includes initialization and anonymous functions. The focused suite did not execute `calculateScrollSize` or `_listenLoadEvents`. This metric does not measure branch coverage.
- Independent browser probes ran against source ESM in headless Chromium 160.0.8195.19. The compiled ESM and CommonJS versions agreed on the initial-state defect with the same simulated dimensions.

### Browser fixture

Use a fresh element for each case. Disabling native anchoring separates the library's behavior from automatic browser compensation. Wait for observers and debounced events to settle between operations unless testing their timing directly.

```js
function fixture() {
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;top:0;left:0;overflow:auto;overflow-anchor:none;height:100px;width:250px';
  for (let i = 0; i < 10; i++) {
    const row = document.createElement('div');
    row.style.height = '50px';
    panel.append(row);
  }
  document.body.append(panel);
  return panel;
}
```

### Findings

#### High priority — new content overrides a recent manual scroll

With `debounceTime: 200`, wait 380 ms at the initial bottom of 400 px. Set `scrollTop = 100`, wait 60 ms, verify 100 px and append one copy of the first row. After 340 ms, **scrollTop was 450 px instead of 100 px**. The user was pulled to the new bottom.

The [scroll handler](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L233-L237) defers updating [the pause flag](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L523) while [layout correction](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L625-L629) still sees the previous bottom state. Update the follow decision immediately on scrolling. Debounce the expensive notifications independently. Exercise both native and shared scrollbar routes with a mutation inside the delay.

#### High priority — prepending shifts the reading position

With `debounceTime: 5`, wait 150 ms, scroll to 200 px and wait 120 ms. Save `panel.children[4]` and prepend a 50 px clone of the first row. After 150 ms, the saved row's top moved from **0 to 50 px**. Preserving its position required a scroll offset of 250 px. The actual offset remained 200 px.

[Both scrollHeight reads](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L552-L562) occur after the mutation, with no layout change between them. The [mutation callback](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L657-L681) also calls `_fixScroll()` without changed elements. Track a stable visible anchor and its prior offset. Test prepending, appending, simultaneous resizes and browser anchoring separately to avoid double compensation.

#### High priority — teardown can throw or leave callbacks active

- Register `scroller.once('onScrollBoundary', () => scroller.destroy())` with `observeMutations: false` and `debounceTime: 5`. Moving to 80 px raised an uncaught destroyed-instance error. [Dispatch](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L527-L535) calls the guarded `isScrollPaused()` after invoking user code. Stop dispatch when a listener destroys the instance.
- Append a video, allow mutation delivery, count calls to `_scrollDataUpdater`, destroy the scroller and dispatch a synthetic `load` on the video. **One additional scan** ran after disposal. The [anonymous load listener](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L744-L760) runs the scan before checking disposal. [Cleanup](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L1106-L1143) has no corresponding removal. Use abortable listeners, release removed nodes and guard before any scan. This test demonstrates retained behavior, not a heap measurement.

#### Medium priority — stale initial state and lost visibility transitions

With `autoScrollBottom: false`, `observeMutations: false` and a 10 ms debounce, the initial top flags were both false and the bottom offset was 0. The fixture starts at the top, 400 px from the bottom. Moving to 200 px correctly updated the distance to 200. The first row changed from visible to hidden, yet the boundary payload showed `{ oldIsVisible: false, isVisible: false }`.

The [constructor](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L233-L249) initializes only the visibility cache. The scroll handler updates that cache immediately, then [the debounced pass](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L463-L490) overwrites the previous snapshot. Initialize measurements without emitting constructor events and preserve the previous published visibility until the next notification.

#### Medium priority — observer settings diverge from active observation

With `querySelector: '.keep'` and automatic following disabled, give only the first row that class. A nonmatching fourth row still had a measured height of 50 px. The element count was 10. [Initial resize observation](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L244-L247) and [new direct children](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L665-L679) bypass the selector.

After initial observer delivery, count calls to `_fixScroll` for isolated attribute changes with 70 ms between checks.

| Action                                                |                     Expected calls | Observed |
| ----------------------------------------------------- | ---------------------------------: | -------: |
| Add `title` to the filter, then change the title      |                                  1 |        0 |
| Remove `class` from the filter, then change the class |                                  0 |        1 |
| Set `data-read` under the default `data-*` entry      | 1 if wildcard matching is intended |        0 |

The [filter methods](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L376-L426) change a Set. The [observer configuration](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L684-L691) takes one snapshot at installation. Reapply settings after mutations to that Set. Implement prefix matching explicitly or document exact attribute names. Align resize tracking and counts with the selector contract.

#### Medium priority — invalid size results pass validation

With a visible matching row, register `onSize(() => ({ height: 'broken', width: 0 }))` and call `_fixScroll([row])` with automatic following disabled. No exception was raised despite the guide's validation guarantee. The [checks](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinySmartScroller.mjs#L582-L597) require a non-number to also compare below zero. Validate each dimension with `Number.isFinite` and allow signed deltas for shrinking content. The direct method call isolates validation from scheduling.

### Passing behavior and limits

A shared TinyScrollbar delivered one boundary update per movement through mount, unmount, remount and final scrollbar disposal, **4/4** in total. [TinyAfterScrollWatcher](./TinyAfterScrollWatcher.md) received one scroll and one stop per movement. The focused suite also passed drag suspension and release checks.

No production files were changed. Browser results cover an element on desktop Chromium. The viewport, cross-frame targets, native touch gestures, Firefox and Safari were not exercised in this audit. The layout probes describe the specified fixture and timing, not every rendering engine.

</details>
