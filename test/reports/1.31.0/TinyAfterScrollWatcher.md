# TinyAfterScrollWatcher correction report

Tiny Essentials 1.31.0 · revision `fdff63a4` · 2026-12-30 · Node.js 24.17.0 · Linux

**Verdict.** All 4 original finding groups passed their regression checks. The verification started from a clean working tree. This update changes the report only.

## Verification

- `npm run build` passed. The [focused suite](../../libs/TinyAfterScrollWatcher.mjs) passed **66/66** checks with `npm run test:mjs:afterscrollwatcher`.
- `npm test` passed separately, including the consumer type checks.
- A fresh `NODE_V8_COVERAGE` directory for the focused command recorded **22/23** functions with a positive outer range count in `dist/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs`. The denominator includes initialization and anonymous functions. Branch coverage was not measured. The one uncalled record was the asynchronous fallback that rethrows a listener error when the host lacks error reporting.

## Retest of the four original findings

| Case                   | Original failure                        | Result at `fdff63a4`                                                                                                                                                                                                                 |
| ---------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared native callback | Destroying A removed B’s listener.      | In compiled ESM and CommonJS, one event after destroying A produced **2 calls** with B and a separate native registration still active. The focused suite also exercises `offScroll()` independently.                                |
| Throwing listener      | Both counters stayed at zero.           | In Chromium, the sibling and the second watcher each ran **once**. The host received the deliberate `callback sentinel` exception exactly once. This was the expected error signal.                                                  |
| Constructor delay      | Positional and object forms disagreed.  | Both compiled formats rejected **12/12** invalid inputs each with `TypeError`. The six values were `0`, `-1`, `NaN`, `Infinity`, `'12'` and `null`, each supplied both ways. The focused tests verify rejection before subscription. |
| Reentrant queue        | The next callback ran in the old batch. | Both compiled formats produced `stop, new, old, stop, next` using a 15 ms delay. The focused suite also confirms that a self-registering callback executes once in its current batch.                                                |

## Integration and limits

The independent Node probes used an EventTarget-based element and the compiled ESM and CommonJS exports. In headless Chromium 160.0.8195.19, four movements through mount, unmount, remount and disposal of a shared TinyScrollbar yielded **4 scroll callbacks, 4 stops and 4 corresponding [TinySmartScroller](./TinySmartScroller.md) boundary notifications**. Each movement was separated by 150 ms with a 30 ms inactivity delay. The error isolation probe used two watchers, a 20 ms delay and a 25 px scroll.

The [current guide](../../../docs/v1/libs/html/scroll/TinyAfterScrollWatcher.md) and [consumer types](../../types/TinyScrollbar.mts) cover the public interface. Physical touch devices, background timer throttling, cross-frame windows, Firefox and Safari were outside this retest.

## Historical audit · 2026-12-29

<details>
<summary>Original evidence and reproductions at revision <code>0c5755ea</code></summary>

The following findings, recommendations and test counts describe the earlier revision. Line references point to that snapshot.

Tiny Essentials 1.31.0 · revision `0c5755ea` · 2026-12-29 · Node.js 24.17.0 · Linux

**Original verdict.** Corrections were needed. A native watcher can unregister another watcher's callback. With a shared TinyScrollbar, an exception in one subscriber can suppress notifications for other consumers. The two constructor forms also validate the same delay differently.

### Scope and evidence

The working tree was clean at the start. This review covered the [default export](../../../src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs), its [guide](../../../docs/v1/libs/html/scroll/TinyAfterScrollWatcher.md), [Node fixtures](../../libs/TinyAfterScrollWatcher.mjs), [browser example](../../html/html/scroll/TinyAfterScrollWatcher/app.js) and [consumer types](../../types/TinyScrollbar.mts). The contract includes scroll forwarding, inactivity timing, drag suspension, listener removal, LIFO callback order and teardown.

