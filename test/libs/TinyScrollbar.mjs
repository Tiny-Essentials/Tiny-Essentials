import { EventEmitter } from 'events';
import TinyScrollbar from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testScrollbar() {
  const t = new TestRunner('TinyScrollbar');
  for (const options of [
    { width: 0 },
    { minThumb: NaN },
    { side: 'top' },
    { zIndex: 1.2 },
    { thumbSize: '0%' },
    { thumbSize: '101%' },
    { thumbSize: '10px' },
    { trackThickness: -1 },
    { thumbThickness: 0 },
    { trackInset: -1 },
    { maxThumb: 10, vertical: { minThumb: 20 } },
    { horizontal: { buttonSize: 0 } },
  ]) {
    t.throws(() => new TinyScrollbar(options), 'Reject invalid geometry');
  }
  const parts = new Map();
  const bar = new TinyScrollbar({
    side: 'left',
    horizontalSide: 'top',
    step: 25,
    customize(el, part, axis) {
      parts.set(axis + '-' + part, el);
    },
  });
  t.equal(bar.mount(null), bar, 'Mount without a DOM');
  t.equal(bar.mounted, false, 'No listeners without a DOM');
  let paint, notify;
  const win = Object.assign(new EventTarget(), {
    AbortController,
    cancelAnimationFrame() {},
    MutationObserver: class {
      constructor(fn) {
        notify = fn;
      }
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame(fn) {
      paint = fn;
      return 1;
    },
    innerWidth: 300,
    innerHeight: 500,
    getComputedStyle: (el) => ({ ...el.style, overflowY: 'auto', overflowX: 'auto' }),
  });
  const createElement = () =>
    Object.assign(new EventTarget(), {
      hidden: false,
      cloneNode: () => createElement(),
      getBoundingClientRect() {
        return {
          left: 0,
          top: 0,
          right: 300,
          bottom: 500,
          width: this.clientWidth,
          height: this.clientHeight,
        };
      },
      hasAttribute() {
        return false;
      },
      after(node) {
        doc.body.append(node);
        this.nextSibling = node;
      },
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      closest() {
        return null;
      },
      style: {
        setProperty(k, v) {
          this[k] = v;
        },
      },
      dataset: {},
      children: [],
      attributes: new Map(),
      clientWidth: 250,
      clientHeight: 450,
      append(node) {
        this.children.push(node);
        node.parentElement = this;
      },
      prepend(node) {
        this.children.unshift(node);
        node.parentElement = this;
      },
      remove() {
        const list = this.parentElement.children;
        list.splice(list.indexOf(this), 1);
      },
      setAttribute(k, v) {
        this.attributes.set(k, v);
      },
      removeAttribute(k) {
        this.attributes.delete(k);
      },
      querySelectorAll() {
        return [];
      },
      contains() {
        return false;
      },
    });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    body: createElement(),
    head: createElement(),
    createElement,
  });
  const page = Object.assign(createElement(), {
    ownerDocument: doc,
    id: 'page',
    clientHeight: 500,
    clientWidth: 300,
    scrollWidth: 900,
    scrollLeft: 0,
    scrollHeight: 2000,
    scrollTop: 0,
    isConnected: true,
    getBoundingClientRect: () => ({}),
  });
  doc.documentElement = doc.scrollingElement = page;
  bar.mount(doc).mount(doc);
  t.equal(doc.body.children.length, 1, 'Remount replaces the overlay');
  t.equal(doc.head.children.length, 1, 'Single scoped stylesheet');
  t.equal(
    parts.get('vertical-thumb').style.height,
    '113px',
    'Default rounds visible height fraction',
  );
  t.equal(
    parts.get('horizontal-thumb').style.width,
    '83px',
    'Default rounds visible width fraction',
  );
  t.equal(parts.size, 11, 'All parts exposed to theme');
  t.equal(parts.get('null-corner').hidden, false, 'Both axes share a corner');
  t.equal(parts.get('vertical-bar').style.left, '0px', 'Left edge');
  t.equal(parts.get('horizontal-bar').style.top, '0px', 'Top edge');
  t.equal(parts.get('horizontal-thumb').attributes.get('aria-valuemax'), '600', 'Horizontal range');
  parts
    .get('vertical-bar')
    .dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 2, deltaMode: 1 }));
  t.equal(page.scrollTop, 32, 'Normalize wheel lines');
  parts.get('horizontal-increment').dispatchEvent(new Event('click'));
  t.equal(page.scrollLeft, 25, 'Horizontal step');
  parts.get('horizontal-thumb').dispatchEvent(Object.assign(new Event('keydown'), { key: 'End' }));
  t.equal(page.scrollLeft, 600, 'End key');
  t.equal(bar.activeElement, page, 'Interaction selects panel');
  bar.hide();
  t.equal(doc.body.children[0].hidden, true, 'Hide controls');
  bar.show();
  t.equal(doc.body.children[0].hidden, false, 'Show controls');
  bar.unmount();
  bar.unmount();
  parts.get('vertical-increment').dispatchEvent(new Event('click'));
  t.equal(page.scrollTop, 32, 'Listeners removed');
  t.equal(page.attributes.size, 0, 'Native bars restored');
  t.equal(doc.head.children.length, 0, 'Styles removed');
  t.equal(doc.body.children.length, 0, 'Overlay removed');
  const child = Object.assign(createElement(), {
    ownerDocument: doc,
    id: 'child',
    clientWidth: 100,
    clientHeight: 100,
    scrollWidth: 100,
    scrollHeight: 100,
    scrollTop: 0,
    isConnected: true,
    getBoundingClientRect: () => ({}),
  });
  page.querySelector = () => child;
  page.querySelectorAll = (selector) => (selector === '*' || selector === '.list' ? [child] : []);
  const change = () => {
    notify([{ target: child }]);
    paint();
  };
  const count = () => doc.body.children.reduce((n, node) => n + node.children.length, 0);
  bar.mount(doc);
  t.equal(count(), 1, 'No controls without overflow');
  paint = null;
  notify([{ target: { nodeType: 1, closest: () => doc.body.children[0] } }]);
  t.equal(paint, null, 'Ignore updates from sibling overlays');
  child.style.position = 'relative';
  child.style.zIndex = '7';
  child.scrollHeight = 200;
  change();
  t.equal(count(), 2, 'Discover new overflow automatically');
  t.equal(
    doc.body.children[1].children[0].children.length,
    1,
    'Only the overflowing axis is attached',
  );
  t.equal(doc.body.children[1].style.zIndex, '7', 'Positioned target level');
  child.style.zIndex = '-2';
  change();
  t.equal(doc.body.children[1].style.zIndex, '-2', 'Update negative stacking level');
  child.style.position = 'static';
  change();
  t.equal(doc.body.children[1].style.zIndex, 'auto', 'Ignore ineffective static z-index');
  bar.hide();
  t.equal(doc.body.children[1].hidden, true, 'Hide local layer');
  bar.show();
  t.equal(doc.body.children[1].hidden, false, 'Reveal local layer');
  child.scrollWidth = 200;
  change();
  t.equal(doc.body.children[1].children[0].children.length, 3, 'Add second axis and corner');
  child.scrollHeight = 100;
  child.scrollWidth = 100;
  change();
  t.equal(count(), 1, 'Remove empty panel');
  t.equal(child.attributes.size, 0, 'Remove native suppression');
  child.scrollHeight = 200;
  change();
  t.equal(count(), 2, 'Recreate when content grows again');
  bar.destroy();
  const manual = new TinyScrollbar({ zIndex: 42 }).mount(doc);
  t.equal(doc.body.children.length, 1, 'Fixed override shares one layer');
  t.equal(doc.body.children[0].style.zIndex, '42', 'Explicit override');
  manual.destroy();
  const single = new TinyScrollbar({ nested: false }).mount(page);
  t.equal(count(), 1, 'Root only');
  single.destroy();
  const filtered = new TinyScrollbar({
    selector: '.list',
    filter: (el) => el.dataset.enabled === 'yes',
  }).mount(page);
  t.equal(count(), 1, 'Root bypasses descendant filter');
  child.dataset.enabled = 'yes';
  change();
  t.equal(count(), 2, 'Filter reacts to attribute change');
  child.isConnected = false;
  change();
  t.equal(count(), 1, 'Detached descendants released');
  filtered.destroy();
  const themed = new TinyScrollbar({
    width: 20,
    height: 18,
    trackThickness: 3,
    thumbThickness: 9,
    trackInset: 5,
    vertical: { thumbSize: 60, buttons: false },
    horizontal: { thumbSize: '25%', maxThumb: 55, thumbThickness: 12 },
    customize(el, part, axis) {
      parts.set(axis + '-' + part, el);
    },
  });
  parts.clear();
  themed.mount(doc);
  const v = parts.get('vertical-thumb'),
    h = parts.get('horizontal-thumb');
  t.equal(v.style.height, '60px', 'Fixed thumb length');
  t.equal(h.style.width, '55px', 'Percentage respects maximum');
  t.equal(h.style.left, '195px', 'End of horizontal travel');
  t.equal(parts.has('vertical-increment'), false, 'Independent button visibility');
  t.equal(parts.get('vertical-bar').style.width, '20px', 'Thumb does not resize the bar');
  t.equal(
    parts.get('horizontal-bar').style['--ts-thumb-thickness'],
    '12px',
    'Independent thickness',
  );
  t.equal(parts.get('vertical-track').style.marginBlock, '5px', 'Rail end inset');
  parts.get('horizontal-track').clientWidth = 100;
  parts.get('vertical-track').clientHeight = 30;
  page.scrollTop = 1500;
  themed.refresh();
  paint();
  t.equal(h.style.width, '25px', 'Percentage follows measured rail');
  t.equal(v.style.height, '27px', 'Oversized thumb leaves travel');
  t.equal(v.style.top, '3px', 'Short rail reaches the end');
  parts.get('vertical-track').clientHeight = 450;
  themed.refresh();
  paint();
  t.equal(v.style.height, '60px', 'Requested size restored when space returns');
  themed.destroy();
  t.throws(() => new TinyScrollbar('missing'), 'Reject unknown shorthand');
  t.throws(() => new TinyScrollbar({ preset: 'missing' }), 'Reject unknown preset');
  for (const name of ['classic', 'simple', 'minimal']) {
    const instance = new TinyScrollbar(name).mount(doc);
    const layer = doc.body.children[0];
    t.equal(layer.dataset.preset, name, 'Apply ' + name + ' shorthand');
    t.equal(
      layer.children[0].children[0].children.length,
      name === 'classic' ? 3 : 1,
      'Button defaults for ' + name,
    );
    instance.destroy();
    const gradient = 'linear-gradient(red, blue)';
    const painted = new TinyScrollbar({ preset: name, background: gradient }).mount(doc);
    const style = doc.body.children[0].style;
    t.equal(style['--ts-bar'], gradient, name + ' background');
    t.equal(style['--ts-corner'], gradient, name + ' corner inherits background');
    t.equal(style['--ts-track'], undefined, name + ' preserves rail default');
    painted.destroy();
  }
  parts.clear();
  const theme = {
    corner: 'plum',
    buttonBg: 'teal',
    track: 'pink',
    thumb: 'navy',
    thumbShadow: '0 1px 3px black',
  };
  const custom = new TinyScrollbar({
    preset: 'minimal',
    theme,
    thumbColor: 'blue',
    background: 'transparent',
    buttons: true,
    trackInset: 0,
    horizontal: { buttons: false, theme: { bar: 'black', thumb: 'gold', hover: 'lime' } },
    customize(el, part, axis) {
      parts.set(axis + '-' + part, el);
    },
  });
  theme.thumbShadow = 'none';
  custom.mount(doc);
  const shared = doc.body.children[0].style;
  t.equal(shared['--ts-bar'], 'transparent', 'Transparent bar');
  t.equal(shared['--ts-corner'], 'plum', 'Explicit corner wins');
  t.equal(shared['--ts-button-bg'], 'teal', 'Independent button background');
  t.equal(shared['--ts-track'], 'pink', 'Independent track background');
  t.equal(parts.get('horizontal-bar').style['--ts-bar'], 'black', 'Axis background wins');
  t.equal(
    doc.body.children[0].style['--ts-thumb'],
    'blue',
    'Color shorthand overrides shared theme',
  );
  t.equal(
    doc.body.children[0].style['--ts-thumb-shadow'],
    '0 1px 3px black',
    'Snapshot reusable theme',
  );
  t.equal(parts.get('horizontal-bar').style['--ts-thumb'], 'gold', 'Axis-specific thumb');
  t.equal(parts.get('horizontal-bar').style['--ts-hover'], 'lime', 'Axis-specific state');
  t.equal(parts.has('vertical-increment'), true, 'Restore buttons over minimal preset');
  t.equal(parts.has('horizontal-increment'), false, 'Axis settings override shared options');
  t.equal(parts.get('vertical-track').style.marginBlock, '0px', 'Preserve zero inset override');
  custom.destroy();
  page.clientHeight = 200;
  page.scrollTop = 0;
  const automatic = new TinyScrollbar({
    thumbSize: 'auto',
    horizontal: { minThumb: 25, maxThumb: 60 },
    customize(el, part, axis) {
      parts.set(axis + '-' + part, el);
    },
  }).mount(doc);
  const rail = parts.get('vertical-track');
  const thumb = parts.get('vertical-thumb');
  rail.clientHeight = 164;
  // Chromium headless reference, 200 px viewport and 164 px usable rail.
  for (const [content, expected] of [
    [201, 163],
    [205, 160],
    [300, 109],
    [400, 82],
    [800, 41],
    [2000, 17],
    [20000, 17],
  ]) {
    page.scrollHeight = content;
    change();
    t.equal(thumb.style.height, expected + 'px', 'Auto height for ' + content + ' px of content');
  }
  t.equal(parts.get('horizontal-thumb').style.width, '60px', 'Explicit auto maximum');
  page.scrollWidth = 30000;
  page.scrollHeight = 400;
  page.clientHeight = 300;
  change();
  t.equal(parts.get('horizontal-thumb').style.width, '25px', 'Explicit auto minimum');
  t.equal(thumb.style.height, '123px', 'Auto responds to viewport resize');
  rail.clientHeight = 10;
  change();
  t.equal(thumb.style.height, '9px', 'Short auto rail retains drag travel');
  automatic.destroy();
  const first = new TinyScrollbar({ root: page, nested: false, preset: 'minimal' });
  t.equal(TinyScrollbar.ownerOf(page), first, 'Constructor mounts an explicit root');
  const second = new TinyScrollbar('simple');
  t.throws(() => second.mount(doc), 'Reject duplicate deferred mount');
  t.equal(second.mounted, false, 'Rejected mount remains unmounted');
  t.throws(() => new TinyScrollbar({ root: page }), 'Reject duplicate at construction');
  t.equal(count(), 1, 'Only the original panel exists');
  first.hide();
  t.throws(() => TinyScrollbar.create([{}], doc), 'Hidden instance still occupies the element');
  first.show();
  first.mount(page);
  t.equal(TinyScrollbar.ownerOf(page), first, 'Self remount allowed');
  t.equal(page.attributes.size, 1, 'Only one native suppression marker');
  t.throws(
    () => TinyScrollbar.create([], doc, { strict: 'false' }),
    'Reject nonboolean strict flag',
  );
  child.isConnected = true;
  child.scrollHeight = 200;
  t.throws(
    () => TinyScrollbar.create([{ root: page }, { root: child }], doc),
    'Strict group rolls back on a later collision',
  );
  t.equal(TinyScrollbar.ownerOf(child), null, 'Group rollback releases free target');
  t.equal(doc.head.children.length, 1, 'Failed mounts leave no styles');
  t.equal(TinyScrollbar.ownerOf(page), first, 'Strict mode preserves original instance');
  const skipped = TinyScrollbar.create([{ options: 'simple' }], doc, { strict: false });
  t.equal(TinyScrollbar.ownerOf(page), first, 'Non-strict mode skips occupied target');
  t.equal(
    TinyScrollbar.ownerOf(child),
    skipped.instances[0],
    'Non-strict mode continues on free descendant',
  );
  t.equal(count(), 2, 'One panel per target');
  skipped.refresh();
  paint();
  t.equal(TinyScrollbar.ownerOf(page), first, 'Refresh cannot steal an occupied element');
  skipped.destroy();
  second.mount(child);
  t.throws(() => second.mount(doc), 'Conflicting remount rejected');
  t.equal(TinyScrollbar.ownerOf(child), second, 'Failed remount preserves previous target');
  second.destroy();
  first.unmount();
  child.isConnected = false;
  page.matches = (selector) => {
    if (selector === '[') throw new SyntaxError('Invalid selector');
    return selector === '#page';
  };
  let enabled = true;
  const group = TinyScrollbar.create(
    [
      { options: 'simple' },
      { when: { test: () => enabled }, options: 'minimal' },
      {
        root: page,
        when: {
          all: [
            { selector: '#page' },
            {
              any: [
                { selector: '.never' },
                { test: (el, { root, dx, dy }) => enabled && el === root && dx > 0 && dy === 100 },
              ],
            },
          ],
          not: { selector: '.disabled' },
        },
        options: { thumbColor: 'gold' },
      },
    ],
    doc,
  );
  t.equal(group.instances.length, 3, 'One instance per rule');
  t.equal(TinyScrollbar.ownerOf(page), group.instances[2], 'Nested criteria match the root');
  t.equal(count(), 1, 'Overlapping rules in one installation share the registry');
  enabled = false;
  group.instances[2].refresh();
  paint();
  t.equal(TinyScrollbar.ownerOf(page), group.instances[0], 'Skip stale matches in one handoff');
  enabled = true;
  group.instances[2].refresh();
  paint();
  t.equal(TinyScrollbar.ownerOf(page), group.instances[2], 'Reacquire on a later match');
  group.destroy();
  group.destroy();
  t.equal(TinyScrollbar.ownerOf(page), null, 'Group teardown releases all rules');
  first.mount(doc);
  t.throws(
    () =>
      TinyScrollbar.create([{ when: { selector: '[' } }, { options: 'simple' }], doc, {
        strict: false,
      }),
    'Invalid selector aborts the group',
  );
  t.equal(TinyScrollbar.ownerOf(page), first, 'Failed installation releases earlier matches');
  t.equal(doc.head.children.length, 1, 'No stylesheet leaked after failed installation');
  first.destroy();
  t.equal(TinyScrollbar.ownerOf(page), null, 'Last owner releases the element');
  t.equal(page.attributes.size, 0, 'No markers remain after handoff');
  t.equal(doc.body.children.length, 0, 'All layers removed');
  const history = [];
  const signals = [];
  const plugin = new TinyScrollbar({
    root: doc,
    nested: false,
    on: {
      mount(root, layer, signal) {
        history.push('mount');
        signals.push(signal);
      },
      scan(targets) {
        history.push('scan:' + targets.length);
      },
      attach() {
        history.push('attach');
      },
      part(node, name, axis) {
        parts.set(axis + '-' + name, node);
      },
      axisCreate({ axis, signal }) {
        history.push(axis);
        signals.push(signal);
      },
      draw({ axis, max }) {
        if (axis === 'vertical') history.push('draw:' + max);
      },
      activeChange(target) {
        history.push(target ? 'active' : 'inactive');
      },
      move({ source, value }) {
        history.push(source + ':' + value);
      },
      detach() {
        history.push('detach');
      },
      destroy() {
        history.push('destroy');
      },
    },
  });
  t.equal(EventEmitter.prototype.isPrototypeOf(plugin), true, 'Native EventEmitter instance');
  t.equal(
    history.join(','),
    'mount,scan:1,attach,vertical,horizontal,draw:100',
    'Automatic mount listeners precede initial scan',
  );
  history.length = 0;
  page.scrollTop = 0;
  plugin.once('beforeMove', (request) => {
    request.cancel = true;
  });
  const increment = () => parts.get('vertical-increment').dispatchEvent(new Event('click'));
  increment();
  t.equal(page.scrollTop, 0, 'Canceled action skips the target write');
  t.equal(history.length, 0, 'Canceled action skips activation and move');
  plugin.once('beforeMove', (request) => {
    request.value = 150;
  });
  increment();
  t.equal(history.join(','), 'active,increment:100', 'Clamp after plugin edits');
  t.equal(plugin.listenerCount('beforeMove'), 0, 'Once listeners are consumed');
  const record = () => history.push('refresh');
  plugin.on('refresh', record);
  plugin.refresh();
  plugin.off('refresh', record);
  plugin.refresh();
  plugin.on('hide', () => history.push('hide')).on('show', () => history.push('show'));
  plugin.hide();
  plugin.hide();
  plugin.show();
  plugin.show();
  plugin.once('axisRemove', ({ signal }) => history.push(signal.aborted ? 'removed' : 'live'));
  plugin.destroy();
  plugin.destroy();
  t.equal(
    history.join(','),
    'active,increment:100,refresh,inactive,hide,show,removed,detach,destroy',
    'Visibility changes and release fire once',
  );
  t.equal(
    signals.every((signal) => signal.aborted),
    true,
    'Mount and axis signals expire on destroy',
  );
  t.equal(plugin.destroyed, true, 'Final destroy state');
  t.equal(plugin.listenerCount('move'), 0, 'Disposal clears plugin subscriptions');
  for (const action of [
    () => plugin.mount(doc),
    () => plugin.unmount(),
    () => plugin.refresh(),
    () => plugin.hide(),
    () => plugin.show(),
    () => plugin.activeElement,
    () => plugin.watchDrag(page, () => {}),
    () => plugin.watchScroll(page, () => {}),
  ]) {
    t.throws(action, 'Disposed operations reject reuse');
  }
  const conflictOwner = new TinyScrollbar({ root: doc, nested: false });
  let conflict;
  const conflictGroup = TinyScrollbar.create(
    [
      {
        options: {
          nested: false,
          on: {
            conflict(target, owner, strict) {
              conflict = [target, owner, strict];
            },
          },
        },
      },
    ],
    doc,
    { strict: false },
  );
  t.equal(conflict?.[0], page, 'Conflict includes the occupied element');
  t.equal(conflict?.[1], conflictOwner, 'Conflict includes the installed owner');
  t.equal(conflict?.[2], false, 'Conflict reports skip mode');
  conflictGroup.destroy();
  conflictOwner.on('axisRemove', () => {
    throw new Error('plugin failed');
  });
  t.throws(() => conflictOwner.destroy(), 'Report throwing cleanup listeners');
  t.equal(doc.body.children.length, 0, 'Throwing listeners leave no layers');
  t.equal(page.attributes.size, 0, 'Throwing listeners release native bars');
  t.equal(TinyScrollbar.ownerOf(page), null, 'Throwing listeners release ownership');
  t.throws(
    () =>
      new TinyScrollbar({
        root: doc,
        nested: false,
        on: {
          axisCreate() {
            throw new Error('plugin failed');
          },
        },
      }),
    'Failing axis initialization aborts mount',
  );
  t.equal(TinyScrollbar.ownerOf(page), null, 'Rollback after plugin setup error');
  t.equal(doc.body.children.length, 0, 'Rollback removes failed plugin layers');
  const classNames = {
    layer: 'custom-layer',
    panel: 'custom-panel',
    bar: 'rail-box',
    track: 'slot',
    thumb: 'knob',
    button: 'step',
    increment: 'more',
    decrement: 'less',
    corner: 'join',
  };
  const named = new TinyScrollbar({
    classNames,
    className: 'theme',
    nested: false,
    on: {
      part(node, name, axis) {
        parts.set(axis + '-' + name, node);
      },
    },
  });
  classNames.thumb = 'mutated';
  const deliveries = [];
  const off = named.watchScroll(page, (event) => deliveries.push(event));
  page.dispatchEvent(new Event('scroll'));
  named.mount(doc);
  const layer = doc.body.children[0];
  t.equal(layer.className, 'custom-layer theme', 'Layer name composes with theme classes');
  t.equal(layer.children[0].className, 'custom-panel', 'Custom panel');
  for (const [key, name] of Object.entries({
    'vertical-track': 'slot',
    'vertical-bar': 'rail-box',
    'vertical-thumb': 'knob',
    'horizontal-increment': 'step more',
    'horizontal-decrement': 'step less',
    'null-corner': 'join',
  })) {
    t.equal(parts.get(key).className, name, 'Class for ' + key);
  }
  const original = new Event('scroll');
  doc.dispatchEvent(original);
  t.equal(deliveries[1], original, 'Document event forwarded by owner');
  page.dispatchEvent(new Event('scroll'));
  t.equal(deliveries.length, 2, 'No direct listener while panel is owned');
  named.unmount();
  page.dispatchEvent(new Event('scroll'));
  t.equal(deliveries.length, 3, 'Restore native fallback on unmount');
  named.mount(doc);
  doc.dispatchEvent(new Event('scroll'));
  t.equal(deliveries.length, 4, 'Remount resumes forwarding');
  named.destroy();
  page.dispatchEvent(new Event('scroll'));
  t.equal(deliveries.length, 5, 'Borrowers retain native scrolling after disposal');
  off();
  page.dispatchEvent(new Event('scroll'));
  t.equal(deliveries.length, 5, 'Unsubscribe after disposal');
  t.throws(() => new TinyScrollbar({ classNames: { thumb: 7 } }), 'Reject invalid CSS names');
  return t.summary();
}
