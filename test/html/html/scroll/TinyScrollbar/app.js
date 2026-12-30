import { isValidObj } from '/src/v1/basics/objChecker.mjs';
import * as mod from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
import runSuite from './suite.js';

const TinyScrollbar = mod.default;
/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));
const input = (id) => el(id).value;
const node = (tag, text = '', name = '') => {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = name;
  return item;
};
const settle = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    ),
  );
let toastTimer;
function toast(text) {
  el('toast').textContent = text;
  el('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el('toast').classList.remove('show'), 2200);
}
function report(error) {
  el('error').hidden = false;
  el('error').textContent = error.message ?? String(error);
}
function guard(action) {
  try {
    el('error').hidden = true;
    const result = action();
    result?.catch?.(report);
  } catch (error) {
    report(error);
  }
}
function on(id, event, action) {
  el(id).addEventListener(event, (e) => guard(() => action(e)));
}
function button(label, action) {
  const b = node('button', label);
  b.type = 'button';
  b.dataset.action = label;
  b.addEventListener('click', () => guard(action));
  return b;
}
async function copy(text) {
  if (!text) return toast('Nothing to copy yet');
  await navigator.clipboard.writeText(text);
  toast('Copied to clipboard');
}
function setText(id, text) {
  if (el(id).textContent !== text) el(id).textContent = text;
}
function selectButtons(parent, key, value) {
  for (const b of el(parent).querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(b.dataset[key] === value));
}

/* -------------------------------------------------------------------------- */
/* Event stream                                                               */
/* -------------------------------------------------------------------------- */

/* The monitor uses constructor listeners to include initial mounts and failed
   installations. Its shadow tree keeps log writes out of the DOM observers. */
const eventFields = {
  mount: ['root', 'layer', 'signal'],
  unmount: ['root'],
  destroy: ['root'],
  show: [],
  hide: [],
  refresh: [],
  scan: ['targets'],
  conflict: ['target', 'owner', 'strict'],
  attach: ['target', 'panel'],
  detach: ['target'],
  activeChange: ['target', 'previous'],
  part: ['element', 'part', 'axis', 'target'],
  axisCreate: ['controls'],
  axisRemove: ['controls'],
  draw: ['layout'],
  dragStart: ['controls', 'event'],
  dragEnd: ['controls', 'pointerId'],
  beforeMove: ['request'],
  move: ['result'],
  scroll: ['target', 'event'],
};
const eventHistory = [];
const sourceNames = new WeakMap();
let sourceNumber = 0,
  eventNumber = 0,
  paused = false,
  pendingFrame = 0;
const panel = el('events-panel');
const monitor = panel.attachShadow({ mode: 'open' });
monitor.append(el('events-template').content.cloneNode(true));
const control = (id) => monitor.getElementById('events-' + id);
const feed = control('feed');

// Store snapshots only. A retained DOM reference would keep detached fixtures alive.
function snapshot(value) {
  if (value == null) return null;
  if (value.nodeType === 9) return 'document';
  if (value.nodeType === 1) {
    const id = value.id ? '#' + value.id : '';
    const classes = Array.from(value.classList)
      .slice(0, 3)
      .map((name) => '.' + name)
      .join('');
    return (id || value.localName) + classes;
  }
  if (sourceNames.has(value)) return sourceNames.get(value);
  if (TinyScrollbar.prototype.isPrototypeOf(value)) return 'External scrollbar';
  if (Object(value) !== value) return value;
  if (!isValidObj(value)) return value.map(snapshot);
  if ('aborted' in value) return { aborted: value.aborted };
  if ('type' in value && 'timeStamp' in value) {
    const data = {};
    for (const key of [
      'type',
      'target',
      'key',
      'pointerId',
      'pointerType',
      'clientX',
      'clientY',
      'deltaX',
      'deltaY',
      'deltaMode',
      'defaultPrevented',
    ]) {
      if (key in value) data[key] = snapshot(value[key]);
    }
    return data;
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item)]));
}

function recordEvent(source, name, args) {
  if (paused) return;
  let data;
  try {
    data = Object.fromEntries(eventFields[name].map((field, i) => [field, snapshot(args[i])]));
    if (name === 'scroll') {
      data.scrollTop = args[0].scrollTop;
      data.scrollLeft = args[0].scrollLeft;
    }
  } catch {
    // Malformed custom payloads should never stop the demo's other listeners.
    data = { message: 'Snapshot unavailable' };
  }
  const payload = data.layout ?? data.request ?? data.result ?? data.controls ?? data;
  const target = payload.target ?? data.root;
  const summary = [
    payload.axis,
    data.part,
    payload.source,
    data.event?.type,
    payload.value != null ? Math.round(payload.value) + ' / ' + payload.max : undefined,
    data.targets ? data.targets.length + ' matched' : undefined,
    target?.split?.('.')[0],
  ]
    .filter(Boolean)
    .join(' · ');
  const record = { id: ++eventNumber, time: new Date().toISOString(), source, name, data };
  eventHistory.unshift({ record, summary, text: JSON.stringify(record).toLowerCase() });
  if (eventHistory.length > 500) eventHistory.pop();
  scheduleEvents();
}