- `npm run build` succeeded. `npm run test:mjs:afterscrollwatcher` passed **33/33** checks. `npm test` passed independently.
- With a fresh `NODE_V8_COVERAGE` directory for the focused run, **19/19** function records in `dist/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs` had a positive outer range count. This includes module initialization and anonymous functions. Branch coverage was not measured.
- The following independent probes used temporary fixtures. Compiled ESM and CommonJS agreed on the native listener, delay and queue cases. Browser integration used source ESM in headless Chromium 160.0.8195.19.

### Findings

#### High priority — shared native listener removal

[Registration and teardown](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs#L226-L270) use the caller's function directly as the DOM listener. EventTarget deduplicates identical callbacks. When one watcher removes its subscription, the other loses its listener too.

```js
const a = new TinyAfterScrollWatcher(panel, 10);
const b = new TinyAfterScrollWatcher(panel, 10);
let calls = 0;
const fn = () => calls++;
a.onScroll(fn);
b.onScroll(fn);
a.destroy();
panel.dispatchEvent(new Event('scroll'));
console.log(calls);
b.destroy();
```

With an EventTarget-based element, the surviving watcher received **0 calls instead of 1**. Use a per-instance wrapper or dispatcher and detach only that instance's listener. Test both `destroy()` and `offScroll()`, including a separately registered native handler.

#### High priority — one throwing callback interrupts a shared scrollbar

[Integrated dispatch](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs#L107-L115) invokes callbacks synchronously inside [TinyScrollbar's emitter](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyScrollbar.mjs#L1305). Create two watchers with the same mounted scrollbar. Register one throwing callback followed by a counter on A and a counter on B. On one actual scroll from 0 to 25 px, the browser reported the deliberate exception and **both counters stayed at 0**. The expected native-style behavior is one invocation for each independent counter. B can miss its inactivity timer too.

Isolate consumer exceptions while surfacing them to the host. Test that the sibling and the later subscriber both run and that errors remain observable. This concerns watcher forwarding through the shared emitter, not the ordinary EventEmitter convention for arbitrary plugin listeners.

#### Medium priority — inconsistent delay validation

The [constructor](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs#L83-L100) promises a positive number. The positional path assigns directly while the options path uses the [setter](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs#L144-L155).

| Argument supplied                    | Positional result | As `{ inactivityTime: value }` |
| ------------------------------------ | ----------------- | ------------------------------ |
| `0`, `-1`, `NaN`, `Infinity`, `'12'` | All five accepted | All five threw `Error`         |
| `null`                               | Stored as null    | Defaulted to 100               |

Both forms should enforce one documented policy before subscribing. Reserve the default for an omitted delay, use the documented error type and test non-finite values. Invalid delays can cause unexpectedly early callbacks.

#### Medium priority — work for a new scroll runs in the previous stop cycle

[Queue processing](https://github.com/Tiny-Essentials/Tiny-Essentials/blob/0c5755eaef7fa627b7e7ccb4d7e12fdf41481f92/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs#L162-L189) drains a live array. With a 15 ms delay, enqueue an older callback and then a newer one. Inside the newer callback, synchronously dispatch another scroll and enqueue a callback named `next`. The trace was `stop, new, next, old, stop`. The new callback ran before its own inactivity interval expired.

Keep the documented LIFO order within a batch. Separate work queued after a new scroll from the batch already draining. Test callbacks that enqueue themselves. The current loop can continue indefinitely in that case. The unbounded case was not executed.

### Passing behavior and limits

With a 100 px viewport and ten 50 px rows, four separate movements produced exactly four scroll callbacks and four stops across mount, unmount, remount and final disposal of the shared scrollbar. [TinySmartScroller](./TinySmartScroller.md) received four corresponding boundary updates. The existing suite also verified that two active thumb axes defer the stop until both release.

No production files were changed. Browser checks covered a desktop element in Chromium. Firefox, Safari, mobile touch input, background timer throttling and real iframe windows remain untested.

</details>
