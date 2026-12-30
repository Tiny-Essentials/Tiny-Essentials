import TinySmartScroller from '../../dist/v1/libs/html/scroll/TinySmartScroller.mjs';
import TinyAfterScrollWatcher from '../../dist/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs';
import TinyScrollbar, {
  type TinyScrollbarOptions,
} from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
const options: TinyScrollbarOptions = { side: 'left', width: 8, hideNative: false };
const instance: TinyScrollbar = new TinyScrollbar(options).mount(document.body);
const active: HTMLElement | null = instance.activeElement;
const mounted: boolean = instance.mount(document).mounted;
instance.hide();
instance.unmount();
instance.mount(document);
const releaseScroll: () => void = instance.watchScroll(window, (event) => {
  const original: Event = event;
});
const disposed: boolean = instance.destroyed;
new TinyScrollbar({
  classNames: { layer: 'wrap', bar: 'axis', thumb: 'thumb', button: '', corner: 'join' },
});
// @ts-expect-error Only generated part keys are supported.
new TinyScrollbar({ classNames: { handle: 'thumb' } });
// @ts-expect-error An event callback receives the original event.
instance.watchScroll(document.body, (event: string) => {});
// @ts-expect-error Only vertical edges are supported.
new TinyScrollbar({ side: 'top' });
// @ts-expect-error Pass a resolved element.
instance.mount('#panel');
instance.show();
instance.refresh();
instance.destroy();
new TinyScrollbar({
  height: 16,
  horizontalSide: 'top',
  trackClick: 'jump',
  customize(element, part, axis, target) {
    if (part === 'thumb' && axis === 'horizontal') element.title = target.id;
    // @ts-expect-error Only element properties are available.
    element.unknownMethod();
  },
});
// @ts-expect-error Unsupported track action
new TinyScrollbar({ trackClick: 'drag' });
new TinyScrollbar({ nested: false }).mount(document.body);
new TinyScrollbar({
  selector: '.pane',
  filter: (element) => element.dataset.enabled === 'true',
}).mount();
// @ts-expect-error The predicate must return a boolean.
new TinyScrollbar({ filter: () => 1 });
// @ts-expect-error Selectors must be CSS strings.
new TinyScrollbar({ selector: 42 });
new TinyScrollbar({ zIndex: 'auto' });
new TinyScrollbar({ zIndex: -2 });
// @ts-expect-error CSS keywords other than auto are unsupported.
new TinyScrollbar({ zIndex: 'inherit' });
const sizing: import('../../dist/v1/libs/html/scroll/TinyScrollbar.mjs').TinyScrollbarSizing = {
  thumbSize: '27.5%',
  buttons: false,
  trackInset: 4,
};
new TinyScrollbar({
  vertical: sizing,
  horizontal: { thumbSize: 20, thumbThickness: 9, trackThickness: 5 },
  maxThumb: 80,
});
new TinyScrollbar({ thumbSize: 'auto' });
// @ts-expect-error Pixel lengths use numbers.
new TinyScrollbar({ thumbSize: '10px' });
// @ts-expect-error Axis sizing only accepts numbers for thickness.
new TinyScrollbar({ vertical: { thumbThickness: 'wide' } });
import type {
  TinyScrollbarPreset,
  TinyScrollbarTheme,
} from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
const preset: TinyScrollbarPreset = 'minimal';
const theme: TinyScrollbarTheme = { thumb: 'teal', hover: 'cyan', radius: '3px' };
new TinyScrollbar(preset);
new TinyScrollbar({ preset: 'simple', theme, horizontal: { theme: { thumbShadow: 'none' } } });
// @ts-expect-error Unknown preset.
new TinyScrollbar('unknown');
// @ts-expect-error Theme values are CSS strings.
new TinyScrollbar({ theme: { radius: 12 } });
// @ts-expect-error Geometry belongs in sizing options.
new TinyScrollbar({ vertical: { theme: { width: '5px' } } });
new TinyScrollbar({
  preset: 'minimal',
  background: 'linear-gradient(red,blue)',
  theme: { corner: 'transparent', buttonBg: 'navy' },
  vertical: { theme: { bar: 'plum' } },
});
// @ts-expect-error Backgrounds use CSS strings.
new TinyScrollbar({ background: 42 });
import type {
  TinyScrollbarCondition,
  TinyScrollbarGroup,
  TinyScrollbarRule,
} from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
const condition: TinyScrollbarCondition = {
  all: [
    { selector: 'section' },
    { any: [{ test: (el, { root, dx, dy }) => root.contains(el) && dx + dy > 100 }] },
  ],
  not: { selector: '[hidden]' },
};
const rules: readonly TinyScrollbarRule[] = [
  { options: 'simple' },
  { root: document.body, when: condition, options: { theme: { bar: 'navy' } } },
];
const group: TinyScrollbarGroup = TinyScrollbar.create(rules, document);
const owner: TinyScrollbar | null = TinyScrollbar.ownerOf(document.body);
group.instances[0].refresh();
group.refresh();
group.destroy();
// @ts-expect-error Only HTML elements can own controls.
TinyScrollbar.ownerOf(document);
// @ts-expect-error Conditions must return booleans.
TinyScrollbar.create([{ when: { test: () => 42 } }]);
// @ts-expect-error Each child of any must be a condition.
TinyScrollbar.create([{ when: { any: ['invalid'] } }]);
// @ts-expect-error Group membership is read-only.
group.instances.push(instance);
new TinyScrollbar({ root: document.body, nested: false });
TinyScrollbar.create(rules, document, { strict: false });
TinyScrollbar.create(rules, document.body, { strict: true });
// @ts-expect-error Strict is a boolean.
TinyScrollbar.create(rules, document, { strict: 'false' });
// @ts-expect-error Constructor roots are DOM targets.
new TinyScrollbar({ root: '#panel' });
// @ts-expect-error Put the root on the group rule, not its options.
TinyScrollbar.create([{ options: { root: document } }]);