function traceOptions(options, scope) {
  const settings = options && !isValidObj(options) ? { preset: options } : (options ?? {});
  const source = scope + ' #' + ++sourceNumber;
  const on = { ...settings.on };
  for (const name of Object.keys(eventFields)) {
    const previous = on[name];
    on[name] = function (...args) {
      sourceNames.set(this, source);
      recordEvent(source, name, args);
      return previous?.apply(this, args);
    };
  }
  return { ...settings, on };
}
function traceBar(instance, scope) {
  const { on } = traceOptions({}, scope);
  for (const [name, listener] of Object.entries(on)) instance.prependListener(name, listener);
  return instance;
}
function traceRules(rules, scope) {
  return rules.map((rule, i) => ({
    ...rule,
    options: traceOptions(rule.options, scope + ' ' + (i + 1)),
  }));
}
function filteredEvents() {
  const query = control('search').value.toLowerCase().trim();
  const type = control('type').value;
  const source = control('source').value;
  return eventHistory.filter(
    ({ record, text }) =>
      (!type || type === record.name) &&
      (!source || source === record.source) &&
      text.includes(query),
  );
}
function eventRow({ record, summary }) {
  const row = node('details');
  row.dataset.event = record.name;
  const title = node('summary');
  const time = node('time', record.time.slice(11, 23));
  time.dateTime = record.time;
  time.title = record.time;
  const label = node('strong', record.name);
  const info = node('span', record.source + (summary ? ' · ' + summary : ''));
  title.append(label, time, info);
  row.append(title);
  row.addEventListener('toggle', () => {
    if (row.open && !row.querySelector('pre'))
      row.append(node('pre', JSON.stringify(record, null, 2)));
  });
  return row;
}
function scheduleEvents() {
  if (!panel.hidden && !pendingFrame) pendingFrame = requestAnimationFrame(renderEvents);
}
const eventRows = new Map();
function renderEvents() {
  pendingFrame = 0;
  if (panel.hidden) return;
  const selector = control('source');
  const sources = new Set(eventHistory.map((entry) => entry.record.source));
  for (const option of [...selector.options]) {
    if (!option.value) continue;
    if (!sources.delete(option.value) && !option.selected) option.remove();
  }
  for (const source of sources) selector.add(new Option(source, source));
  const visible = filteredEvents();
  const keep = new Set(visible);
  for (const [entry, row] of eventRows) {
    if (!keep.has(entry)) {
      row.remove();
      eventRows.delete(entry);
    }
  }
  // Keep existing eventRows and their keyboard focus, expansion state and scroll anchor.
  const top = feed.scrollTop < 2;
  const fragment = document.createDocumentFragment();
  for (const entry of visible) {
    if (eventRows.has(entry)) break;
    const row = eventRow(entry);
    eventRows.set(entry, row);
    fragment.append(row);
  }
  feed.prepend(fragment);
  if (top) feed.scrollTop = 0;
  control('count').textContent = visible.length + ' shown · ' + eventNumber + ' captured';
  control('empty').hidden = !!visible.length;
  control('empty').textContent = eventHistory.length
    ? 'No events match your filters.'
    : 'Waiting for events…';
  control('copy').disabled = !visible.length;
}
function bindEvents() {
  const toggle = el('events-toggle');
  const wide = matchMedia('(min-width: 80rem)');
  const display = (open, focus = false) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (focus) (open ? control('close') : toggle).focus({ preventScroll: true });
    scheduleEvents();
  };
  display(wide.matches);
  wide.addEventListener('change', () => display(wide.matches));
  toggle.addEventListener('click', () => display(panel.hidden, true));
  control('close').addEventListener('click', () => display(false, true));
  document.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      !panel.hidden &&
      (monitor.activeElement !== control('search') || !control('search').value)
    )
      display(false, true);
  });
  const reset = () => {
    for (const row of eventRows.values()) row.remove();
    eventRows.clear();
    feed.scrollTop = 0;
    scheduleEvents();
  };
  for (const name of Object.keys(eventFields).sort()) control('type').add(new Option(name, name));
  for (const field of ['search', 'type', 'source']) control(field).addEventListener('input', reset);
  control('pause').addEventListener('click', () => {
    paused = !paused;
    control('pause').textContent = paused ? 'Resume' : 'Pause';
    control('status').textContent = paused ? 'Paused' : 'Live';
    control('status').classList.toggle('paused', paused);
  });
  control('clear').addEventListener('click', () => {
    eventHistory.length = eventNumber = 0;
    control('source').value = '';
    reset();
  });
  control('copy').addEventListener('click', () =>
    guard(() =>
      copy(
        JSON.stringify(
          filteredEvents().map((entry) => entry.record),
          null,
          2,
        ),
      ),
    ),
  );
  feed.addEventListener('scroll', () => {
    control('latest').hidden = feed.scrollTop < 20;
  });
  control('latest').addEventListener('click', () => {
    feed.scrollTop = 0;
  });
}

/* Live preview and measurements */
const assets = [
  'Aurora',
  'Mint grid',
  'Sunset waves',
  'Orbit',
  'Alpine',
  'Bloom',
  'Ripple',
  'Desert',
  'Prism',
  'Ocean',
];
const formats = ['PNG', 'SVG', 'JPG', 'WEBP', 'PNG'];
let rows = 40,
  preview,
  hidden = false,
  mounted = true,
  activeTab = '';
function renderFiles() {
  const files = el('preview-files');
  files.replaceChildren();
  const head = node('div', '', 'file');
  for (const title of ['File name', 'Format', 'Size', 'Collection'])
    head.append(node('span', title));
  files.append(head);
  for (let i = 0; i < rows; i++) {
    const row = node('div', '', 'file');
    const name = node(
      'strong',
      assets[i % 10] + ' ' + String(1 + Math.floor(i / 10)).padStart(2, '0'),
    );
    const art = node('span', '', 'art');
    art.dataset.shape = String(i % 5);
    name.prepend(art);
    row.append(
      name,
      node('small', formats[i % 5]),
      node('span', (((i * 13 + 24) % 95) / 10 + 0.1).toFixed(1) + ' MB'),
      node('span', ['Landscapes', 'Geometry', 'Abstract'][i % 3]),
    );
    files.append(row);
  }
  setText('preview-count', rows + ' files');
  el('preview-remove').disabled = rows === 0;
  el('preview-add').disabled = rows >= 500;
}
const axes = ['vertical', 'horizontal'];
function renderMetrics() {
  const view = el('preview-viewport');
  setText('preview-size', view.clientWidth + ' × ' + view.clientHeight + ' px');
  for (const axis of axes) {
    const vertical = axis === 'vertical';
    const max = vertical
      ? view.scrollHeight - view.clientHeight
      : view.scrollWidth - view.clientWidth;
    const position = Math.abs(vertical ? view.scrollTop : view.scrollLeft);
    const percent = max ? Math.min(100, Math.round((position / max) * 100)) : 0;
    const thumb = document.querySelector(
      '[aria-controls="preview-viewport"][aria-orientation="' + axis + '"]',
    );
    const dimension = vertical ? 'offsetHeight' : 'offsetWidth';
    const track = thumb?.parentElement;
    setText(axis + '-position', Math.round(position) + ' / ' + max + ' px');
    setText(
      axis + '-length',
      thumb && !hidden
        ? 'Thumb ' + thumb[dimension] + ' px · Track ' + track[dimension] + ' px'
        : max
          ? 'Native or hidden'
          : 'No overflow',
    );
    el(axis + '-progress').style.width = percent + '%';
  }
}
function updateMetrics() {
  settle()
    .then(() => {
      if (activeTab === 'tab-preview') renderMetrics();
    })
    .catch(report);
}
function renderPreview(rebuild = true) {
  const view = el('preview-viewport');
  const options = readOptions();
  if (rebuild) {
    const instance = traceBar(new TinyScrollbar(options), 'Preview');
    preview?.destroy();
    view.dir = el('settings-rtl').checked ? 'rtl' : 'ltr';
    preview = instance;
    window.scrollbarDemo = preview;
    if (mounted) preview.mount(view);
  }
  if (mounted && hidden) preview.hide();
  setText('preview-state', !mounted ? 'Native' : hidden ? 'Hidden' : 'Mounted');
  el('preview-state').toggleAttribute('data-off', !mounted || hidden);
  setText('preview-toggle', mounted ? 'Destroy' : 'Mount');
  setText('preview-hide', hidden ? 'Show' : 'Hide');
  el('preview-hide').disabled = el('preview-refresh').disabled = !mounted;
  const json = JSON.stringify(
    options,
    (key, value) => (key === 'customize' ? '__icons__' : value),
    2,
  ).replace('"__icons__"', () => icons.toString());
  setText(
    'preview-code',
    "import TinyScrollbar from 'tiny-essentials/libs/html/scroll/TinyScrollbar';\n\nconst panel = document.querySelector('#preview-viewport');\npanel.dir = '" +
      view.dir +
      "';\nconst bar = new TinyScrollbar(" +
      json +
      ').mount(panel);',
  );
  updateMetrics();
}
function bindPreview() {
  for (const axis of axes) {
    const metric = node('div');
    const title = node('div', '', 'line');
    const value = node('output');
    value.id = axis + '-position';
    title.append(node('strong', axis === 'vertical' ? 'Vertical' : 'Horizontal'), value);
    const meter = node('div', '', 'meter');
    const fill = node('div');
    fill.id = axis + '-progress';
    meter.append(fill);
    const sizes = node('small');
    sizes.id = axis + '-length';
    metric.append(title, meter, sizes);
    el('preview-metrics').append(metric);
  }
  on('preview-viewport', 'scroll', renderMetrics);
  const resize = new ResizeObserver(updateMetrics);
  resize.observe(el('preview-viewport'));
  on('preview-toggle', 'click', () => {
    mounted = !mounted;
    hidden = false;
    renderPreview();
  });
  on('preview-hide', 'click', () => {
    hidden = !hidden;
    if (!hidden) preview.show();
    renderPreview(false);
  });
  document.addEventListener('pointermove', () => {
    if (hidden && activeTab === 'tab-preview')
      guard(() => {
        hidden = false;
        renderPreview(false);
      });
  });
  on('preview-refresh', 'click', () => {
    preview.refresh();
    updateMetrics();
    toast('Geometry refreshed');
  });
  on('preview-copy', 'click', () => copy(el('preview-code').textContent));
  for (const id of ['preview-add', 'preview-remove'])
    on(id, 'click', () => {
      rows += id === 'preview-add' ? 10 : -10;
      renderFiles();
      updateMetrics();
    });
  for (const b of document.querySelectorAll('[data-position]'))
    b.addEventListener('click', () => {
      const view = el('preview-viewport');
      const factor = Number(b.dataset.position);
      view.scrollTop = (view.scrollHeight - view.clientHeight) * factor;
      view.scrollLeft =
        (view.scrollWidth - view.clientWidth) * factor * (view.dir === 'rtl' ? -1 : 1);
    });
}

