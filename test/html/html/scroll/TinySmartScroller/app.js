import TinySmartScroller from '/src/v1/libs/html/scroll/TinySmartScroller.mjs';
import TinyScrollbar from '/src/v1/libs/html/scroll/TinyScrollbar.mjs';
import TinyTextarea from '/src/v1/libs/text/TinyTextarea.mjs';
import runSuite from './suite.js';

/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));
const chat = el('chat');
const events = ['onScrollBoundary', 'onExtraScrollBoundary', 'onScrollPause', 'onAutoScroll'];
let composer,
  scroller,
  bar,
  streamTimer,
  toastTimer,
  frame,
  sequence = 0,
  paused = false;
const delayed = new Map();
const history = [];

function notify(message) {
  el('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el('toast').textContent = '';
  }, 3200);
}

function guard(action) {
  return (...args) => {
    try {
      return action(...args);
    } catch (error) {
      notify(error.message);
      record('Playground', error.message);
    }
  };
}

function node(tag, text = '', className = '') {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
}

/* -------------------------------------------------------------------------- */
/* Live measurements and event history                                        */
/* -------------------------------------------------------------------------- */
function renderLog() {
  const list = el('log');
  const filter = el('events-filter').value;
  list.replaceChildren(
    ...history.filter((entry) => !filter || entry.name === filter).map((entry) => entry.row),
  );
  list.scrollTop = 0;
}

function record(name, detail) {
  if (paused) return;
  const row = node('li');
  if (name === 'Playground') row.dataset.action = '';
  row.append(node('time', new Date().toTimeString().slice(0, 8)), node('b', name), detail);
  history.unshift({ name, row });
  const list = el('log');
  const filter = el('events-filter').value;
  if (!filter || filter === name) {
    const offset = list.scrollTop;
    list.prepend(row);
    if (offset > 0) list.scrollTop = offset + row.offsetHeight;
  }
  if (history.length > 100) history.pop().row.remove();
}

function renderMetrics() {
  const height = chat.scrollHeight;
  const view = chat.clientHeight;
  const range = Math.max(0, height - view);
  const top = Math.min(range, Math.max(0, chat.scrollTop));
  const percent = range ? Math.round((100 * top) / range) : 0;
  el('metrics-state').textContent = !range
    ? 'Fits'
    : top < 1
      ? 'Top'
      : range - top < 1
        ? 'Bottom'
        : 'Middle';
  el('metrics-follow').textContent = !scroller.getAutoScrollBottom()
    ? 'Follow off'
    : scroller.isScrollPaused()
      ? 'Follow paused'
      : 'Following';
  el('metrics-progress').value = percent;
  el('metrics-percent').textContent = percent + '%';
  for (const [key, value] of Object.entries({ top, bottom: range - top, view, height }))
    el('metrics-' + key).textContent = Math.round(value) + ' px';
  el('feed-count').textContent = chat.querySelectorAll('.message').length;
  el('feed-mode').textContent = bar ? 'TinyScrollbar' : 'Native';
}
function measure() {
  if (!frame)
    frame = requestAnimationFrame(
      guard(() => {
        frame = 0;
        renderMetrics();
      }),
    );
}

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */
function mount(initialPosition) {
  const form = el('config-form');
  if (!form.checkValidity()) {
    form.querySelector('details').open = true;
    form.reportValidity();
    return;
  }
  const options = {
    initialPosition,
    correctionDirection: el('config-direction').value,
    autoScrollBottom: el('config-follow').checked,
    preserveScrollOnLayoutShift: el('config-preserve').checked,
    preservePositionOnly: el('config-only').checked,
    observeMutations: el('config-observe').checked,
    querySelector: el('config-filter').checked ? '.message' : null,
    debounceTime: el('config-delay').valueAsNumber,
    extraScrollBoundary: el('config-extra').valueAsNumber,
  };
  scroller?.destroy();
  bar?.destroy();
  bar = undefined;
  if (el('config-bar').checked)
    bar = new TinyScrollbar({ root: chat, nested: false, preset: 'simple', thumbColor: '#91b7ff' });
  scroller = new TinySmartScroller(chat, { ...options, scrollbar: bar });
  window.tinyScroller = window.scroller = scroller;
  window.tinyScrollbar = bar;
  if (el('config-simple').checked) scroller.addSimpleOnHeight([]);
  for (const name of events)
    scroller.on(name, ({ status, scrollTop, clientHeight, scrollHeight }) => {
      record(
        name,
        [status ?? '–', Math.round(scrollTop) + ' px', clientHeight + ' / ' + scrollHeight].join(
          ' · ',
        ),
      );
      measure();
    });
  record('Playground', 'Mounted · ' + initialPosition + ' · ' + options.correctionDirection);
  measure();
}

