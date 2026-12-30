# TinySmartScroller audit

Tiny Essentials 1.31.0 · revision `0c5755ea` · 2026-12-29 · Node.js 24.17.0 · Linux

**Verdict.** Corrections are needed. A content update can pull the reader back to the bottom during the debounce interval. Prepending content can displace the visible row. Destruction inside a boundary listener causes an uncaught exception.

## Scope and evidence

The working tree was clean at the start. The review covered the [default export](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs), [guide](../../../docs/v1/libs/html/scroll/TinySmartScroller.md), [Node fixtures](../../libs/TinySmartScroller.mjs), [browser example](../../html/html/scroll/TinySmartScroller/app.js) and [consumer types](../../types/TinyScrollbar.mts). Expected behavior includes position tracking, boundary events, layout compensation, filtering, automatic following, TinyScrollbar integration and resource cleanup.

- `npm run build` succeeded. `npm run test:mjs:smartscroller` passed **37/37** checks. `npm test` passed independently.
- A fresh `NODE_V8_COVERAGE` directory recorded **35/64** function records with a positive outer range count in `dist/v1/libs/html/scroll/TinySmartScroller.mjs`. This includes initialization and anonymous functions. The focused suite did not execute `calculateScrollSize` or `_listenLoadEvents`. This metric does not measure branch coverage.
- Independent browser probes ran against source ESM in headless Chromium 160.0.8195.19. The compiled ESM and CommonJS versions agreed on the initial-state defect with the same simulated dimensions.

## Browser fixture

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

## Findings

### High priority — new content overrides a recent manual scroll

With `debounceTime: 200`, wait 380 ms at the initial bottom of 400 px. Set `scrollTop = 100`, wait 60 ms, verify 100 px and append one copy of the first row. After 340 ms, **scrollTop was 450 px instead of 100 px**. The user was pulled to the new bottom.

The [scroll handler](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L233-L237) defers updating [the pause flag](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L523) while [layout correction](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L625-L629) still sees the previous bottom state. Update the follow decision immediately on scrolling. Debounce the expensive notifications independently. Exercise both native and shared scrollbar routes with a mutation inside the delay.

### High priority — prepending shifts the reading position

With `debounceTime: 5`, wait 150 ms, scroll to 200 px and wait 120 ms. Save `panel.children[4]` and prepend a 50 px clone of the first row. After 150 ms, the saved row's top moved from **0 to 50 px**. Preserving its position required a scroll offset of 250 px. The actual offset remained 200 px.

[Both scrollHeight reads](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L552-L562) occur after the mutation, with no layout change between them. The [mutation callback](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L657-L681) also calls `_fixScroll()` without changed elements. Track a stable visible anchor and its prior offset. Test prepending, appending, simultaneous resizes and browser anchoring separately to avoid double compensation.

### High priority — teardown can throw or leave callbacks active

- Register `scroller.once('onScrollBoundary', () => scroller.destroy())` with `observeMutations: false` and `debounceTime: 5`. Moving to 80 px raised an uncaught destroyed-instance error. [Dispatch](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L527-L535) calls the guarded `isScrollPaused()` after invoking user code. Stop dispatch when a listener destroys the instance.
- Append a video, allow mutation delivery, count calls to `_scrollDataUpdater`, destroy the scroller and dispatch a synthetic `load` on the video. **One additional scan** ran after disposal. The [anonymous load listener](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L744-L760) runs the scan before checking disposal. [Cleanup](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L1106-L1143) has no corresponding removal. Use abortable listeners, release removed nodes and guard before any scan. This test demonstrates retained behavior, not a heap measurement.

### Medium priority — stale initial state and lost visibility transitions

With `autoScrollBottom: false`, `observeMutations: false` and a 10 ms debounce, the initial top flags were both false and the bottom offset was 0. The fixture starts at the top, 400 px from the bottom. Moving to 200 px correctly updated the distance to 200. The first row changed from visible to hidden, yet the boundary payload showed `{ oldIsVisible: false, isVisible: false }`.

The [constructor](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L233-L249) initializes only the visibility cache. The scroll handler updates that cache immediately, then [the debounced pass](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L463-L490) overwrites the previous snapshot. Initialize measurements without emitting constructor events and preserve the previous published visibility until the next notification.

### Medium priority — observer settings diverge from active observation

With `querySelector: '.keep'` and automatic following disabled, give only the first row that class. A nonmatching fourth row still had a measured height of 50 px. The element count was 10. [Initial resize observation](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L244-L247) and [new direct children](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L665-L679) bypass the selector.

After initial observer delivery, count calls to `_fixScroll` for isolated attribute changes with 70 ms between checks.

| Action                                                |                     Expected calls | Observed |
| ----------------------------------------------------- | ---------------------------------: | -------: |
| Add `title` to the filter, then change the title      |                                  1 |        0 |
| Remove `class` from the filter, then change the class |                                  0 |        1 |
| Set `data-read` under the default `data-*` entry      | 1 if wildcard matching is intended |        0 |

The [filter methods](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L376-L426) change a Set. The [observer configuration](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L684-L691) takes one snapshot at installation. Reapply settings after mutations to that Set. Implement prefix matching explicitly or document exact attribute names. Align resize tracking and counts with the selector contract.

### Medium priority — invalid size results pass validation

With a visible matching row, register `onSize(() => ({ height: 'broken', width: 0 }))` and call `_fixScroll([row])` with automatic following disabled. No exception was raised despite the guide's validation guarantee. The [checks](../../../src/v1/libs/html/scroll/TinySmartScroller.mjs#L582-L597) require a non-number to also compare below zero. Validate each dimension with `Number.isFinite` and allow signed deltas for shrinking content. The direct method call isolates validation from scheduling.

## Passing behavior and limits

A shared TinyScrollbar delivered one boundary update per movement through mount, unmount, remount and final scrollbar disposal, **4/4** in total. [TinyAfterScrollWatcher](./TinyAfterScrollWatcher.md) received one scroll and one stop per movement. The focused suite also passed drag suspension and release checks.

No production files were changed. Browser results cover an element on desktop Chromium. The viewport, cross-frame targets, native touch gestures, Firefox and Safari were not exercised in this audit. The layout probes describe the specified fixture and timing, not every rendering engine.
