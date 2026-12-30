/**
 * Node.js port of the browser based TinyAfterScrollWatcher test environment
 * (`test/html/html/scroll/TinyAfterScrollWatcher`).
 *
 * A minimal `Element`/`Window` polyfill is installed before the module is
 * imported so the watcher can be exercised outside of a real browser.
 *
 * @returns {Promise<number>}
 */

import TinyScrollbar from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
import { TestRunner, section, color, sleep } from './_helpers.mjs';

// ---------------------------------------------------------------------------
// Minimal DOM polyfill (must exist before the module is imported)
// ---------------------------------------------------------------------------
class Element {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }
  addEventListener(type, handler) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) {
    this._listeners.get(type)?.delete(handler);
  }
  dispatch(type, event = {}) {
    for (const handler of this._listeners.get(type) ?? []) handler({ type, ...event });
  }
  get listenerCount() {
    let total = 0;
    for (const set of this._listeners.values()) total += set.size;
    return total;
  }
}

class Window extends Element {}

/**
 * (Re)installs the DOM polyfill. Sibling test modules (e.g. the shared DOM
 * helper) replace these globals, so it is re-applied before every use.
 */
const installDom = () => {
  globalThis.Element = Element;
  globalThis.Window = Window;
};

installDom();

const { default: TinyAfterScrollWatcher } =
  await import('../../dist/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs');

/**
 * Node.js port of the browser TinyAfterScrollWatcher test environment.
 * @returns {Promise<number>}
 */