function configure(event) {
  const field = event.target;
  if (field.id === 'config-initial') return;
  if (!field.reportValidity()) {
    field.value = field.defaultValue;
    notify('Enter a whole number within the allowed range.');
  }
  if (field.id === 'config-direction') scroller.correctionDirection = field.value;
  else if (field.id === 'config-only') scroller.preservePositionOnly = field.checked;
  else if (field.id === 'config-extra') scroller.setExtraScrollBoundary(field.valueAsNumber);
  else mount('preserve');
  el('config-only').disabled = el('config-direction').disabled = !el('config-preserve').checked;
  record(
    'Playground',
    field.id.slice(7) + ' · ' + (field.type === 'checkbox' ? field.checked : field.value),
  );
  measure();
}

/* -------------------------------------------------------------------------- */
/* Local media fixtures and editable messages                                 */
/* -------------------------------------------------------------------------- */
const samples = [
  [
    'Mira Chen',
    'MC',
    'The trail opens just above the lake. Tap the panorama to expand it, then try the same resize in Center mode.',
  ],
  ['Theo Park', 'TP', 'I caught the last light on the ridge.'],
  [
    'Nora Bell',
    'NB',
    'Try jumping to the middle and adding a message above the stream. Watch the scroll offset change while the same line stays in view.',
  ],
  ['Mira Chen', 'MC', 'The second lookout is a little higher. The view changes quickly at dusk.'],
  ['Theo Park', 'TP', 'I saved a smaller preview for the trip back.'],
  [
    'Nora Bell',
    'NB',
    'At the bottom, start Auto chat to follow new messages. Scroll up a little to pause following.',
  ],
];

