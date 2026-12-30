import TinyAfterScrollWatcher from '/src/v1/libs/html/scroll/TinyAfterScrollWatcher.mjs';
import TinyScrollbar from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
import runSuite from './suite.js';

/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));
const panel = el('customBox');
const entries = [];
let box,
  page,
  bar,
  unsubscribeDrag,
  burstFrame,
  clockFrame,
  resetFrame,
  toastTimer,
  paused = false;
let delay = 100;

function node(tag, text = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
function notify(message) {
  clearTimeout(toastTimer);
  el('toast').textContent = message;
  toastTimer = setTimeout(() => {
    el('toast').textContent = '';
  }, 3500);
}
function guard(action) {
  return (...args) => {
    try {
      return action(...args);
    } catch (error) {
      notify(error.message);
      record('Demo', 'Lifecycle', error.message);
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Bounded event history                                                      */
/* -------------------------------------------------------------------------- */
function matches(entry) {
  const filter = el('events-filter').value;
  return !filter || entry.source === filter || entry.type === filter;
}
function renderLog() {
  el('log').replaceChildren(...entries.filter(matches).map((entry) => entry.row));
  el('log').scrollTop = 0;
}
function record(source, type, detail) {
  if (paused) return;
  const row = node('li');
  if (type !== 'onScroll') row.dataset.action = '';
  row.append(
    node('time', new Date().toTimeString().slice(0, 8)),
    node('b', type),
    source + ' · ' + detail,
  );
  const entry = { row, source, type };
  entries.unshift(entry);
  if (matches(entry)) {
    const list = el('log');
    const offset = list.scrollTop;
    list.prepend(row);
    if (offset > 0) list.scrollTop = offset + row.offsetHeight;
  }
  if (entries.length > 100) entries.pop().row.remove();
}
function setPaused(value) {
  paused = value;
  el('events-pause').textContent = value ? 'Resume' : 'Pause';
  el('events-pause').setAttribute('aria-pressed', String(value));
}

/* -------------------------------------------------------------------------- */
/* Window and panel measurements                                              */
/* -------------------------------------------------------------------------- */
const ms = (value) => (value === null ? '—' : Math.round(value) + ' ms');
const position = (target) =>
  Math.round(target === window ? window.scrollY : target.scrollTop) + ' px';
function stateOf(channel) {
  if (channel.watcher.destroyed) return 'Destroyed';
  if (channel.dragging) return 'Dragging';
  if (channel.pending) return 'Waiting';
  return channel.stops ? 'Stopped' : 'Idle';
}
function renderClock() {
  clockFrame = 0;
  const waiting = box.pending && !box.dragging;
  const elapsed = waiting ? performance.now() - box.started : 0;
  el('metrics-time').textContent = waiting ? ms(Math.max(0, box.interval - elapsed)) : ms(box.last);
  el('metrics-label').textContent = waiting ? 'Remaining' : 'Last stop delay';
  el('panel-status').textContent = waiting ? ms(Math.max(0, box.interval - elapsed)) : stateOf(box);
  el('metrics-progress').value = waiting
    ? Math.min(1, elapsed / box.interval)
    : box.pending || !box.stops
      ? 0
      : 1;
  if (waiting) clockFrame = requestAnimationFrame(renderClock);
}
function renderMetrics() {
  const dead = box.watcher.destroyed;
  el('panel-mode').textContent = bar ? 'TinyScrollbar' : 'Native';
  el('panel-position').textContent = position(panel);
  el('metrics-state').textContent = stateOf(box);
  el('metrics-state').toggleAttribute('data-active', box.pending || box.dragging);
  el('metrics-scrolls').textContent = box.scrolls;
  el('metrics-stops').textContent = box.stops;
  el('metrics-tasks').textContent = box.executed;
  el('metrics-window').textContent = page.stops;
  el('window-position').textContent = position(window);
  el('window-state').textContent = stateOf(page);
  el('window-scrolls').textContent = page.scrolls;
  el('window-delay').textContent = ms(page.last);
  el('window-tasks').textContent = page.watcher.afterScrollQueueSize + ' / ' + page.executed;
  el('queue-size').textContent = dead ? 0 : box.watcher.afterScrollQueueSize;
  for (const [id, labels] of [
    ['pending', box.tasks],
    ['output', box.output],
  ]) {
    const value = labels.join(' → ') || '—';
    el('queue-' + id).textContent = value;
    el('queue-' + id).title = value;
  }
  if (!clockFrame) renderClock();
}

function startDelay(channel) {
  channel.started = performance.now();
  channel.interval = channel.watcher.inactivityTime;
}
function enqueue(channel, label, chain = false) {
  if (channel.watcher.afterScrollQueueSize >= 30) {
    notify('Scroll to run the 30 pending tasks first.');
    return;
  }
  channel.watcher.doAfterScroll(
    guard(() => {
      channel.executed++;
      channel.output.push(label);
      record(channel.source, 'doAfterScroll', label + ' · stop ' + channel.stops);
      if (chain) enqueue(channel, 'Next stop');
      renderMetrics();
    }),
  );
  channel.tasks.push(label);
  renderMetrics();
}
function createChannel(target, scrollbar) {
  const watcher = new TinyAfterScrollWatcher(target, { inactivityTime: delay, scrollbar });
  const channel = {
    watcher,
    source: target === window ? 'Window' : 'Panel',
    scrolls: 0,
    stops: 0,
    executed: 0,
    serial: 0,
    pending: false,
    dragging: false,
    started: 0,
    interval: delay,
    last: null,
    tasks: [],
    output: [],
  };
  // Measurement listeners remain independent of the two optional log listeners.
  watcher.onScroll(
    guard(() => {
      const first = !channel.pending;
      channel.pending = true;
      channel.scrolls++;
      if (!channel.dragging) startDelay(channel);
      if (first && target === panel && el('config-auto').checked)
        enqueue(channel, 'Auto ' + channel.scrolls);
      renderMetrics();
    }),
  );
  watcher.onStop(
    guard(() => {
      channel.pending = false;
      channel.last = performance.now() - channel.started;
      channel.stops++;
      channel.output = ['onStop'];
      channel.tasks = [];
      renderMetrics();
    }),
  );
  if (target === window) {
    watcher.onScroll(() => record('Window', 'onScroll', position(window)));
    watcher.onStop(() => record('Window', 'onStop', ms(channel.last)));
  }
  return channel;
}

const logScroll = () => record('Panel', 'onScroll', position(panel));
const logStop = () => record('Panel', 'onStop', ms(box.last));
function bindLog() {
  if (el('config-scroll').checked) box.watcher.onScroll(logScroll);
  else box.watcher.offScroll(logScroll);
  if (el('config-stop').checked) box.watcher.onStop(logStop);
  else box.watcher.offStop(logStop);
}
function releasePanel() {
  stopBurst();
  unsubscribeDrag?.();
  unsubscribeDrag = undefined;
  if (box) {
    box.watcher.destroy();
    box.pending = box.dragging = false;
    box.tasks = [];
  }
}
function renderControls() {
  const dead = box.watcher.destroyed;
  el('config-destroy').textContent = dead ? 'Create watcher' : 'Destroy watcher';
  for (const id of [
    'config-scroll',
    'config-stop',
    'config-auto',
    'config-bar',
    'queue-one',
    'queue-three',
    'queue-next',
    'panel-burst',
  ])
    el(id).disabled = dead;
  renderMetrics();
}
function mountPanel() {
  releasePanel();
  if (!el('config-bar').checked) {
    bar?.destroy();
    bar = undefined;
  } else if (!bar || bar.destroyed)
    bar = new TinyScrollbar({
      root: panel,
      nested: false,
      preset: 'simple',
      thumbColor: '#91b7ff',
    });
  box = createChannel(panel, bar);
  window.boxWatcher = box.watcher;
  window.tinyScrollbar = bar;
  bindLog();
  unsubscribeDrag = bar?.watchDrag(
    panel,
    guard((active) => {
      if (active) stopBurst();
      box.dragging = active;
      if (!active && box.pending) startDelay(box);
      record(
        'Panel',
        'Drag',
        active ? 'Timer suspended' : box.pending ? 'Delay restarted' : 'Released',
      );
      renderMetrics();
    }),
  );
  record('Panel', 'Lifecycle', bar ? 'TinyScrollbar connected' : 'Native listener ready');
  renderControls();
}
function setDelay(value) {
  const field = el('config-delay');
  field.value = String(value);
  if (!field.checkValidity()) {
    field.value = String(delay);
    notify('Choose a whole number from 1 to 60,000 ms.');
    return;
  }
  delay = field.valueAsNumber;
  page.watcher.inactivityTime = delay;
  if (!box.watcher.destroyed) box.watcher.inactivityTime = delay;
  for (const button of document.querySelectorAll('[data-delay]'))
    button.setAttribute('aria-pressed', String(Number(button.dataset.delay) === delay));
  record('Demo', 'Lifecycle', 'Delay · ' + ms(delay));
}

/* -------------------------------------------------------------------------- */
/* Scroll scenarios                                                           */
/* -------------------------------------------------------------------------- */
function renderSky() {
  const stations = [
    ['First orbit', 'Scroll here, then stop to measure the delay.'],
    ['Blue moon', 'Queue three tasks and scroll to see C, B, A.'],
    ['Solar wind', 'Try a longer delay and run a burst.'],
    ['Polar night', 'Hold the TinyScrollbar thumb still after dragging.'],
    ['Quiet zone', 'Pause the log. The counters keep running.'],
    ['Far side', 'Chain two stops and scroll twice, with a pause in between.'],
    ['Deep space', 'Move the page to compare the window watcher.'],
    ['Last orbit', 'Return to the top for another pass.'],
  ];
  stations.forEach(([title, caption], i) => {
    const article = node('article');
    const orb = node('div');
    orb.className = 'orb';
    article.append(
      orb,
      node('small', 'CHECKPOINT 0' + (i + 1) + ' / 08'),
      node('h3', title),
      node('p', caption),
    );
    el('panel-sky').append(article);
  });
}
function stopBurst() {
  cancelAnimationFrame(burstFrame);
  burstFrame = 0;
  el('panel-burst').textContent = '▶ Run burst';
}
function runBurst() {
  if (burstFrame) {
    stopBurst();
    return;
  }
  const start = panel.scrollTop;
  const range = panel.scrollHeight - panel.clientHeight;
  const end = start < range / 2 ? range : 0;
  const since = performance.now();
  el('panel-burst').textContent = '■ Stop burst';
  function step(now) {
    const fraction = Math.min(1, Math.max(0, (now - since) / 850));
    panel.scrollTop = start + (end - start) * fraction;
    if (fraction < 1) burstFrame = requestAnimationFrame(step);
    else stopBurst();
  }
  burstFrame = requestAnimationFrame(step);
}
function reset() {
  cancelAnimationFrame(resetFrame);
  cancelAnimationFrame(clockFrame);
  clockFrame = 0;
  releasePanel();
  page?.watcher.destroy();
  window.scrollTo({ top: 0, behavior: 'instant' });
  panel.scrollTop = 0;
  // Let the reset scroll events drain before attaching fresh measurement listeners.
  resetFrame = requestAnimationFrame(guard(initialize));
}

function initialize() {
  for (const field of document.querySelectorAll('#settings input[type=checkbox]'))
    field.checked = field.defaultChecked;
  delay = 100;
  entries.length = 0;
  renderLog();
  setPaused(false);
  el('events-filter').value = '';
  el('toast').textContent = '';
  page = createChannel(window);
  window.windowWatcher = page.watcher;
  mountPanel();
  setDelay(delay);
}

/* -------------------------------------------------------------------------- */
/* Isolated browser checks and controls                                       */
/* -------------------------------------------------------------------------- */
async function runChecks() {
  const button = el('suite-run');
  button.disabled = true;
  button.textContent = 'Running…';
  try {
    const results = await runSuite(
      TinyAfterScrollWatcher,
      () => document.createElement('div'),
      (target) => target.dispatchEvent(new Event('scroll')),
      () => new TinyScrollbar(),
    );
    const passed = results.filter((entry) => entry.pass).length;
    el('suite-summary').textContent = passed + ' / ' + results.length + ' checks passed';
    el('suite-results').replaceChildren(
      ...results.map((entry) => {
        const row = node(
          'li',
          (entry.pass ? '✓ ' : '× ') + entry.name + (entry.message ? ' · ' + entry.message : ''),
        );
        row.className = entry.pass ? 'pass' : 'fail';
        return row;
      }),
    );
    el('suite-dialog').showModal();
  } catch (error) {
    notify(error.message);
  } finally {
    button.disabled = false;
    button.textContent = '▷ Run checks';
  }
}
function boot() {
  Object.assign(window, { TinyAfterScrollWatcher, TinyScrollbar });
  renderSky();
  el('demo-reset').onclick = guard(reset);
  el('config-delay').onchange = guard((event) => setDelay(event.target.value));
  for (const button of document.querySelectorAll('[data-delay]'))
    button.onclick = guard(() => setDelay(button.dataset.delay));
  el('config-scroll').onchange = el('config-stop').onchange = guard(bindLog);
  el('config-bar').onchange = guard(mountPanel);
  el('config-destroy').onclick = guard(() => {
    if (box.watcher.destroyed) mountPanel();
    else {
      releasePanel();
      record('Panel', 'Lifecycle', 'Destroyed · pending work cancelled');
      renderControls();
    }
  });
  el('panel-burst').onclick = runBurst;
  for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    panel.addEventListener(name, stopBurst, { passive: true });
  panel.addEventListener(
    'scroll',
    () => {
      el('panel-position').textContent = position(panel);
    },
    { passive: true },
  );
  for (const [id, fraction] of [
    ['top', 0],
    ['middle', 0.5],
    ['bottom', 1],
  ]) {
    el('panel-' + id).onclick = () => {
      stopBurst();
      panel.scrollTop = (panel.scrollHeight - panel.clientHeight) * fraction;
    };
  }
  el('queue-one').onclick = guard(() => enqueue(box, 'Task ' + ++box.serial));
  el('queue-three').onclick = guard(() => {
    if (box.watcher.afterScrollQueueSize > 27) {
      notify('Make room for three tasks by scrolling first.');
      return;
    }
    for (const name of ['A', 'B', 'C']) enqueue(box, name);
  });
  el('queue-next').onclick = guard(() => enqueue(box, 'First stop', true));
  el('window-queue').onclick = guard(() => enqueue(page, 'Task ' + ++page.serial));
  el('window-go').onclick = () => el('window-test').scrollIntoView({ block: 'end' });
  el('window-back').onclick = () => window.scrollTo({ top: 0 });
  el('events-filter').onchange = renderLog;
  el('events-clear').onclick = () => {
    entries.length = 0;
    renderLog();
  };
  el('events-pause').onclick = () => setPaused(!paused);
  el('suite-run').onclick = runChecks;
  initialize();
}
guard(boot)();