const testAfterScrollWatcher = async () => {
  // Re-apply the polyfill: sibling test modules may have replaced the globals.
  installDom();

  const t = new TestRunner('TinyAfterScrollWatcher');

  // -------------------------------------------------------------------
  // Construction & validation
  // -------------------------------------------------------------------
  section('TinyAfterScrollWatcher - construction', '🖱️');
  const target = new Element();
  const watcher = new TinyAfterScrollWatcher(target, 10);
  t.equal(watcher.scrollTarget, target, 'Stores the scroll target');
  t.equal(watcher.inactivityTime, 10, 'Stores the inactivity time');
  t.equal(watcher.destroyed, false, 'Starts alive');
  t.throws(() => new TinyAfterScrollWatcher({}), 'Rejects invalid scroll targets');

  // -------------------------------------------------------------------
  // Queue execution after scroll stops
  // -------------------------------------------------------------------
  section('TinyAfterScrollWatcher - queue', '⏳');
  let executed = 0;
  watcher.doAfterScroll(() => executed++);
  t.equal(watcher.afterScrollQueueSize, 1, 'Queues the callback');
  t.throws(() => watcher.doAfterScroll('nope'), 'doAfterScroll validates the callback');

  target.dispatch('scroll');
  await sleep(30);
  t.equal(executed, 1, 'Runs the queued callback after scrolling stops');
  t.equal(watcher.afterScrollQueueSize, 0, 'Empties the queue after running');

  // -------------------------------------------------------------------
  // onStop / offStop
  // -------------------------------------------------------------------
  section('TinyAfterScrollWatcher - onStop', '🛑');
  let stopped = 0;
  const onStop = () => stopped++;
  watcher.onStop(onStop);
  target.dispatch('scroll');
  await sleep(30);
  t.equal(stopped, 1, 'Calls onStop listeners after scrolling stops');

  watcher.offStop(onStop);
  target.dispatch('scroll');
  await sleep(30);
  t.equal(stopped, 1, 'offStop removes the listener');
  t.throws(() => watcher.onStop('nope'), 'onStop validates the callback');
  t.throws(() => watcher.offStop('nope'), 'offStop validates the callback');

  // -------------------------------------------------------------------
  // External scroll listeners
  // -------------------------------------------------------------------
  section('TinyAfterScrollWatcher - scroll listeners', '📡');
  let scrolled = 0;
  const onScroll = () => scrolled++;
  watcher.onScroll(onScroll);
  target.dispatch('scroll');
  t.equal(scrolled, 1, 'Forwards scroll events to external listeners');
  watcher.offScroll(onScroll);
  target.dispatch('scroll');
  t.equal(scrolled, 1, 'offScroll removes the external listener');
  t.throws(() => watcher.onScroll('nope'), 'onScroll validates the callback');

  // -------------------------------------------------------------------
  // inactivityTime setter
  // -------------------------------------------------------------------
  section('TinyAfterScrollWatcher - inactivityTime', '⏱️');
  watcher.inactivityTime = 50;
  t.equal(watcher.inactivityTime, 50, 'Allows updating the inactivity time');
  t.throws(() => (watcher.inactivityTime = -1), 'Rejects a negative inactivity time');

  // -------------------------------------------------------------------
  // destroy
  // -------------------------------------------------------------------
  const scrollbar = new TinyScrollbar();
  const linked = new TinyAfterScrollWatcher(target, { scrollbar, inactivityTime: 10 });
  const vertical = { target, axis: 'vertical' };
  const horizontal = { target, axis: 'horizontal' };
  let stops = 0,
    queued = 0,
    scrolls = 0;
  linked.onStop(() => stops++);
  linked.onScroll(() => scrolls++);
  linked.doAfterScroll(() => queued++);
  target.dispatch('scroll');
  scrollbar.emit('dragStart', vertical, {});
  scrollbar.emit('dragStart', horizontal, {});
  target.dispatch('scroll');
  scrollbar.emit('dragEnd', vertical, 1);
  await sleep(30);
  t.equal(stops, 0, 'Wait for both thumbs to release');
  t.equal(queued, 0, 'Hold queued work during a drag');
  t.equal(scrolls, 2, 'Forward each native scroll once');
  scrollbar.emit('dragEnd', horizontal, 2);
  await sleep(30);
  t.equal(stops, 1, 'Start inactivity countdown on last release');
  t.equal(queued, 1, 'Drain the queue once');
  scrollbar.emit('dragStart', vertical, {});
  scrollbar.emit('dragEnd', vertical, 1);
  await sleep(30);
  t.equal(stops, 1, 'A click alone does not synthesize scrolling');
  scrollbar.emit('dragStart', { ...vertical, target: new Element() }, {});
  target.dispatch('scroll');
  await sleep(30);
  t.equal(stops, 2, 'Ignore unrelated drags');
  const original = new Event('scroll');
  let received;
  const listener = (event) => {
    received = event;
  };
  linked.onScroll(listener);
  scrollbar.emit('scroll', new Element(), original);
  t.equal(received, undefined, 'Ignore unrelated scrollbar events');
  scrollbar.emit('scroll', target, original);
  t.equal(received, original, 'Forward the original scrollbar event');
  await sleep(30);
  t.equal(stops, 3, 'Scrollbar event starts inactivity countdown');
  linked.offScroll(listener);
  scrollbar.emit('scroll', target, new Event('scroll'));
  t.equal(received, original, 'offScroll removes integrated callbacks');
  linked.destroy();
  t.equal(scrollbar.listenerCount('scroll'), 0, 'Detach integrated scroll subscription');
  t.equal(scrollbar.listenerCount('dragStart'), 0, 'Detach drag listener');
  t.equal(scrollbar.listenerCount('dragEnd'), 0, 'Detach release listener');
  section('Watcher isolation and stop batches');
  for (const delay of [0, -1, NaN, Infinity, '12', null]) {
    for (const option of [delay, { inactivityTime: delay }]) {
      const invalidTarget = new Element();
      t.throws(
        () => new TinyAfterScrollWatcher(invalidTarget, option),
        'Reject ' + JSON.stringify(option),
      );
      t.equal(invalidTarget.listenerCount, 0, 'Reject before subscribing');
    }
  }
  const sharedTarget = new Element();
  const a = new TinyAfterScrollWatcher(sharedTarget, 10);
  const b = new TinyAfterScrollWatcher(sharedTarget, 10);
  let hits = 0;
  const shared = () => hits++;
  a.onScroll(shared);
  b.onScroll(shared);
  sharedTarget.dispatch('scroll');
  t.equal(hits, 2, 'Each watcher owns its registration');
  a.offScroll(shared);
  sharedTarget.dispatch('scroll');
  t.equal(hits, 3, 'offScroll preserves the other registration');
  a.onScroll(shared);
  a.destroy();
  sharedTarget.dispatch('scroll');
  t.equal(hits, 4, 'Destroy preserves a sibling registration');
  const trace = [];
  b.onStop(() => trace.push('stop'));
  b.doAfterScroll(() => trace.push('old'));
  b.doAfterScroll(() => {
    trace.push('new');
    sharedTarget.dispatch('scroll');
    b.doAfterScroll(() => trace.push('next'));
  });
  sharedTarget.dispatch('scroll');
  await sleep(45);
  t.equal(
    trace.join(','),
    'stop,new,old,stop,next',
    'Reentrant scroll starts a separate LIFO batch',
  );
  let runs = 0;
  const again = () => {
    if (++runs < 3) b.doAfterScroll(again);
  };
  b.doAfterScroll(again);
  sharedTarget.dispatch('scroll');
  await sleep(30);
  t.equal(runs, 1, 'Self registration cannot drain indefinitely');
  b.destroy();
  t.equal(sharedTarget.listenerCount, 0, 'Native dispatcher detached');
  const one = new TinyAfterScrollWatcher(sharedTarget, { scrollbar, inactivityTime: 5 });
  const two = new TinyAfterScrollWatcher(sharedTarget, { scrollbar, inactivityTime: 5 });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'reportError');
  const errors = [];
  try {
    Object.defineProperty(globalThis, 'reportError', {
      value: (error) => errors.push(error.message),
      configurable: true,
    });
    let delivered = 0,
      completed = 0;
    one.onScroll(() => {
      throw new Error('observer failure');
    });
    one.onScroll(() => delivered++);
    two.onScroll(() => delivered++);
    two.onStop(() => completed++);
    scrollbar.emit('scroll', sharedTarget, new Event('scroll'));
    await sleep(25);
    t.equal(errors.join(','), 'observer failure', 'Report the original listener error');
    t.equal(delivered, 2, 'Notify siblings on both watchers despite errors');
    t.equal(completed, 1, 'The second watcher still detects the stop');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'reportError', descriptor);
    else delete globalThis.reportError;
    one.destroy();
    two.destroy();
    scrollbar.destroy();
  }
  section('TinyAfterScrollWatcher - destroy', '💥');
  watcher.destroy();
  t.equal(watcher.destroyed, true, 'Marks the instance as destroyed');
  t.throws(() => watcher.onStop(() => {}), 'Throws after being destroyed');

  console.log(`\n${color('gray', 'TinyAfterScrollWatcher test-suite finished.')}`);

  return t.summary();
};

export default testAfterScrollWatcher;
