# TinyTimeRemaining

> 🏷️ **Since v1.30.15**

Estimate time left for a download, file transfer or batch of commands. Use the same unit for the total and progress. Prefer bytes over file counts when file sizes vary.

```js
import TinyTimeRemaining from 'tiny-essentials/libs/tools/TinyTimeRemaining';

let now = 0;
const eta = new TinyTimeRemaining(100, { now: () => now });
now = 2000;
eta.update(25);
eta.getRemainingMs(); // 6000
eta.format('Download finishes in {time}'); // Download finishes in 00:00:06
eta.format('ETA {time}', '{minutes}m {seconds}s'); // ETA 00m 06s
```

Timing starts at construction. Omit the simulated clock for real tasks. Call
`update(completed)` with cumulative progress or `advance(units = 1)` after each step.
Both return the instance. The total must be positive and finite. Progress must stay
between zero and the total and cannot decrease. Use `reset(newTotal)` to restart
with the same settings, omitting the argument to reuse the total.

The default estimate is elapsed milliseconds times remaining units divided by
completed units. Each update samples the clock. During a stall repeat the last
progress value to include idle time. Reads return the last sample without running a timer.
`getRemainingMs()` rounds up to whole milliseconds, returns `null` until progress
and elapsed time are positive, and returns zero at completion.

## Options

- `now()` supplies milliseconds, defaulting to `performance.now()`.
- `estimate(completed, total, elapsedMs)` overrides the calculation on incomplete updates. Return positive finite milliseconds or `null`.
- `unknown` replaces unavailable times and defaults to `--:--:--`.
- `format` defaults to `{hours}:{minutes}:{seconds}`. Seconds round up, hours can exceed 23 and `{total}` gives total seconds.
- `formatter(ms)` overrides the default pattern with any string, including localized text.

`format(text = '{time}', pattern)` replaces every `{time}` in the message.
A per-call pattern overrides both display options.

```js
const batch = new TinyTimeRemaining(10, {
  estimate: (done, total) => (total - done) * 1500,
  formatter: (ms) => (ms / 1000).toFixed(1) + ' seconds',
});
batch.advance().format('Remaining: {time}'); // Remaining: 13.5 seconds
```
