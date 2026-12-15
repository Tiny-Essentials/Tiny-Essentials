import TinyTimeRemaining from '../../dist/v1/libs/tools/TinyTimeRemaining.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testTinyTimeRemaining() {
  const t = new TestRunner('TinyTimeRemaining');
  let now = 0;
  const eta = new TinyTimeRemaining(4, { now: () => now });
  t.equal(eta.format(), '--:--:--', 'unknown initially');
  t.equal(eta.advance().getRemainingMs(), null, 'same clock tick');
  now = 2000;
  t.equal(eta.update(1).getRemainingMs(), 6000, 'average speed');
  t.equal(eta.format('A {time} B {time}'), 'A 00:00:06 B 00:00:06', 'repeated tokens');
  now = 3000;
  t.equal(eta.getRemainingMs(), 6000, 'stable snapshot');
  t.equal(eta.advance(0).getRemainingMs(), 9000, 'stall');
  t.throws(() => eta.update(0), 'reject regression');
  t.throws(() => eta.advance(4), 'reject excess');
  t.equal(eta.advance(3).getRemainingMs(), 0, 'complete');
  t.equal(eta.reset(3).getRemainingMs(), null, 'restart');
  now++;
  t.equal(eta.update(2).getRemainingMs(), 1, 'round fractional milliseconds up');
  t.equal(eta.format(), '00:00:01', 'round seconds up');
  const custom = new TinyTimeRemaining(2, {
    estimate: () => 90061000,
    formatter: (ms) => '$&' + ms,
    unknown: '?',
  });
  t.equal(custom.format(), '?', 'custom placeholder');
  t.equal(custom.advance().format(), '$&90061000', 'literal callback output');
  t.equal(
    custom.format('ETA {time}', '{hours}h {minutes}m {seconds}s'),
    'ETA 25h 01m 01s',
    'pattern override',
  );
  t.equal(custom.advance().getRemainingMs(), 0, 'completion overrides estimator');
  t.throws(() => new TinyTimeRemaining(0), 'invalid workload');
  return t.summary();
}