/* -------------------------------------------------------------------------- */
/* Per-preset inspector                                                       */
/* -------------------------------------------------------------------------- */

const palettes = new Map();
const swatches = ['#8b83ff', '#66adff', '#40d7b2', '#f18cb6', '#ffbf72'];
let preset = 'custom',
  axis = 'vertical';
function defaults() {
  const custom = preset === 'custom';
  const setup = (vertical) => ({
    thickness: custom ? (vertical ? 20 : 16) : 12,
    thumbThickness: custom ? 10 : undefined,
    trackThickness: custom ? 4 : undefined,
    trackInset: custom ? 6 : undefined,
    buttonSize: undefined,
    minThumb: undefined,
    maxThumb: undefined,
    mode: 'auto',
    length: 54,
    percent: 25,
    buttons: '',
    theme: {},
  });
  return {
    accent: swatches[0],
    buttons: preset === 'classic',
    theme: custom
      ? {
          track: '#36354f',
          trackRadius: '999px',
          hover: '#bdb2ff',
          drag: '#ebe9ff',
          thumbShadow: '0 0 10px #9083ff35',
        }
      : {},
    vertical: setup(true),
    horizontal: setup(false),
  };
}
function palette() {
  if (!palettes.has(preset)) palettes.set(preset, defaults());
  return palettes.get(preset);
}
function icons(element, part, direction) {
  if (part === 'increment') element.textContent = direction === 'vertical' ? '↓' : '→';
  if (part === 'decrement') element.textContent = direction === 'vertical' ? '↑' : '←';
}
function axisOptions({ mode, length, percent, buttons, thickness, ...sizes }) {
  // Omit inherited fields so the axis override preserves shared and preset values.
  return {
    ...Object.fromEntries(Object.entries(sizes).filter(([, value]) => value !== undefined)),
    ...(buttons ? { buttons: buttons === 'on' } : {}),
    thumbSize: mode === 'auto' ? 'auto' : mode === 'px' ? length : percent + '%',
  };
}
function readOptions() {
  const p = palette();
  const options = {
    preset: preset === 'custom' ? 'classic' : preset,
    nested: false,
    width: p.vertical.thickness,
    height: p.horizontal.thickness,
    buttons: p.buttons,
    theme: { thumb: p.accent, ...p.theme },
    trackClick: input('settings-click'),
    side: input('settings-side'),
    horizontalSide: input('settings-horizontal'),
    step: el('settings-step').valueAsNumber || undefined,
    wheelSpeed: el('settings-speed').valueAsNumber || undefined,
    zIndex: input('settings-level') ? el('settings-level').valueAsNumber : 'auto',
    hideNative: el('settings-native').checked,
  };
  for (const key of axes) options[key] = axisOptions(p[key]);
  if (el('settings-icons').checked) options.customize = icons;
  return options;
}
const dimensions = [
  ['thickness', 'Bar thickness', 4, 42, 12],
  ['thumbThickness', 'Thumb thickness', 1, 42, 12],
  ['trackThickness', 'Track thickness', 1, 42, 12],
  ['trackInset', 'Track inset', 0, 48, 0],
  ['length', 'Length', 1, 480, 54],
  ['percent', 'Length', 1, 100, 25],
  ['minThumb', 'Minimum length', 1, 150, 17],
  ['maxThumb', 'Maximum length', 1, 480, 480],
  ['buttonSize', 'Button size', 4, 64, 12],
];
function renderDimensions() {
  const config = palette()[axis];
  selectButtons('settings-axis', 'axis', axis);
  el('settings-length').value = config.mode;
  el('settings-axis-buttons').value = config.buttons;
  for (const id of ['settings-sliders', 'settings-extra']) el(id).replaceChildren();
  dimensions.forEach(([key, label, min, max, fallback], i) => {
    if (
      (key === 'length' && config.mode !== 'px') ||
      (key === 'percent' && config.mode !== 'percent')
    )
      return;
    const field = node('label');
    const line = node('span', '', 'line');
    const readout = node('output');
    line.append(label, readout);
    const slider = node('input');
    slider.id = 'dimension-' + key;
    slider.type = 'range';
    slider.min = min;
    slider.max = max;
    slider.value = config[key] ?? fallback;
    const display = () => {
      readout.textContent =
        config[key] === undefined ? 'Default' : config[key] + (key === 'percent' ? '%' : ' px');
    };
    display();
    slider.addEventListener('input', () =>
      guard(() => {
        config[key] = slider.valueAsNumber;
        display();
        renderPreview();
      }),
    );
    field.append(line, slider);
    el(i < 4 ? 'settings-sliders' : 'settings-extra').append(field);
  });
}
const properties = {
  bar: 'Bar background',
  track: 'Rail background',
  thumb: 'Thumb background',
  buttonBg: 'Button background',
  corner: 'Corner background',
  hover: 'Thumb hover',
  drag: 'Thumb drag',
  buttonColor: 'Button text',
  radius: 'Thumb radius',
  barRadius: 'Bar radius',
  trackRadius: 'Rail radius',
  buttonRadius: 'Button radius',
  thumbShadow: 'Thumb shadow',
  trackShadow: 'Rail shadow',
  transition: 'Transition',
};
function theme() {
  const scope = input('theme-scope');
  return scope === 'shared' ? palette().theme : palette()[scope].theme;
}
function renderTheme() {
  const corner = el('theme-property').querySelector('[value=corner]');
  corner.disabled = input('theme-scope') !== 'shared';
  if (corner.disabled && corner.selected) el('theme-property').value = 'bar';
  const key = input('theme-property');
  const value = theme()[key] ?? '';
  el('theme-value').value = value;
  el('theme-value').setCustomValidity('');
  el('theme-color').disabled = /Radius|radius|Shadow|transition/.test(key);
  el('theme-color').value = /^#[0-9a-f]{6}$/i.test(value) ? value : '#363c52';
}
function changeTheme() {
  const key = input('theme-property'),
    value = input('theme-value').trim();
  const prop = /adius/.test(key)
    ? 'border-radius'
    : /Shadow/.test(key)
      ? 'box-shadow'
      : key === 'transition'
        ? 'transition'
        : key === 'buttonColor'
          ? 'color'
          : 'background';
  const invalid = value && !CSS.supports(prop, value);
  el('theme-value').setCustomValidity(invalid ? 'Invalid CSS ' + prop : '');
  if (invalid) return;
  if (value) theme()[key] = value;
  else delete theme()[key];
  renderPreview();
}
function renderSettings() {
  const p = palette();
  selectButtons('settings-preset', 'preset', preset);
  selectButtons('settings-swatches', 'color', p.accent);
  el('settings-buttons').checked = p.buttons;
  el('settings-accent').value = p.accent;
  renderTheme();
  renderDimensions();
  renderPreview();
}
function bindSettings() {
  for (const [key, label] of Object.entries(properties))
    el('theme-property').add(new Option(label, key));
  for (const key of ['scope', 'property']) on('theme-' + key, 'change', renderTheme);
  on('theme-value', 'input', changeTheme);
  on('theme-color', 'input', () => {
    el('theme-value').value = input('theme-color');
    changeTheme();
  });
  on('theme-clear', 'click', () => {
    el('theme-value').value = '';
    changeTheme();
    renderTheme();
  });
  on('theme-reset', 'click', () => {
    const p = palette(),
      d = defaults();
    p.theme = d.theme;
    p.accent = d.accent;
    for (const key of axes) p[key].theme = {};
    renderSettings();
  });
  const accent = (color) => {
    palette().accent = color;
    delete palette().theme.thumb;
    el('settings-accent').value = color;
    selectButtons('settings-swatches', 'color', color);
    renderTheme();
    renderPreview();
  };
  for (const color of swatches) {
    const b = button('', () => accent(color));
    b.setAttribute('aria-label', 'Accent ' + color);
    b.dataset.color = color;
    b.style.setProperty('--swatch', color);
    el('settings-swatches').append(b);
  }
  on('settings-accent', 'input', () => accent(input('settings-accent')));
  on('settings-buttons', 'change', () => {
    palette().buttons = el('settings-buttons').checked;
    renderPreview();
  });
  on('settings-preset', 'click', (e) => {
    if (e.target.dataset.preset) {
      preset = e.target.dataset.preset;
      renderSettings();
    }
  });
  on('settings-axis', 'click', (e) => {
    if (e.target.dataset.axis) {
      axis = e.target.dataset.axis;
      renderDimensions();
    }
  });
  on('settings-axis-buttons', 'change', () => {
    palette()[axis].buttons = input('settings-axis-buttons');
    renderPreview();
  });
  on('settings-length', 'change', () => {
    palette()[axis].mode = input('settings-length');
    renderDimensions();
    renderPreview();
  });
  on('settings-reset', 'click', () => {
    palettes.delete(preset);
    el('settings-form').reset();
    renderSettings();
  });
  for (const key of [
    'click',
    'side',
    'horizontal',
    'step',
    'speed',
    'level',
    'native',
    'icons',
    'rtl',
  ])
    on('settings-' + key, 'change', renderPreview.bind(null, true));
  on('settings-form', 'submit', (e) => e.preventDefault());
}

