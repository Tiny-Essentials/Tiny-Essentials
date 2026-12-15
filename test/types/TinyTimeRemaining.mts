import TinyTimeRemaining from '../../dist/v1/libs/tools/TinyTimeRemaining.mjs';
const eta = new TinyTimeRemaining(10, {
  formatter: (ms) => ms.toFixed(),
  estimate: (done, total, elapsed) => (done ? (elapsed * (total - done)) / done : null),
});
const ms: number | null = eta.advance().update(2).getRemainingMs();
const label: string = eta.reset().format('ETA {time}');
// @ts-expect-error Estimates can be unknown.
eta.getRemainingMs().toFixed();
// @ts-expect-error Progress is numeric.
eta.update('3');
// @ts-expect-error Estimates must be numbers or null.
new TinyTimeRemaining(2, { estimate: () => 'soon' });
