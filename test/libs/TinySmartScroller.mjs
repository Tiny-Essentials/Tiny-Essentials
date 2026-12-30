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
  constructor(callback) {
    MutationObserver.latest = this;
    this.callback = callback;
  }
  fire(record) {
    this.callback([record]);
  }
  observe() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

class ResizeObserver {
  targets = new Set();
  constructor(callback) {
    ResizeObserver.latest = this;
    this.callback = callback;
  }
  observe(el) {
    this.targets.add(el);
  }
  unobserve(el) {
    this.targets.delete(el);
  }
  disconnect() {
    this.targets.clear();
  }
  resize(target, height) {
    this.callback([{ target, contentRect: { height, width: 200 } }]);
  }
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

  section('Initial position and bottom following');
  t.throws(
    () => new TinySmartScroller(container, { initialPosition: 'center' }),
    'Reject invalid starting edges',
  );
  for (const [initialPosition, expected] of [
    [undefined, 0],
    ['top', 0],
    ['bottom', 400],
    ['preserve', 125],
  ]) {
    const panel = Object.assign(new TinyElement('div'), {
      scrollTop: 125,
      clientHeight: 100,
      scrollHeight: 500,
      scrollLeft: 12,
    });
    const reader = new TinySmartScroller(panel, {
      initialPosition,
      observeMutations: false,
      autoScrollBottom: false,
    });
    t.equal(
      panel.scrollTop,
      expected,
      'Apply ' + initialPosition + ' immediately without observers',
    );
    t.equal(panel.scrollLeft, 12, 'Preserve horizontal position');
    t.equal(reader.isAtTop(), expected === 0, 'Measure initial top after positioning');
    t.equal(reader.isAtBottom(), expected === 400, 'Measure initial bottom after positioning');
    t.equal(reader.getLastKnownScrollBottomOffset(), 400 - expected, 'Measure the selected offset');
    reader.destroy();
  }
  for (const initialPosition of ['top', 'bottom']) {
    for (const autoScrollBottom of [false, true]) {
      const panel = Object.assign(new TinyElement('div'), { clientHeight: 100, scrollHeight: 100 });
      panel.scrollTo = ({ top }) => {
        panel.scrollTop = Math.min(top, panel.scrollHeight - panel.clientHeight);
      };
      const reader = new TinySmartScroller(panel, { initialPosition, autoScrollBottom });
      const observer = ResizeObserver.latest;
      observer.resize(panel, 100);
      panel.scrollHeight = 500;
      MutationObserver.latest.fire({ type: 'childList', target: panel });
      observer.resize(panel, 100);
      const bottom = initialPosition === 'bottom';
      t.equal(panel.scrollTop, bottom ? 400 : 0, 'Apply the initial edge on first overflow');
      t.equal(reader.isAtBottom(), bottom, 'Refresh boundaries for delayed content');
      panel.scrollHeight += 50;
      reader._fixScroll();
      t.equal(
        panel.scrollTop,
        bottom ? (autoScrollBottom ? 450 : 400) : 0,
        'Separate startup from following later appends',
      );
      panel.scrollTop = 450;
      panel.dispatchEvent('scroll');
      panel.scrollHeight += 50;
      reader._fixScroll();
      t.equal(
        panel.scrollTop,
        autoScrollBottom ? 500 : 450,
        'Honor following after the user reaches the bottom',
      );
      reader.destroy();
    }
  }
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
    initialPosition: 'bottom',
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
  section('Repeated resizes and browser scroll rounding');
  for (const reverse of [true, false]) {
    const box = Object.assign(new TinyElement('div'), {
      clientHeight: 100,
      clientWidth: 200,
      scrollHeight: 900,
      scrollTop: 200,
    });
    let y = 150;
    const row = new TinyElement('div');
    row.getBoundingClientRect = () => {
      const top = y - box.scrollTop;
      return { top, bottom: top + 300, width: 200, height: 300, left: 0, right: 200 };
    };
    box.append(row);
    let instant = true;
    box.scrollTo = ({ top, behavior }) => {
      instant &&= behavior === 'instant';
      box.scrollTop = Math.round(top);
    };
    const reader = new TinySmartScroller(box, {
      scrollbar,
      initialPosition: 'preserve',
      autoScrollBottom: false,
      preservePositionOnly: reverse,
      correctionDirection: reverse ? 'bottom-to-top' : 'top-to-bottom',
    });
    const observer = ResizeObserver.latest;
    for (const native of [false, true]) {
      let peak = 0;
      for (let i = 1; i <= 24; i++) {
        y += 0.25;
        if (native && i % 4 === 2) box.scrollTop++;
        reader._fixScroll();
        observer.resize(row, 300);
        scrollbar.emit('scroll', box, new Event('scroll'));
        peak = Math.max(peak, Math.abs(row.getBoundingClientRect().top + 50));
      }
      t.equal(peak, 0.5, 'Keep rounding within half a pixel with native anchoring=' + native);
      t.equal(row.getBoundingClientRect().top, -50, 'Do not accumulate fractional drift');
    }
    t.equal(instant, true, 'Bypass CSS smooth scrolling during corrections');
    box.scrollTop += 1;
    reader._fixScroll();
    t.equal(box.scrollTop, 213, 'Respect a pending one-pixel manual scroll');
    const drag = { target: box, axis: 'vertical' };
    scrollbar.emit('dragStart', drag, {});
    y += 12;
    reader._fixScroll();
    scrollbar.emit('dragEnd', drag, 1);
    y += 2;
    reader._fixScroll();
    t.equal(
      box.scrollTop,
      215,
      'Only correct changes since drag release with bottom following off',
    );
    reader.destroy();
  }
  section('Keep the clicked element centered at the mouse position');
  for (const filtered of [true, false]) {
    const box = Object.assign(new TinyElement('div'), {
      clientHeight: 100,
      clientWidth: 200,
      scrollHeight: 800,
      scrollTop: 200,
    });
    const row = new TinyElement('div');
    const button = new TinyElement('button');
    row.classList.add('entry');
    row.append(button);
    box.append(row);
    let y = 260;
    let height = 40;
    const rect = (h) => {
      const top = y - box.scrollTop;
      return { top, bottom: top + h, width: 200, height: h, left: 0, right: 200 };
    };
    row.getBoundingClientRect = () => rect(height);
    button.getBoundingClientRect = () => rect(height / 2);
    const reader = new TinySmartScroller(box, {
      correctionDirection: 'center',
      querySelector: filtered ? '.entry' : null,
      preservePositionOnly: true,
      initialPosition: 'preserve',
      autoScrollBottom: false,
    });
    const click = () =>
      box.dispatchEvent({ type: 'click', target: button, clientY: 65, detail: 1 });
    click();
    t.equal(box.scrollTop, 205, 'Center the button at the pointer even inside a matching row');
    t.equal(
      ResizeObserver.latest.targets.has(button),
      true,
      'Observe the selected child independently',
    );
    box.dispatchEvent('scroll');
    height = 320;
    ResizeObserver.latest.resize(button, height / 2);
    t.equal(box.scrollTop, 275, 'Keep the center of an oversized child at the click coordinate');
    height = 80;
    ResizeObserver.latest.resize(button, height / 2);
    t.equal(box.scrollTop, 215, 'Keep the same mouse reference while shrinking');
    box.scrollTop = 270;
    box.dispatchEvent('scroll');
    height += 20;
    ResizeObserver.latest.resize(row, height);
    t.equal(box.scrollTop, 270, 'Manual scrolling releases the clicked item');
    if (filtered)
      t.equal(
        ResizeObserver.latest.targets.has(button),
        false,
        'Release temporary child observation',
      );
    reader.correctionDirection = 'bottom-to-top';
    click();
    t.equal(box.scrollTop, 270, 'Ignore clicks outside center mode');
    reader.correctionDirection = 'center';
    height = 20;
    y = 5;
    click();
    t.equal(box.scrollTop, 0, 'Clamp near the start');
    y = 780;
    click();
    t.equal(box.scrollTop, 700, 'Clamp near the end');
    box.removeChild(row);
    reader._fixScroll();
    box.append(row);
    y = 300;
    reader._fixScroll();
    t.equal(box.scrollTop, 700, 'Forget removed selections');
    box.dispatchEvent({ type: 'click', target: button, detail: 0, clientY: 0, clientX: 0 });
    t.equal(box.scrollTop, 255, 'Use viewport center for keyboard activation');
    box.getBoundingClientRect = () => ({ top: 100, left: 0 });
    y = 400;
    height = 40;
    box.scrollTop = 240;
    box.dispatchEvent({ type: 'click', target: button, pointerType: 'touch', clientY: 165 });
    t.equal(box.scrollTop, 245, 'Use the tap coordinate inside an offset panel');
    height = 320;
    ResizeObserver.latest.resize(button, 160);
    t.equal(box.scrollTop, 315, 'Keep the expanded child centered at the tap');
    height = 40;
    ResizeObserver.latest.resize(button, 20);
    t.equal(box.scrollTop, 245, 'Keep the collapsed child centered at the tap');
    box.dispatchEvent({ type: 'touchstart', target: button });
    box.scrollTop = 260;
    box.dispatchEvent('scroll');
    box.dispatchEvent({ type: 'touchend', target: button });
    reader._fixScroll();
    t.equal(box.scrollTop, 260, 'A swipe without a click leaves the reader in control');
    reader.destroy();
    t.equal(box._listeners.click.size, 0, 'Release the delegated click handler');
  }
  section('Layout correction direction');
  t.equal(scroller.correctionDirection, 'top-to-bottom', 'Default to the top edge');
  t.throws(
    () => new TinySmartScroller(container, { correctionDirection: 'left' }),
    'Reject invalid constructor direction',
  );
  const viewport = Object.assign(new TinyElement('div'), {
    clientWidth: 200,
    clientHeight: 100,
    scrollHeight: 800,
    scrollTop: 200,
  });
  let itemHeight = 200;
  const large = new TinyElement('video');
  large.getBoundingClientRect = () => {
    const top = 150 - viewport.scrollTop;
    return { top, bottom: top + itemHeight, height: itemHeight, width: 200, left: 0, right: 200 };
  };
  viewport.append(large);
  const directional = new TinySmartScroller(viewport, {
    initialPosition: 'preserve',
    autoScrollBottom: false,
    correctionDirection: 'bottom-to-top',
  });
  const sizes = ResizeObserver.latest;
  itemHeight += 60;
  sizes.resize(large, itemHeight);
  t.equal(viewport.scrollTop, 260, 'Preserve the bottom offset when oversized content grows');
  directional.correctionDirection = 'top-to-bottom';
  t.equal(viewport.scrollTop, 260, 'Switch direction without a jump');
  itemHeight += 40;
  sizes.resize(large, itemHeight);
  t.equal(viewport.scrollTop, 260, 'Preserve the top offset after switching');
  directional.correctionDirection = 'bottom-to-top';
  t.throws(() => {
    directional.correctionDirection = null;
  }, 'Reject invalid assignments');
  t.equal(directional.correctionDirection, 'bottom-to-top', 'Retain the last valid direction');
  viewport.clientHeight = 80;
  sizes.resize(viewport, 80);
  t.equal(viewport.scrollTop, 280, 'Keep the bottom reference when the viewport shrinks');
  directional.destroy();
  t.throws(() => directional.correctionDirection, 'Guard reads after disposal');
  t.throws(() => {
    directional.correctionDirection = 'top-to-bottom';
  }, 'Guard writes after disposal');
  section('Preserve the reading position without fitting content');
  t.equal(scroller.preservePositionOnly, false, 'Fit resized items by default');
  t.throws(
    () => new TinySmartScroller(container, { preservePositionOnly: 'true' }),
    'Reject string flags',
  );
  for (const reverse of [false, true]) {
    const box = Object.assign(new TinyElement('div'), {
      clientWidth: 200,
      clientHeight: 100,
      scrollHeight: 800,
      scrollTop: 200,
    });
    const item = new TinyElement('iframe');
    box.append(item);
    let y = reverse ? 190 : 270;
    let height = 20;
    item.getBoundingClientRect = () => {
      const top = y - box.scrollTop;
      return { top, bottom: top + height, height, width: 200, left: 0, right: 200 };
    };
    const reader = new TinySmartScroller(box, {
      initialPosition: 'preserve',
      autoScrollBottom: false,
      preservePositionOnly: true,
      correctionDirection: reverse ? 'bottom-to-top' : 'top-to-bottom',
    });
    const observer = ResizeObserver.latest;
    height = 80;
    item.dispatchEvent('load');
    observer.resize(item, height);
    t.equal(
      box.scrollTop,
      reverse ? 260 : 200,
      'Keep the preferred offset even with a clipped item',
    );
    y += 15;
    reader._fixScroll();
    t.equal(
      box.scrollTop,
      reverse ? 275 : 215,
      'Still compensate for changes above the reading position',
    );
    t.throws(() => {
      reader.preservePositionOnly = null;
    }, 'Validate runtime changes');
    t.equal(reader.preservePositionOnly, true, 'Retain mode after invalid input');
    reader.preservePositionOnly = false;
    t.equal(box.scrollTop, reverse ? 275 : 215, 'Switch without moving the viewport');
    height = 90;
    observer.resize(item, height);
    t.equal(box.scrollTop, reverse ? 205 : 275, 'Resume fitting after switching back');
    reader.destroy();
    t.throws(() => reader.preservePositionOnly, 'Guard reads after disposal');
    t.throws(() => {
      reader.preservePositionOnly = true;
    }, 'Guard writes after disposal');
  }
  section('Content without initial dimensions');
  for (const tag of ['img', 'iframe', 'video', 'canvas', 'div']) {
    for (const above of [false, true]) {
      for (const loadFirst of [false, true]) {
        const box = Object.assign(new TinyElement('div'), {
          clientWidth: 200,
          clientHeight: 100,
          scrollHeight: 500,
          scrollTop: 130,
        });
        const item = new TinyElement(tag);
        const event = tag === 'video' ? 'loadedmetadata' : 'load';
        const reading = new TinyElement('div');
        const next = new TinyElement('div');
        let height = 0;
        const rect = (y, h) => {
          const top = y - box.scrollTop;
          return { top, bottom: top + h, height: h, width: 200, left: 0, right: 200 };
        };
        reading.getBoundingClientRect = () => rect(100 + (above ? height : 0), 40);
        item.getBoundingClientRect = () => rect(above ? 100 : 140, height);
        next.getBoundingClientRect = () => rect(140 + height, 40);
        if (above) box.append(item, reading, next);
        else box.append(reading, item, next);
        const reader = new TinySmartScroller(box, {
          initialPosition: 'preserve',
          autoScrollBottom: false,
        });
        reader.addSimpleOnHeight([]);
        const observer = ResizeObserver.latest;
        observer.resize(item, 0);
        height = 120;
        box.scrollHeight += height;
        if (loadFirst) item.dispatchEvent(event);
        observer.resize(item, height);
        if (!loadFirst) item.dispatchEvent(event);
        t.equal(
          reading.getBoundingClientRect().top,
          -30,
          'Keep clipped row fixed with ' +
            tag +
            ' ' +
            (above ? 'above' : 'below') +
            ' and loadFirst=' +
            loadFirst,
        );
        reader.destroy();
      }
    }
  }
  section('Keep resized content in view');
  for (const [tag, offset, initial, final, expected] of [
    ['iframe', 70, 20, 80, 250],
    ['video', -40, 70, 20, 160],
    ['canvas', 50, 30, 180, 250],
    ['div', 20, 30, 50, 200],
    ['div', -30, 160, 220, 200],
  ]) {
    const box = Object.assign(new TinyElement('div'), {
      clientWidth: 200,
      clientHeight: 100,
      scrollHeight: 700,
      scrollTop: 200,
    });
    const wrapper = new TinyElement('div');
    const item = new TinyElement(tag);
    box.append(wrapper);
    wrapper.append(item);
    let height = initial;
    item.getBoundingClientRect = () => {
      const top = 200 + offset - box.scrollTop;
      return { top, bottom: top + height, height, width: 200, left: 0, right: 200 };
    };
    const reader = new TinySmartScroller(box, {
      initialPosition: 'preserve',
      autoScrollBottom: false,
    });
    const observer = ResizeObserver.latest;
    t.equal(observer.targets.has(item), true, 'Observe nested ' + tag);
    t.equal(reader.getElemAmount(), 1, 'Nested geometry keeps the direct item count');
    height = final;
    if (tag === 'video') {
      item.dispatchEvent('loadedmetadata');
      t.equal(box.scrollTop, expected, 'Metadata can arrive before resize');
    }
    observer.resize(item, height);
    t.equal(box.scrollTop, expected, 'Maximize visible area of ' + tag + ' at ' + offset);
    if (tag === 'iframe') {
      box.clientHeight = 80;
      observer.resize(box, 80);
      t.equal(box.scrollTop, 270, 'Keep the frame visible when its viewport shrinks');
    }
    reader.destroy();
    if (tag === 'video')
      t.equal(item._listeners.loadedmetadata.size, 0, 'Release metadata listener');
  }
  section('Live geometry and observer regression checks');
  const panel = Object.assign(new TinyElement('div'), {
    clientWidth: 200,
    clientHeight: 100,
    scrollHeight: 500,
  });
  const items = Array.from({ length: 10 }, () => {
    const row = new TinyElement('div');
    row.classList.add('row');
    row.getBoundingClientRect = () => {
      const top = panel.childNodes.indexOf(row) * 50 - panel.scrollTop;
      return { top, bottom: top + 50, width: 200, height: 50, left: 0, right: 200 };
    };
    return row;
  });
  panel.append(...items);
  const feed = new TinySmartScroller(panel, { debounceTime: 5, querySelector: '.row' });
  const mutations = MutationObserver.latest;
  const resize = ResizeObserver.latest;
  t.equal(feed.isAtTop(), true, 'Initial top flag');
  t.equal(feed.isAtCustomTop(), true, 'Initial custom top flag');
  t.equal(feed.getLastKnownScrollBottomOffset(), 400, 'Initial bottom distance');
  t.equal(feed.isVisible(items[0]), true, 'First row starts visible');
  let visibility;
  feed.on('onScrollBoundary', (data) => {
    visibility = data.scrollCache.get(items[0]);
  });
  panel.scrollTop = 200;
  panel.dispatchEvent('scroll');
  t.equal(feed.isScrollPaused(), true, 'Stop following before debounce');
  await sleep(20);
  t.equal(visibility.oldIsVisible, true, 'Preserve the previously published visibility');
  t.equal(visibility.isVisible, false, 'Publish the new visibility');
  const insert = () => {
    const newRow = new TinyElement('div');
    panel.prepend(newRow);
    panel.scrollHeight += 50;
    return newRow;
  };
  const change = () => mutations.fire({ type: 'childList', target: panel });
  const excluded = insert();
  change();
  t.equal(panel.scrollTop, 250, 'Keep the first visible row fixed on prepend');
  t.equal(feed.getElemAmount(), 10, 'Only count selector matches');
  t.equal(resize.targets.has(excluded), false, 'Exclude nonmatching children from resize tracking');
  insert();
  panel.scrollTop += 50;
  change();
  t.equal(panel.scrollTop, 300, 'Do not compensate twice for browser anchoring');
  panel.scrollTop = 500;
  panel.dispatchEvent('scroll');
  await sleep(20);
  panel.scrollTop = 100;
  panel.dispatchEvent('scroll');
  panel.append(new TinyElement('div'));
  panel.scrollHeight += 50;
  change();
  t.equal(panel.scrollTop, 100, 'An append during debounce preserves the reader position');
  await sleep(20);
  let fixes = 0;
  const fix = feed._fixScroll.bind(feed);
  feed._fixScroll = (...args) => {
    fixes++;
    return fix(...args);
  };
  const attribute = (attributeName) =>
    mutations.fire({ type: 'attributes', attributeName, target: items[0] });
  feed.addAttributeFilter('title');
  attribute('title');
  t.equal(fixes, 1, 'Apply new attributes immediately');
  feed.removeAttributeFilter('class');
  attribute('class');
  t.equal(fixes, 1, 'Stop tracking removed attributes');
  attribute('data-read');
  t.equal(fixes, 2, 'Match the data attribute prefix');
  feed.resetAttributeFilters();
  attribute('title');
  t.equal(fixes, 2, 'Reset removes tracked attributes');
  feed.resetAttributeFilters(true);
  const media = new TinyElement('video');
  media.classList.add('row');
  panel.append(media);
  change();
  t.equal(media._listeners.load.size, 1, 'Listen to matching media once');
  feed.removeLoadTag('VIDEO');
  t.equal(media._listeners.load.size, 0, 'Removing a tag disconnects live media');
  feed.resetLoadTags(true);
  t.equal(media._listeners.load.size, 1, 'Restoring load tags reconnects live media');
  panel.removeChild(media);
  change();
  t.equal(resize.targets.has(media), false, 'Unobserve removed rows');
  t.equal(media._listeners.load.size, 0, 'Detach load listeners on removal');
  panel.append(media);
  change();
  for (const bad of [
    null,
    {},
    { height: 'bad', width: 0 },
    { height: NaN, width: 0 },
    { height: 1, width: Infinity },
  ]) {
    const invalid = () => bad;
    feed.onSize(invalid);
    t.throws(() => feed._fixScroll([items[0]]), 'Reject invalid size results');
    feed.offSize(invalid);
  }
  resize.resize(items[0], 50);
  const shrink = () => ({ height: -5, width: 0 });
  feed.onSize(shrink);
  resize.resize(items[0], 45);
  t.equal(panel.scrollTop, 95, 'Allow finite negative size deltas');
  feed.offSize(shrink);
  feed.destroy();
  t.equal(media._listeners.load.size, 0, 'No media callbacks after destroy');
  for (const name of ['onScrollBoundary', 'onExtraScrollBoundary']) {
    const disposable = new TinySmartScroller(panel, { observeMutations: false });
    disposable.once(name, () => disposable.destroy());
    disposable._onScroll();
    t.equal(disposable.isDestroyed(), true, 'Safe disposal in ' + name);
  }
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