/* -------------------------------------------------------------------------- */
/* Interactive scenarios                                                      */
/* -------------------------------------------------------------------------- */
const scenarios = [
  [
    'Dynamic content',
    'Add or remove rows, then resize the panel. Expect the control to disappear when all content fits and return when it overflows.',
  ],
  [
    'Nested panels',
    'Scroll the inner list and then the outer list. Switch to root only to restore native controls on the inner list.',
  ],
  [
    'Axis switching',
    'Change the content dimensions. The corner should appear only when both axes overflow.',
  ],
  [
    'Right to left',
    'Drag the horizontal thumb or focus it and use Home and End. Watch the signed scrollLeft value.',
  ],
  [
    'Keyboard & wheel',
    'Tab to either thumb. Try arrows, Page Up, Page Down, Home and End. Compare the wheel multipliers.',
  ],
  [
    'Short tracks',
    'Request a 400 px thumb on a short rail. Change panel height and check that the thumb stays inside its track.',
  ],
  [
    'Stacking order',
    'The overlay covers part of the scrollbar. Raise the panel to make the thumb clickable, then lower it again.',
  ],
  [
    'Modal dialog',
    'Open a native dialog. Scroll inside it, press Escape, then reopen it to check cleanup.',
  ],
  [
    'Document root',
    'The frame is a separate document. Switch between native and custom scrollbars and scroll to the last row.',
  ],
  [
    'Discovery filters',
    'Only the marked list matches the CSS selector and predicate. Swap the marker without remounting.',
  ],
  [
    'Many targets',
    'Create and dispose independent panels. The owner count should follow the number of live targets.',
  ],
  [
    'Lifecycle',
    'Exercise the same instance repeatedly. Hide lasts until pointer movement. Destroy must restore native controls.',
  ],
];
let scenario = 0,
  cleanupScene = () => {},
  sceneVersion = 0;