// A self-contained landscape keeps resize tests independent of remote image servers.
const panorama = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 330" width="760" height="330">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#526bc7"/><stop offset=".55" stop-color="#f5a397"/><stop offset=".72" stop-color="#ffcf91"/><stop offset="1" stop-color="#637cbd"/></linearGradient>
<linearGradient id="lake" x2="0" y2="1"><stop stop-color="#eab6ab"/><stop offset="1" stop-color="#416db5"/></linearGradient>
<path id="pine" d="M0 0l-5 16h3l-7 13h5l-8 16H12L4 29h5L2 16h3z"/>
</defs>
<path fill="url(#sky)" d="M0 0H760V330H0z"/>
<circle cx="494" cy="143" r="55" fill="#ffdfac"/><circle cx="494" cy="143" r="73" fill="#ffdcac" opacity=".12"/>
<path fill="#ffccae" opacity=".55" d="M18 91l160-7 33 6 92 3H18m510-30 94-7 89 7zM350 116l95-7 38 7z"/>
<path fill="#a479a9" d="M0 190l75-73 65 46 90-60 65 65 74-40 50 44 44-16 61 28 121-95 115 56v90H0"/>
<path fill="#575c9b" d="M0 184L170 87l92 74 32-11 119 66H0M470 210l135-77 20 10 72-53 63 25v100z"/>
<path fill="#e7bdca" d="M120 116l50-29 56 45-37-17-19-18-9 13-12 1-30 20 17-18zM656 120l41-30 48 19-43-7 9 12-20-14z"/>
<path fill="#35487c" d="M0 105l107 49 49 2 75 30 80 7 56 24H0m507-6 119-31 43-21 91-20v81z"/>
<path fill="url(#lake)" d="M0 208H760V330H0z"/>
<path stroke="#ffdfb7" stroke-width="3" opacity=".75" d="M440 217h83m-55 8h68m-86 9h57m-36 12h59m-48 13h28m-54 14h39m-280-51h122m-61 16h56"/>
<g fill="#1a3057"><path d="M0 160l161 51 71 21-108 8 170 90H0m760-158-145 55 72 8-174 95h247z"/>
${Array.from({ length: 52 }, (_, i) => {
  const x = i < 26 ? i * 6 : 760 - (i - 26) * 6;
  const y = 177 + Math.min(x, 760 - x) * 0.35;
  const k = 0.45 + ((i * 17) % 9) / 9;
  return (
    '<use href="#pine" transform="translate(' + x + ' ' + (y - 42 * k) + ') scale(' + k + ')"/>'
  );
}).join('')}</g>
<g fill="#101f40"><path d="M0 221l260 109H0m760-72-215 72h215z"/><use href="#pine" transform="translate(55 110) scale(4)"/><use href="#pine" transform="translate(130 194) scale(2.5)"/><use href="#pine" transform="translate(690 147) scale(3.3)"/></g>
<path fill="none" stroke="#343663" stroke-width="2" d="M366 73q9-3 13 4 5-8 13-6m-48 20q6-2 9 3 5-6 10-4"/></svg>`;
const landscape = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(panorama);
const base64 = 'data:image/svg+xml;base64,' + btoa(panorama);

function cancelDelay(row) {
  clearTimeout(delayed.get(row));
  delayed.delete(row);
}
function toggleMedia(media) {
  media.classList.toggle('expanded');
  record('Playground', media.classList.contains('expanded') ? 'Media expanded' : 'Media collapsed');
  measure();
}
function makeMedia(kind, row) {
  const media = node(kind === 'frame' ? 'iframe' : kind === 'video' ? 'video' : 'img', '', 'media');
  media.title = 'Lake at dusk · activate to resize';
  if (kind === 'frame') {
    media.title = 'Local landscape frame';
    media.srcdoc =
      '<body style="margin:0;background:#101319"><img width="100%" src="' + landscape + '"></body>';
    const resize = node('button', 'Resize frame');
    resize.type = 'button';
    resize.addEventListener('click', () => toggleMedia(media));
    row.querySelector('.content').append(resize);
    media.addEventListener('load', measure);
  } else {
    media.tabIndex = 0;
    media.setAttribute('role', 'button');
    media.setAttribute('aria-label', media.title);
    media.addEventListener('click', () => toggleMedia(media));
    media.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        media.click();
      }
    });
    if (kind === 'video') {
      media.poster = landscape;
      media.setAttribute('width', '760');
      media.setAttribute('height', '330');
    } else {
      media.alt = 'Sunset over a mountain lake';
      media.addEventListener('load', measure);
      if (kind === 'delayed') {
        const hint = node('small', 'Loading image in 2 seconds…');
        row.querySelector('.content').append(hint);
        media.alt = '';
        delayed.set(
          row,
          setTimeout(() => {
            delayed.delete(row);
            hint.remove();
            media.alt = 'Sunset over a mountain lake';
            media.addEventListener('load', () => record('Playground', 'Delayed image loaded'), {
              once: true,
            });
            media.src = landscape;
          }, 2000),
        );
      } else media.src = kind === 'base64' ? base64 : landscape;
    }
  }
  row.querySelector('.content').append(media);
}

function message(kind, text) {
  const id = ++sequence;
  const [name, initials, sample] = text ? ['You', 'YO', text] : samples[(id - 1) % samples.length];
  const row = node('article', '', 'message');
  row.dataset.id = String(id);
  const body = node('div');
  const byline = node('div', '', 'byline');
  const content = node('div', '', 'content');
  const copy = node(
    'span',
    kind === 'text' || text ? sample : kind === 'image' ? 'Tap the image to change its size.' : '',
  );
  const edit = node('button', 'Edit', 'edit');
  const remove = node('button', 'Remove');
  edit.type = remove.type = 'button';
  byline.append(
    node('strong', name),
    node('small', '#' + String(id).padStart(3, '0')),
    edit,
    remove,
  );
  content.append(copy);
  body.append(byline, content);
  row.append(node('div', initials, 'avatar'), body);
  if (kind !== 'text') makeMedia(kind, row);
  edit.addEventListener('click', () => {
    const value = prompt('Edit message', copy.textContent);
    if (value !== null) {
      copy.textContent = value;
      record('Playground', 'Edited #' + id);
      measure();
    }
  });
  remove.addEventListener('click', () => {
    cancelDelay(row);
    row.remove();
    record('Playground', 'Removed #' + id);
    measure();
  });
  return row;
}

function clearStream() {
  for (const row of delayed.keys()) cancelDelay(row);
  for (const row of chat.querySelectorAll('.message')) row.remove();
  sequence = 0;
  measure();
}

function append(kind, text) {
  const prepend = kind === 'prepend';
  const rows = chat.querySelectorAll('.message');
  const count = kind === 'batch' ? 30 : 1;
  const excess = Math.max(0, rows.length + count - 100);
  for (let i = 0; i < excess; i++) {
    const row = rows[prepend ? rows.length - i - 1 : i];
    cancelDelay(row);
    row.remove();
  }
  const batch = document.createDocumentFragment();
  for (let i = 0; i < count; i++) batch.append(message(prepend || count > 1 ? 'text' : kind, text));
  if (prepend) chat.prepend(batch);
  else chat.append(batch);
  record(
    'Playground',
    prepend ? 'Prepended message' : 'Added ' + (count > 1 ? '30 messages' : kind),
  );
  measure();
}
function stream(active) {
  clearInterval(streamTimer);
  streamTimer = undefined;
  if (active)
    streamTimer = setInterval(
      guard(() => append('text')),
      2200,
    );
  el('feed-auto').textContent = active ? 'Ⅱ Stop chat' : '▶ Auto chat';
  el('feed-auto').setAttribute('aria-pressed', String(active));
}

function addContent(kind) {
  if (kind === 'empty') {
    stream(false);
    clearStream();
    record('Playground', 'Cleared stream');
  } else if (kind === 'resize') {
    const bounds = chat.getBoundingClientRect();
    const media = [...chat.querySelectorAll('.media')].filter((item) => {
      const rect = item.getBoundingClientRect();
      return rect.bottom > bounds.top && rect.top < bounds.bottom;
    });
    if (!media.length) notify('Scroll to an image, frame or video first.');
    media.forEach(toggleMedia);
  } else append(kind);
}

function reset() {
  stream(false);
  scroller?.destroy();
  bar?.destroy();
  scroller = bar = undefined;
  el('config-form').reset();
  el('config-only').disabled = el('config-direction').disabled = false;
  el('feed-compose').reset();
  composer.refresh();
  clearStream();
  history.length = 0;
  el('events-filter').value = '';
  setPaused(false);
  renderLog();
  el('config-form').querySelector('details').open = false;
  el('toast').textContent = '';
  for (let i = 0; i < 18; i++) chat.append(message(i % 5 === 1 ? 'image' : 'text'));
  mount(el('config-initial').value);
}

function setPaused(value) {
  paused = value;
  el('events-pause').textContent = value ? 'Resume' : 'Pause';
  el('events-pause').setAttribute('aria-pressed', String(value));
}

/* -------------------------------------------------------------------------- */
/* Page controls                                                              */
/* -------------------------------------------------------------------------- */
/** Each check owns its panel and never mutates the live chat. */
function withFixture(test) {
  const panel = node('div', '', 'fixture');
  const item = node('img');
  panel.append(item);
  document.body.append(panel);
  panel.scrollTop = 50;
  const center = () => item.getBoundingClientRect().top + item.offsetHeight / 2;
  const click = () =>
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, clientY: 30, detail: 1 }));
  try {
    const resize = () => {
      item.classList.add('expanded');
      item.dispatchEvent(new Event('load'));
    };
    return test({ panel, item, center, click, resize, offset: () => panel.scrollTop });
  } finally {
    panel.remove();
  }
}

function boot() {
  Object.assign(window, { TinySmartScroller, TinyScrollbar, TinyTextarea });
  composer = new TinyTextarea(el('feed-input'), { maxRows: 5, extraHeight: 2 });
  window.tinyTxtarea = composer;
  el('config-form').addEventListener('submit', (event) => event.preventDefault());
  el('config-form').addEventListener('change', guard(configure));
  el('config-apply').onclick = guard(() => mount(el('config-initial').value));
  el('feed-reset').onclick = guard(reset);
  el('feed-auto').onclick = () => stream(!streamTimer);
  el('feed-tools').addEventListener(
    'click',
    guard((event) => {
      const kind = event.target.closest('[data-add]')?.dataset.add;
      if (!kind) return;
      el('feed-menu').hidePopover();
      addContent(kind);
    }),
  );
  el('feed-top').onclick = guard(() => scroller.scrollToTop());
  el('feed-middle').onclick = () => {
    chat.scrollTop = (chat.scrollHeight - chat.clientHeight) / 2;
  };
  el('feed-bottom').onclick = guard(() => scroller.scrollToBottom());
  el('feed-compose').onsubmit = guard((event) => {
    event.preventDefault();
    const input = el('feed-input');
    if (!input.value.trim()) return;
    append('text', input.value.trim());
    input.value = '';
    composer.refresh();
    input.focus({ preventScroll: true });
  });
  el('feed-input').onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      el('feed-compose').requestSubmit();
    }
  };
  el('events-filter').onchange = () => {
    el('log').scrollTop = 0;
    renderLog();
  };
  el('events-clear').onclick = () => {
    history.length = 0;
    renderLog();
  };
  el('events-pause').onclick = () => setPaused(!paused);
  chat.addEventListener('scroll', measure, { passive: true });
  new ResizeObserver(measure).observe(chat);
  el('suite-run').onclick = guard(() => {
    const results = runSuite(TinySmartScroller, withFixture);
    const passed = results.filter((entry) => entry.pass).length;
    el('suite-summary').textContent = passed + ' / ' + results.length + ' checks passed';
    el('suite-results').replaceChildren(
      ...results.map((entry) =>
        node(
          'li',
          (entry.pass ? '✓ ' : '× ') + entry.name + (entry.message ? ' · ' + entry.message : ''),
          entry.pass ? 'pass' : 'fail',
        ),
      ),
    );
    el('suite-dialog').showModal();
  });
  reset();
}
guard(boot)();