const pluginBar = new TinyScrollbar({
  root: document,
  on: {
    beforeMove(request) {
      request.value = Math.min(request.max, 50);
      request.cancel = request.source === 'keyboard';
      // @ts-expect-error The previous position is numeric.
      request.previous.toUpperCase();
    },
  },
});
pluginBar
  .on('draw', (layout) => {
    const position: number = layout.value;
    layout.thumb.style.opacity = String(position / layout.max);
  })
  .once('axisCreate', ({ thumb, signal }) => thumb.addEventListener('focus', () => {}, { signal }));
pluginBar.on('scroll', (target, event) => {
  const scrolled: HTMLElement = target;
  const native: Event = event;
});
pluginBar.emit('attach', document.body, document.createElement('div'));
// @ts-expect-error Unknown event names must not fall through to Node overloads.
pluginBar.on('bogus', () => {});
// @ts-expect-error A mount also supplies a layer and signal.
pluginBar.emit('mount', document);
// @ts-expect-error The first scroll argument is the panel, not a string.
pluginBar.on('scroll', (target: string) => {});
// @ts-expect-error Constructor callbacks use the same closed event map.
new TinyScrollbar({ on: { bogus() {} } });

const smart = new TinySmartScroller(document.body, {
  scrollbar: pluginBar,
  initialPosition: 'top',
});
new TinySmartScroller(window, { initialPosition: 'bottom', autoScrollBottom: false });
new TinySmartScroller(document.body, { initialPosition: 'preserve' });
// @ts-expect-error Correction directions are separate from startup positions.
new TinySmartScroller(document.body, { initialPosition: 'bottom-to-top' });
const watched = new TinyAfterScrollWatcher(window, { scrollbar: pluginBar, inactivityTime: 120 });
const viewport: Window = watched.scrollTarget;
new TinyAfterScrollWatcher(document.body, 50);
const unsubscribe: () => void = pluginBar.watchDrag(window, (active) => {
  const dragging: boolean = active;
});
// @ts-expect-error Inject an instance, not a preset.
new TinySmartScroller(document.body, { scrollbar: 'classic' });
// @ts-expect-error An options object is not a mounted or mountable instance.
new TinyAfterScrollWatcher(document.body, { scrollbar: { width: 10 } });
// @ts-expect-error Delays are numeric.
new TinyAfterScrollWatcher(window, { inactivityTime: '50' });

const rowScroller = new TinySmartScroller(document.body, {
  querySelector: '.row',
  attributeFilter: new Set(['data-*', 'class']),
  preserveScrollOnLayoutShift: true,
  correctionDirection: 'bottom-to-top',
  preservePositionOnly: true,
});
const positionOnly: boolean = rowScroller.preservePositionOnly;
rowScroller.preservePositionOnly = false;
// @ts-expect-error The mode requires a boolean.
rowScroller.preservePositionOnly = 1;
// @ts-expect-error String flags are invalid.
new TinySmartScroller(document.body, { preservePositionOnly: 'false' });
const direction: 'top-to-bottom' | 'bottom-to-top' | 'center' = rowScroller.correctionDirection;
new TinySmartScroller(document.body, { correctionDirection: 'center' });
rowScroller.correctionDirection = 'center';
rowScroller.correctionDirection = 'top-to-bottom';
// @ts-expect-error Only vertical correction directions are supported.
rowScroller.correctionDirection = 'left';
// @ts-expect-error Use a direction string.
new TinySmartScroller(document.body, { correctionDirection: true });
rowScroller.onSize((row, { old, now }, count) => {
  const element: Element = row;
  return count.old === count.now ? { height: now.height - old.height, width: 0 } : undefined;
});
// @ts-expect-error Resize deltas require numeric dimensions.
rowScroller.onSize(() => ({ height: 'broken', width: 0 }));
const after = new TinyAfterScrollWatcher(document.body, { inactivityTime: 10 });
after.onScroll((event) => {
  const original: Event = event;
});
// @ts-expect-error A scroll callback receives an event.
after.onScroll((event: string) => {});