function fill(target, count, offset = 0) {
  const batch = target.ownerDocument.createDocumentFragment();
  for (let i = 1; i <= count; i++) {
    const p = target.ownerDocument.createElement('p');
    p.textContent =
      'Item ' +
      String(offset + i).padStart(2, '0') +
      '  ·  ' +
      assets[(offset + i - 1) % assets.length];
    batch.append(p);
  }
  target.append(batch);
}
function sample(id, count = 20) {
  const panel = node('div', '', 'sample');
  panel.id = id;
  panel.tabIndex = 0;
  panel.setAttribute('aria-label', id.replaceAll('-', ' '));
  fill(panel, count);
  return panel;
}
function renderScenarios() {
  cleanupScene();
  const version = ++sceneVersion;
  selectButtons('scene-list', 'scene', String(scenario));
  const stage = el('scene-stage'),
    actions = el('scene-actions');
  stage.replaceChildren();
  actions.replaceChildren();
  setText('scene-title', scenarios[scenario][0]);
  setText('scene-hint', scenarios[scenario][1]);
  const box = sample('scene-panel');
  stage.append(box);
  const controller = new AbortController();
  let target = box,
    panels = [box],
    bar,
    root = box;
  const status = () => {
    if (version !== sceneVersion) return;
    const owners = panels.filter((p) => TinyScrollbar.ownerOf(p)).length;
    const owner = TinyScrollbar.ownerOf(target);
    const length = target.ownerDocument.querySelector(
      '[aria-controls="' + target.id + '"][aria-orientation="vertical"]',
    )?.offsetHeight;
    setText(
      'scene-status',
      owners +
        ' / ' +
        panels.length +
        ' owned  ·  x ' +
        Math.round(target.scrollLeft) +
        '  y ' +
        Math.round(target.scrollTop) +
        '  ·  ' +
        target.clientWidth +
        ' × ' +
        target.clientHeight +
        ' px' +
        (length ? '  ·  thumb ' + length + ' px' : '') +
        '  ·  ' +
        (owner ? 'Custom' : 'Native'),
    );
  };
  const update = () =>
    settle()
      .then(() => {
        if (version === sceneVersion) status();
      })
      .catch(report);
  const listen = (doc) =>
    doc.addEventListener(
      'scroll',
      (e) => {
        if (version !== sceneVersion) return;
        if (panels.includes(e.target)) target = e.target;
        guard(status);
      },
      { capture: true, signal: controller.signal },
    );
  listen(document);
  const mount = (options = {}) => {
    bar?.destroy();
    bar = traceBar(
      new TinyScrollbar({ preset: 'simple', thumbColor: '#91b4ff', ...options }),
      scenarios[scenario][0],
    ).mount(root);
  };
  const action = (label, fn) =>
    actions.append(
      button(label, () => {
        fn();
        update();
      }),
    );
  cleanupScene = () => {
    sceneVersion++;
    controller.abort();
    bar?.destroy();
    stage.replaceChildren();
  };
  switch (scenario) {
    case 0:
      box.replaceChildren();
      fill(box, 12);
      action('Add 10', () => fill(box, 10, box.childElementCount));
      action('Remove 10', () => {
        for (let i = 0; i < 10; i++) box.lastElementChild?.remove();
      });
      action('Empty', () => box.replaceChildren());
      action('Resize', () => (box.style.height = box.style.height === '8rem' ? '15rem' : '8rem'));
      break;
    case 1: {
      const inner = sample('scene-inner');
      box.prepend(inner);
      panels.push(inner);
      action('Root only', () => mount({ nested: false }));
      action('Include children', () => mount());
      action('Scroll inner', () => (inner.scrollTop += 100));
      action('Scroll outer', () => (box.scrollTop += 100));
      break;
    }
    case 2:
      for (const [label, wide, rows] of [
        ['Both', true, 20],
        ['Horizontal', true, 1],
        ['Vertical', false, 20],
        ['Neither', false, 1],
      ]) {
        action(label, () => {
          box.classList.toggle('wide', wide);
          box.replaceChildren();
          fill(box, rows);
        });
      }
      box.classList.add('wide');
      break;
    case 3:
      box.dir = 'rtl';
      box.classList.add('wide');
      action('Left edge', () => (box.scrollLeft = -box.scrollWidth));
      action('Right edge', () => (box.scrollLeft = 0));
      break;
    case 4:
      box.classList.add('wide');
      box.tabIndex = 0;
      for (const n of [0.5, 1, 3])
        action('Wheel × ' + n, () => mount({ wheelSpeed: n, preset: 'classic' }));
      for (const axis of axes)
        action('Focus ' + axis, () =>
          document
            .querySelector('[aria-controls="scene-panel"][aria-orientation="' + axis + '"]')
            ?.focus(),
        );
      break;
    case 5:
      box.style.height = '5rem';
      for (const h of [4, 9, 18, 32]) action(h + ' rem', () => (box.style.height = h + 'rem'));
      break;
    case 6:
      box.classList.add('cover');
      stage.append(node('div', 'Overlay · z-index 3', 'mask'));
      action('Raise to 4', () => (box.style.zIndex = '4'));
      action('Lower to 2', () => (box.style.zIndex = '2'));
      break;
    case 7: {
      const dialog = node('dialog');
      dialog.id = 'scene-dialog';
      dialog.setAttribute('aria-label', 'Scrollable dialog');
      dialog.append(button('Close dialog', () => dialog.close()));
      fill(dialog, 32);
      box.replaceWith(dialog);
      root = target = dialog;
      panels = [dialog];
      stage.append(
        button('Open dialog', () => {
          dialog.showModal();
          mount();
          update();
        }),
      );
      dialog.addEventListener('close', () =>
        guard(() => {
          bar?.destroy();
          update();
        }),
      );
      break;
    }
    case 8: {
      const frame = node('iframe');
      frame.title = 'Isolated page scroll test';
      frame.id = 'scene-document';
      box.replaceWith(frame);
      const doc = frame.contentDocument;
      doc.open();
      doc.write('<!doctype html><html lang="en"><title>Page test</title><body></body></html>');
      doc.close();
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('./styles.css', location.href).href;
      doc.head.append(link);
      doc.body.className = 'frame-list';
      fill(doc.body, 80);
      root = doc;
      target = doc.documentElement;
      target.id = 'scene-page';
      panels = [target];
      listen(doc);
      action('Native', () => bar.destroy());
      action('Custom', () => mount());
      action('Last row', () => (target.scrollTop = target.scrollHeight));
      break;
    }
    case 9:
    case 10: {
      const grid = node('div', '', 'grid');
      grid.id = 'scene-grid';
      box.replaceWith(grid);
      grid.append(box);
      root = grid;
      const add = () => {
        const panel = sample('scene-list-' + panels.length, 10);
        grid.append(panel);
        panels.push(panel);
      };
      add();
      if (scenario === 9) {
        box.dataset.match = 'yes';
        const swap = () => {
          for (const panel of panels)
            panel.dataset.match = panel.dataset.match === 'yes' ? 'no' : 'yes';
        };
        action('Swap marker', swap);
        action('Clear markers', () => {
          for (const panel of panels) panel.dataset.match = 'no';
        });
      } else {
        action('Add 5', () => {
          for (let i = 0; i < 5 && panels.length < 32; i++) add();
        });
        action('Remove 5', () => {
          for (let i = 0; i < 5 && panels.length > 1; i++) panels.pop().remove();
          target = box;
        });
      }
      break;
    }
    case 11:
      for (const method of ['hide', 'show', 'refresh', 'unmount', 'mount', 'destroy'])
        action(method + '()', () => {
          if (method === 'mount') return bar.destroyed ? mount() : bar.mount(root);
          if (!bar.destroyed) bar[method]();
        });
      break;
  }
  if (scenario !== 7)
    mount(
      scenario === 5
        ? { thumbSize: 400 }
        : scenario === 9
          ? { selector: '.sample', filter: (p) => p.dataset.match === 'yes' }
          : scenario === 4
            ? { preset: 'classic' }
            : {},
    );
  update();
}

