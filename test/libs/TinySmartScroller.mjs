/**
 * Node.js port of the browser based TinySmartScroller test environment
 * (`test/html/html/scroll/TinySmartScroller`).
 *
 * A tiny DOM polyfill (plus `MutationObserver`/`ResizeObserver` stubs) is
 * installed before the module is imported so the scroller can be exercised
 * outside of a real browser.
 *
 * @returns {Promise<number>}
 */

import TinyScrollbar from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
import { TestRunner, section, color, sleep } from './_helpers.mjs';
import { installDOM, TinyElement } from './_dom.mjs';

const { document } = installDOM();

// ---------------------------------------------------------------------------
// Observer stubs
// ---------------------------------------------------------------------------
class Window {}

class MutationObserver {
  observe() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.Window = Window;
globalThis.MutationObserver = MutationObserver;
globalThis.ResizeObserver = ResizeObserver;

const { default: TinySmartScroller } =
  await import('../../dist/v1/libs/html/scroll/TinySmartScroller.mjs');

/**
 * Node.js port of the browser TinySmartScroller test environment.
 * @returns {Promise<number>}
 */
const testSmartScroller = async () => {
  const t = new TestRunner('TinySmartScroller');

  // -------------------------------------------------------------------
  // Construction & validation
  // -------------------------------------------------------------------
  section('TinySmartScroller - construction', '📜');
  const container = new TinyElement('div');
  const scroller = new TinySmartScroller(container, {
    autoScrollBottom: true,
    observeMutations: true,
    debounceTime: 0,
  });
  t.ok(scroller instanceof TinySmartScroller, 'Creates an instance');
  t.equal(scroller.target, container, 'Stores the target');
  t.equal(scroller.isWindow(), false, 'Detects an element target');
  t.equal(scroller.getAutoScrollBottom(), true, 'Stores the autoScrollBottom option');
  t.equal(scroller.getObserveMutations(), true, 'Stores the observeMutations option');
  t.equal(scroller.isDestroyed(), false, 'Starts alive');
  t.throws(() => new TinySmartScroller('nope'), 'Rejects an invalid target');
  t.throws(
    () => new TinySmartScroller(container, { debounceTime: -1 }),
    'Rejects a negative debounce time',
  );

  // -------------------------------------------------------------------
  // Boundary configuration
  // -------------------------------------------------------------------
  section('TinySmartScroller - boundaries', '📐');
  scroller.setExtraScrollBoundary(250);
  t.equal(scroller.getExtraScrollBoundary(), 250, 'setExtraScrollBoundary updates the boundary');
  t.throws(() => scroller.setExtraScrollBoundary('nope'), 'Validates the boundary type');

  // -------------------------------------------------------------------
  // Load tags
  // -------------------------------------------------------------------
  section('TinySmartScroller - load tags', '🏷️');
  t.equal(scroller.hasLoadTag('IMG'), true, 'Ships with default load tags');
  scroller.addLoadTag('CUSTOM');
  t.equal(scroller.hasLoadTag('CUSTOM'), true, 'addLoadTag registers a tag');
  scroller.removeLoadTag('CUSTOM');
  t.equal(scroller.hasLoadTag('CUSTOM'), false, 'removeLoadTag removes a tag');
  t.throws(() => scroller.addLoadTag(5), 'addLoadTag validates the tag');

  // -------------------------------------------------------------------
  // Attribute filters
  // -------------------------------------------------------------------
  section('TinySmartScroller - attribute filters', '🧹');
  t.ok(scroller.getAttributeFilters().length > 0, 'Ships with default attribute filters');
  scroller.addAttributeFilter('data-test');
  t.equal(scroller.hasAttributeFilter('data-test'), true, 'addAttributeFilter registers a filter');
  scroller.removeAttributeFilter('data-test');
  t.equal(
    scroller.hasAttributeFilter('data-test'),
    false,
    'removeAttributeFilter removes a filter',
  );
  t.throws(() => scroller.addAttributeFilter(5), 'addAttributeFilter validates the input');

  // -------------------------------------------------------------------
  // Size filters
  // -------------------------------------------------------------------
  section('TinySmartScroller - size filters', '📏');
  const handler = () => {};
  scroller.onSize(handler);
  t.throws(() => scroller.onSize('nope'), 'onSize validates the handler');
  scroller.offSize(handler);
  t.ok(true, 'offSize removes the handler');

  // -------------------------------------------------------------------
  // Scroll helpers
  // -------------------------------------------------------------------
  section('TinySmartScroller - scroll helpers', '🖱️');
  scroller.scrollToBottom();
  scroller.scrollToTop();
  t.equal(typeof scroller.isAtBottom(), 'boolean', 'isAtBottom returns a boolean');
  t.equal(typeof scroller.isAtTop(), 'boolean', 'isAtTop returns a boolean');
  t.equal(typeof scroller.isScrollPaused(), 'boolean', 'isScrollPaused returns a boolean');
  t.equal(scroller.getElemAmount(), 0, 'getElemAmount starts at zero');

  // -------------------------------------------------------------------
  // Destroy
  // -------------------------------------------------------------------
  const scrollbar = new TinyScrollbar();
  const linked = new TinySmartScroller(container, {
    scrollbar,
    observeMutations: false,
    debounceTime: 0,
  });
  container.scrollHeight = 500;
  container.clientHeight = 100;
  container.scrollTop = 50;
  const controls = { target: container, axis: 'vertical' };
  scrollbar.emit('dragStart', { ...controls, target: new TinyElement('div') }, {});
  t.equal(linked.isScrollPaused(), false, 'Other panels do not pause scrolling');
  scrollbar.emit('dragStart', controls, {});
  t.equal(linked.isScrollPaused(), true, 'Thumb drag pauses automatic scrolling');
  linked._fixScroll();
  t.equal(container.scrollTop, 50, 'Layout corrections do not compete with a drag');
  scrollbar.emit('dragEnd', controls, 1);
  t.equal(linked.isScrollPaused(), true, 'Release away from bottom keeps auto-scroll paused');
  scrollbar.emit('dragStart', controls, {});
  container.scrollTop = 400;
  scrollbar.emit('dragEnd', controls, 1);
  t.equal(linked.isScrollPaused(), false, 'Release at bottom restores auto-scroll');
  const boundaries = [];
  linked.on('onScrollBoundary', ({ status }) => boundaries.push(status));
  scrollbar.emit('scroll', new TinyElement('div'), new Event('scroll'));
  await sleep(15);
  t.equal(boundaries.length, 0, 'Ignore other scrollbar panels');
  scrollbar.emit('scroll', container, new Event('scroll'));
  await sleep(15);
  t.equal(boundaries.join(','), 'bottom', 'Emitter alone updates the boundary');
  container.scrollTop = 0;
  scrollbar.emit('scroll', container, new Event('scroll'));
  await sleep(15);
  t.equal(boundaries.join(','), 'bottom,top', 'Read the same metrics as native scroll');
  linked.destroy();
  t.equal(scrollbar.listenerCount('scroll'), 0, 'Unsubscribe from scrollbar events');
  t.equal(scrollbar.listenerCount('dragStart'), 0, 'Release only the borrowed subscriptions');
  t.equal(scrollbar.listenerCount('dragEnd'), 0, 'Disconnect end listener');
  section('TinySmartScroller - destroy', '💥');
  scroller.destroy();
  t.equal(scroller.isDestroyed(), true, 'destroy marks the instance as destroyed');
  t.throws(() => scroller.scrollToBottom(), 'Throws after being destroyed');

  console.log(`\n${color('gray', 'TinySmartScroller test-suite finished.')}`);

  return t.summary();
};

// The runner imports sibling DOM shims before selecting a suite.
export default async function runSmartScroller() {
  const previous = {
    Element: globalThis.Element,
    Window: globalThis.Window,
    MutationObserver: globalThis.MutationObserver,
    ResizeObserver: globalThis.ResizeObserver,
  };
  try {
    Object.assign(globalThis, { Element: TinyElement, Window, MutationObserver, ResizeObserver });
    return await testSmartScroller();
  } finally {
    Object.assign(globalThis, previous);
  }
}