/* -------------------------------------------------------------------------- */
/* Competing installations and live predicates                                */
/* -------------------------------------------------------------------------- */
let standalone,
  group,
  ruleVersion = 0;
function ruleLog(message) {
  const log = el('rules-log');
  log.textContent = [message, ...log.textContent.split('\n')].slice(0, 9).join('\n');
}
function renderOwners() {
  for (const name of ['a', 'b']) {
    const owner = TinyScrollbar.ownerOf(el('rules-' + name));
    const label = !owner
      ? 'Native'
      : owner === standalone
        ? 'Standalone · classic'
        : owner === group?.instances[1]
          ? 'Rule 2 · minimal'
          : 'Rule 1 · simple';
    setText('rules-owner-' + name, label);
  }
  el('rules-release').disabled = !standalone;
  el('rules-refresh').disabled = el('rules-destroy').disabled = !group;
}
function cleanupRules() {
  ruleVersion++;
  group?.destroy();
  group = undefined;
  standalone?.destroy();
  standalone = undefined;
}
function renderRules() {
  cleanupRules();
  for (const id of ['rules-a', 'rules-b']) {
    const panel = el(id);
    panel.replaceChildren();
    fill(panel, 14);
  }
  standalone = new TinyScrollbar(
    traceOptions({ root: el('rules-a'), nested: false, thumbColor: '#ffbf72' }, 'Standalone'),
  );
  el('rules-match').checked = true;
  el('rules-strict').checked = true;
  el('rules-b').classList.add('compact');
  setText('rules-log', 'Standalone installed on Panel A');
  renderOwners();
}
function bindRules() {
  const rules = [
    { when: { selector: '.sample' }, options: { preset: 'simple', thumbColor: '#66adff' } },
    {
      when: {
        all: [
          { selector: '.compact' },
          { any: [{ selector: '#rules-b' }, { selector: '.priority' }] },
        ],
        not: { selector: '[hidden]' },
      },
      options: { preset: 'minimal', thumbColor: '#40d7b2' },
    },
  ];
  setText('rules-code', JSON.stringify(rules, null, 2));
  const update = async (message) => {
    const version = ruleVersion;
    await settle();
    if (ruleVersion === version) {
      renderOwners();
      ruleLog(message);
    }
  };
  on('rules-apply', 'click', () => {
    group?.destroy();
    group = undefined;
    try {
      group = TinyScrollbar.create(traceRules(rules, 'Rule'), el('rules-targets'), {
        strict: el('rules-strict').checked,
      });
      ruleLog('Group installed');
    } catch (error) {
      ruleLog('Rejected · ' + error.message);
    }
    renderOwners();
  });
  on('rules-match', 'change', () => {
    el('rules-b').classList.toggle('compact', el('rules-match').checked);
    return update('Panel B condition updated');
  });
  on('rules-release', 'click', () => {
    standalone?.destroy();
    standalone = undefined;
    return update('Panel A released');
  });
  on('rules-destroy', 'click', () => {
    group?.destroy();
    group = undefined;
    renderOwners();
    ruleLog('Group destroyed');
  });
  on('rules-refresh', 'click', () => {
    group?.refresh();
    return update('Group refreshed');
  });
  on('rules-reset', 'click', renderRules);
}

/* -------------------------------------------------------------------------- */
/* Isolated browser fixtures                                                  */
/* -------------------------------------------------------------------------- */

async function browserObservations() {
  const records = [];
  const frame = node('iframe');
  frame.id = 'suite-frame';
  frame.title = 'Automated layout fixture';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  document.body.append(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  const box = doc.createElement('div');
  box.id = 'probe';
  box.style.cssText = 'overflow:auto;width:300px;height:200px';
  const content = doc.createElement('div');
  content.style.cssText = 'width:800px;height:1000px';
  box.append(content);
  doc.body.append(box);
  const barCount = () => doc.querySelectorAll('.tiny-scrollbar').length;
  const thumb = (axis) =>
    doc.querySelector('[aria-controls="probe"][aria-orientation="' + axis + '"]');
  const vertical = () => thumb('vertical');
  const horizontal = () => thumb('horizontal');
  const instances = [];
  function install(options = {}, root = box) {
    const bar = traceBar(new TinyScrollbar(options), 'Test · ' + title);
    instances.push(bar);
    return bar.mount(root);
  }
  let title;
  const measure = (name, read, expected) => {
    try {
      records.push({ group: title, name, expected, actual: read() });
    } catch (error) {
      records.push({ group: title, name, expected, error: error.message });
    }
  };
  async function fixture(name, action) {
    title = name;
    try {
      box.style.cssText = 'overflow:auto;width:300px;height:200px';
      content.style.cssText = 'width:800px;height:1000px';
      box.scrollLeft = box.scrollTop = 0;
      await action();
    } catch (error) {
      records.push({ group: title, name: 'Fixture setup or interaction', error: error.message });
    } finally {
      for (const instance of instances.splice(0).reverse()) instance.destroy();
      measure('All overlays released', barCount, 0);
      measure('Owner released', () => TinyScrollbar.ownerOf(box) === null, true);
    }
  }
  try {
    await fixture('Inspector inheritance', () => {
      const fields = { mode: 'auto', buttons: '' };
      install({
        buttons: false,
        vertical: axisOptions(fields),
        horizontal: axisOptions({ ...fields, buttons: 'on' }),
      });
      const count = (thumb) =>
        thumb.closest('.tiny-scrollbar').querySelectorAll('.tiny-scrollbar__button').length;
      measure('Vertical inherits disabled buttons', () => count(vertical()), 0);
      measure('Horizontal overrides disabled buttons', () => count(horizontal()), 2);
    });
    await fixture('Sizing & accessible controls', () => {
      const bar = install({ buttons: false, width: 20, height: 20 });
      measure('Both axes visible', barCount, 2);
      measure('Automatic height on a 180 px track', () => vertical().offsetHeight, 36);
      measure('Automatic width on a 280 px track', () => horizontal().offsetWidth, 105);
      measure('Scrollbar role', () => vertical().getAttribute('role'), 'scrollbar');
      measure('Vertical range', () => vertical().getAttribute('aria-valuemax'), '800');
      measure('Horizontal range', () => horizontal().getAttribute('aria-valuemax'), '500');
      measure('Thumb is keyboard focusable', () => vertical().tabIndex, 0);
      measure(
        'Corner joins both axes',
        () => doc.querySelectorAll('.tiny-scrollbar__corner').length,
        1,
      );
      measure('Instance owns target', () => TinyScrollbar.ownerOf(box) === bar, true);
      bar.hide();
      measure('Hide retains ownership', () => TinyScrollbar.ownerOf(box) === bar, true);
      measure('Hidden controls', () => vertical().offsetHeight, 0);
      bar.show();
      measure('Show restores controls', () => vertical().offsetHeight > 0, true);
      bar.mount(box);
      measure('Remount does not duplicate', barCount, 2);
    });
    await fixture('Independent axis styling', () => {
      install({
        width: 20,
        height: 20,
        buttons: false,
        side: 'left',
        horizontalSide: 'top',
        background: 'rgb(20, 30, 40)',
        vertical: { thumbSize: 55, thumbThickness: 9, trackThickness: 3 },
        horizontal: { thumbSize: '25%', thumbThickness: 7 },
      });
      measure('Vertical fixed length', () => vertical().offsetHeight, 55);
      measure('Horizontal percentage', () => horizontal().offsetWidth, 70);
      measure('Vertical thickness', () => vertical().offsetWidth, 9);
      measure('Horizontal thickness', () => horizontal().offsetHeight, 7);
      measure(
        'Visible rail thickness',
        () => win.getComputedStyle(vertical().parentElement, '::before').width,
        '3px',
      );
      measure(
        'Shared corner background',
        () => win.getComputedStyle(doc.querySelector('.tiny-scrollbar__corner')).backgroundColor,
        'rgb(20, 30, 40)',
      );
      measure(
        'Left side',
        () => vertical().closest('.tiny-scrollbar').getBoundingClientRect().left,
        box.getBoundingClientRect().left,
      );
      measure(
        'Top edge',
        () => horizontal().closest('.tiny-scrollbar').getBoundingClientRect().top,
        box.getBoundingClientRect().top,
      );
    });
    await fixture('EventEmitter plugins', async () => {
      const events = [];
      let mountSignal, horizontalSignal;
      const bar = install({
        on: {
          mount(root, layer, signal) {
            mountSignal = signal;
          },
          axisCreate({ axis, signal }) {
            if (axis === 'horizontal') horizontalSignal = signal;
          },
          part(node, part) {
            if (part === 'thumb') node.dataset.plugin = 'ready';
          },
          move({ source, value }) {
            events.push(source + ':' + value);
          },
        },
      });
      measure('Plugin customizes generated DOM', () => vertical().dataset.plugin, 'ready');
      bar.once('beforeMove', (request) => {
        request.cancel = true;
      });
      const press = () =>
        vertical().dispatchEvent(
          new win.KeyboardEvent('keydown', { key: 'End', cancelable: true }),
        );
      press();
      measure('Plugin cancels keyboard request', () => box.scrollTop, 0);
      bar.once('beforeMove', (request) => {
        request.value = 73;
      });
      press();
      measure('Plugin overrides keyboard position', () => events.join(','), 'keyboard:73');
      await settle();
      let scrolled;
      bar.once('scroll', (target) => {
        scrolled = target;
      });
      box.scrollTop = 110;
      await settle();
      measure('External scroll reaches plugin', () => scrolled === box, true);
      content.style.width = '20px';
      await settle();
      measure('Removed axis releases plugin listeners', () => horizontalSignal.aborted, true);
      measure('Mount survives axis removal', () => mountSignal.aborted, false);
      bar.destroy();
      measure('Destroy aborts mount signal', () => mountSignal.aborted, true);
    });
    await fixture('Wheel, keyboard & buttons', async () => {
      install({ step: 25, wheelSpeed: 2 });
      const key = (target, key) =>
        target.dispatchEvent(
          new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        );
      const wheel = (opts) =>
        vertical().dispatchEvent(
          new win.WheelEvent('wheel', { bubbles: true, cancelable: true, ...opts }),
        );
      key(vertical(), 'ArrowDown');
      measure('Down by step', () => box.scrollTop, 25);
      key(vertical(), 'PageDown');
      measure('Page down', () => box.scrollTop, 225);
      key(vertical(), 'End');
      measure('End reaches bottom', () => box.scrollTop, 800);
      await settle();
      measure(
        'ARIA position follows scrolling',
        () => vertical().getAttribute('aria-valuenow'),
        '800',
      );
      key(vertical(), 'Home');
      measure('Home returns to start', () => box.scrollTop, 0);
      wheel({ deltaY: 10 });
      measure('Wheel multiplier', () => box.scrollTop, 20);
      wheel({ deltaY: 40, ctrlKey: true });
      measure('Ctrl + wheel left to browser', () => box.scrollTop, 20);
      key(horizontal(), 'ArrowRight');
      measure('Right by step', () => box.scrollLeft, 25);
      key(horizontal(), 'End');
      measure('Horizontal end', () => box.scrollLeft, 500);
      horizontal().closest('.tiny-scrollbar').querySelector('.tiny-scrollbar__decrement').click();
      measure('Arrow button decrements', () => box.scrollLeft, 475);
    });
    for (const mode of ['jump', 'page', 'none']) {
      await fixture('Track clicks · ' + mode, () => {
        install({ buttons: false, trackClick: mode });
        const track = vertical().parentElement;
        const r = track.getBoundingClientRect();
        track.dispatchEvent(
          new win.PointerEvent('pointerdown', {
            clientY: r.top + r.height / 2,
            button: 0,
            bubbles: true,
            cancelable: true,
          }),
        );
        measure(
          'Click at midpoint',
          () => Math.abs(box.scrollTop - { jump: 400, page: 200, none: 0 }[mode]) < 2,
          true,
        );
      });
    }
    await fixture('Live content & discovery', async () => {
      install();
      content.style.width = '10px';
      await settle();
      measure('Horizontal removed', barCount, 1);
      measure('Corner removed', () => doc.querySelector('.tiny-scrollbar__corner') === null, true);
      content.style.height = '10px';
      await settle();
      measure('No overflow', barCount, 0);
      measure('No owner without overflow', () => TinyScrollbar.ownerOf(box) === null, true);
      content.style.width = '700px';
      await settle();
      measure('Horizontal restored', () => Boolean(horizontal()), true);
      content.style.height = '900px';
      await settle();
      measure('Both axes restored', barCount, 2);
      const nested = doc.createElement('div');
      nested.style.cssText = 'width:80px;height:30px;overflow:auto';
      const inside = doc.createElement('div');
      inside.style.height = '200px';
      nested.append(inside);
      content.append(nested);
      await settle();
      measure('New descendant discovered', () => Boolean(TinyScrollbar.ownerOf(nested)), true);
      nested.remove();
      await settle();
      measure('Detached node released', () => TinyScrollbar.ownerOf(nested) === null, true);
      measure('Temporary ID removed', () => nested.id, '');
    });
    await fixture('Ownership & installation conflicts', () => {
      const first = install();
      measure(
        'Duplicate root throws with target',
        () => {
          try {
            install();
          } catch (error) {
            return error.cause === box;
          }
          return false;
        },
        true,
      );
      measure(
        'Strict group rejects occupied target',
        () => {
          try {
            instances.push(TinyScrollbar.create(traceRules([{}], 'Test · conflict'), box));
          } catch (error) {
            return error.cause === box;
          }
          return false;
        },
        true,
      );
      const group = TinyScrollbar.create(traceRules([{}], 'Test · conflict'), box, {
        strict: false,
      });
      instances.push(group);
      measure('Non-strict skips occupied panel', () => TinyScrollbar.ownerOf(box) === first, true);
      measure('No duplicate controls', barCount, 2);
    });
    await fixture('Rule priority & filtering', async () => {
      const group = TinyScrollbar.create(
        traceRules(
          [
            { options: 'simple' },
            {
              when: {
                all: [{ selector: '#probe' }, { any: [{ test: (_el, ctx) => ctx.dy > 400 }] }],
                not: { selector: '.skip' },
              },
              options: 'minimal',
            },
          ],
          'Test · priority',
        ),
        box,
      );
      instances.push(group);
      measure(
        'Last matching rule wins',
        () => TinyScrollbar.ownerOf(box) === group.instances[1],
        true,
      );
      box.className = 'skip';
      await settle();
      measure(
        'Negated match falls back',
        () => TinyScrollbar.ownerOf(box) === group.instances[0],
        true,
      );
      box.className = '';
      await settle();
      measure(
        'Rule regains ownership',
        () => TinyScrollbar.ownerOf(box) === group.instances[1],
        true,
      );
      group.instances[1].destroy();
      measure(
        'Synchronous fallback',
        () => TinyScrollbar.ownerOf(box) === group.instances[0],
        true,
      );
    });
    await fixture('Custom classes and event routing', async () => {
      const bar = install({
        classNames: {
          layer: 'wrap',
          panel: 'area',
          bar: 'axis',
          track: 'path',
          thumb: 'knob',
          button: 'step',
          increment: 'forward',
          decrement: 'back',
          corner: 'join',
        },
      });
      const knob = doc.querySelector('.wrap .area .axis .path .knob');
      measure('Custom thumb keeps geometry', () => knob.offsetHeight > 0, true);
      measure(
        'Original classes replaced',
        () => doc.querySelector('.tiny-scrollbar-layer') === null,
        true,
      );
      measure('Two custom axes', () => doc.querySelectorAll('.axis').length, 2);
      measure('Custom corner', () => doc.querySelectorAll('.join').length, 1);
      let count = 0;
      const unsubscribe = bar.watchScroll(box, () => count++);
      doc.querySelector('.step.forward').click();
      await settle();
      measure('One notification per control scroll', () => count, 1);
      bar.unmount();
      box.scrollTop += 10;
      await settle();
      measure('Native after unmount', () => count, 2);
      bar.mount(box);
      box.scrollTop += 10;
      await settle();
      measure('Emitter after remount', () => count, 3);
      unsubscribe();
      bar.destroy();
      measure('Destroyed state', () => bar.destroyed, true);
    });
    await fixture('Presets & teardown', () => {
      for (const preset of ['classic', 'minimal', 'simple']) {
        const bar = install(preset);
        measure(
          preset + ' buttons',
          () => doc.querySelectorAll('.tiny-scrollbar__button').length,
          preset === 'classic' ? 4 : 0,
        );
        measure(
          preset + ' thickness',
          () => vertical().offsetWidth,
          { classic: 12, minimal: 4, simple: 8 }[preset],
        );
        bar.destroy();
        measure(preset + ' stylesheet removed', () => doc.head.querySelectorAll('style').length, 0);
      }
    });
  } finally {
    frame.remove();
  }
  return records;
}

/* -------------------------------------------------------------------------- */
/* Report and navigation                                                      */
/* -------------------------------------------------------------------------- */
let results = [],
  running = false;
function renderSuite() {
  const query = input('suite-search').toLowerCase();
  const root = el('suite-results');
  root.replaceChildren();
  let title, list;
  for (const result of results) {
    if ('group' in result) {
      title = result.group;
      list = null;
      continue;
    }
    if (el('suite-failures').checked && result.pass) continue;
    if (!(title + ' ' + result.name).toLowerCase().includes(query)) continue;
    if (!list) {
      list = node('ul');
      root.append(node('h3', title), list);
    }
    const row = node('li');
    row.append(
      node('strong', result.pass ? 'PASS' : 'FAIL', result.pass ? 'pass' : 'fail'),
      node('span', result.name + (result.message ? ' · ' + result.message : '')),
    );
    list.append(row);
  }
  if (!root.childElementCount)
    root.append(node('p', results.length ? 'No matching checks.' : 'Select Run tests to begin.'));
}
async function runChecks() {
  if (running) return;
  running = true;
  el('suite-run').disabled = true;
  el('suite-progress').removeAttribute('value');
  setText('suite-summary', 'Running…');
  try {
    const observations = await browserObservations();
    results = runSuite(mod, observations, (instance) => traceBar(instance, 'Test · lifecycle'));
    const checks = results.filter((entry) => 'pass' in entry);
    const passed = checks.filter((entry) => entry.pass).length;
    el('suite-progress').max = checks.length;
    el('suite-progress').value = passed;
    setText('suite-summary', passed + ' / ' + checks.length + ' checks passed');
    setText('suite-badge', passed + '/' + checks.length);
    renderSuite();
  } finally {
    running = false;
    el('suite-run').disabled = false;
  }
}
function activateTab() {
  const hash = location.hash.slice(1);
  const next = ['tab-preview', 'tab-scenarios', 'tab-rules', 'tab-suite'].includes(hash)
    ? hash
    : 'tab-preview';
  if (activeTab === next) return;
  if (activeTab === 'tab-preview') preview?.destroy();
  if (activeTab === 'tab-scenarios') cleanupScene();
  if (activeTab === 'tab-rules') cleanupRules();
  activeTab = next;
  for (const link of el('navigation').querySelectorAll('a')) {
    const id = link.hash.slice(1);
    el(id).hidden = id !== next;
    if (id === next) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (next === 'tab-preview') renderSettings();
  if (next === 'tab-scenarios') renderScenarios();
  if (next === 'tab-rules') renderRules();
  if (next === 'tab-suite') renderSuite();
  window.scrollTo(0, 0);
}
function boot() {
  window.TinyScrollbar = mod;
  bindEvents();
  bindPreview();
  bindSettings();
  bindRules();
  renderFiles();
  scenarios.forEach(([label], i) => {
    const b = button(label, () => {
      scenario = i;
      renderScenarios();
    });
    b.dataset.scene = String(i);
    el('scene-list').append(b);
  });
  on('scene-reset', 'click', renderScenarios);
  on('suite-run', 'click', () => {
    location.hash = 'tab-suite';
    activateTab();
    return runChecks();
  });
  on('suite-failures', 'change', renderSuite);
  on('suite-search', 'input', renderSuite);
  on('suite-copy', 'click', () => copy(results.length ? JSON.stringify(results, null, 2) : ''));
  window.addEventListener('hashchange', () => guard(activateTab));
  setText('stats', scenarios.length + ' scenarios · Source module');
  activateTab();
}
guard(boot);
