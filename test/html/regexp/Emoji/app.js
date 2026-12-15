import * as emoji from '/src/v1/regexp/Emoji.mjs';
import runSuite from './suite.js';

window.emoji = emoji;

/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));

let toastTimer = 0;

/** @param {string} message */
function toast(message) {
  const node = el('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 1800);
}

/** @param {string} value */
function escapeHtml(value) {
  return value.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
}

/** @param {string} name */
function checkedValues(name) {
  return Array.from(
    document.querySelectorAll(`input[name="${name}"]:checked`),
    (input) => input.value,
  );
}

/**
 * Turn a preset select plus its checkbox group into a valid `EmojiSelection`.
 * @param {string} preset Preset value.
 * @param {string} checkboxName Checkbox group name.
 * @returns {any} Selection accepted by the module.
 */
function readSelection(preset, checkboxName) {
  if (preset === 'all') return false;
  if (preset === 'strict') return true;
  if (preset === 'text') return 'text';
  return checkedValues(checkboxName);
}

/* -------------------------------------------------------------------------- */
/* Tabs                                                                       */
/* -------------------------------------------------------------------------- */

for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => activateTab(tab.dataset.tab));
}

/** @param {string} id */
function activateTab(id) {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.classList.toggle('active', tab.dataset.tab === id);
  }
  for (const panel of document.querySelectorAll('.panel')) {
    panel.classList.toggle('active', panel.id === id);
  }
  if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
}

if (location.hash.length > 1) activateTab(location.hash.slice(1));

/* -------------------------------------------------------------------------- */
/* Extract & parse                                                            */
/* -------------------------------------------------------------------------- */

function renderExtract() {
  const text = el('extract-input').value;
  const selection = readSelection(el('extract-preset').value, 'extract-status');

  let parsed = [];
  let valid = false;
  let error = '';
  try {
    parsed = emoji.parseEmojis(text, selection);
    valid = emoji.isValidEmoji(text, selection);
  } catch (cause) {
    error = String(cause && cause.message ? cause.message : cause);
  }

  if (error) {
    el('extract-valid').innerHTML = '<span class="no">' + escapeHtml(error) + '</span>';
    el('extract-count').textContent = '—';
    el('extract-parse').innerHTML = '';
    el('extract-highlight').textContent = '';
    return;
  }

  el('extract-valid').innerHTML = valid
    ? '<span class="ok">true</span> — the whole string is one emoji'
    : '<span class="no">false</span> — not a single emoji';

  const extracted = emoji.extractEmojis(text, selection);
  el('extract-count').textContent =
    extracted.length +
    ' match' +
    (extracted.length === 1 ? '' : 'es') +
    ' — ' +
    extracted.join(' ');

  let html = '';
  let cursor = 0;
  for (const match of parsed) {
    html += escapeHtml(text.slice(cursor, match.start));
    html +=
      '<mark title="' +
      match.codePoints.map((cp) => 'U+' + cp.toString(16).toUpperCase()).join(' ') +
      '">';
    html += escapeHtml(match.emoji) + '</mark>';
    cursor = match.end;
  }
  html += escapeHtml(text.slice(cursor));
  el('extract-highlight').innerHTML = html || '<span class="meta">(empty)</span>';

  el('extract-parse').innerHTML = parsed
    .map(
      (match, index) =>
        '<tr>' +
        '<td>' +
        (index + 1) +
        '</td>' +
        '<td class="emoji-cell">' +
        escapeHtml(match.emoji) +
        '</td>' +
        '<td>' +
        match.start +
        '</td>' +
        '<td>' +
        match.end +
        '</td>' +
        '<td>' +
        match.codePoints.map((cp) => '0x' + cp.toString(16).toUpperCase()).join(' ') +
        '</td>' +
        '</tr>',
    )
    .join('');
}

document.addEventListener('input', (event) => {
  if (event.target.closest && event.target.closest('#tab-extract')) renderExtract();
});

for (const button of document.querySelectorAll('[data-fill]')) {
  button.addEventListener('click', () => {
    el('extract-input').value = button.dataset.fill;
    renderExtract();
  });
}

/* -------------------------------------------------------------------------- */
/* Regex builders                                                             */
/* -------------------------------------------------------------------------- */

function renderRegex() {
  const selection = readSelection(el('regex-preset').value, 'regex-status');
  const sample = el('regex-sample').value;

  try {
    const find = emoji.findEmojiRegex(selection);
    const single = emoji.emojiRegex(selection);

    el('regex-find-flags').textContent = find.flags;
    el('regex-find-length').textContent = String(find.source.length);
    el('regex-emoji-length').textContent = String(single.source.length);
    el('regex-all-flags').textContent = emoji.EMOJI_REGEX.flags;
    el('regex-strict-flags').textContent = emoji.FULLY_QUALIFIED_EMOJI_REGEX.flags;
    el('regex-find-source').textContent = find.source.slice(0, 2000) + '…';

    const ok = single.test(sample);
    el('regex-verdict').innerHTML = ok
      ? '<span class="ok">emojiRegex(selection).test(sample) === true</span>'
      : '<span class="no">emojiRegex(selection).test(sample) === false</span>';
  } catch (cause) {
    el('regex-verdict').innerHTML =
      '<span class="no">' + escapeHtml(String(cause && cause.message)) + '</span>';
  }

  el('regex-lastindex').textContent = String(emoji.EMOJI_REGEX.lastIndex);
}

el('regex-exec').addEventListener('click', () => {
  const match = emoji.EMOJI_REGEX.exec('a 👩🏽‍💻 b 👍🏽');
  const log = el('regex-exec-log');
  log.textContent +=
    'exec() -> ' +
    (match ? JSON.stringify(match[0]) : 'null') +
    '  lastIndex=' +
    emoji.EMOJI_REGEX.lastIndex +
    '\n';
  el('regex-lastindex').textContent = String(emoji.EMOJI_REGEX.lastIndex);
});

el('regex-reset').addEventListener('click', () => {
  emoji.EMOJI_REGEX.lastIndex = 0;
  el('regex-lastindex').textContent = '0';
  el('regex-exec-log').textContent = '';
});

for (const id of ['regex-preset', 'regex-sample']) {
  el(id).addEventListener('input', renderRegex);
  el(id).addEventListener('change', renderRegex);
}

/* -------------------------------------------------------------------------- */
/* Catalog search                                                             */
/* -------------------------------------------------------------------------- */

const searchState = { page: 1, options: null, totalPages: 1 };

/** @param {string} id */
const value = (id) => el(id).value.trim();

/** @param {string} id @returns {number | undefined} */
function optionalNumber(id) {
  const raw = value(id);
  if (raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** @param {string} raw @returns {number[] | undefined} */
function parseCodePoints(raw) {
  if (!raw) return undefined;
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  const points = parts.map((part) => Number(part));
  return points.some((point) => !Number.isInteger(point)) ? undefined : points;
}

function buildSearchOptions() {
  /** @type {Record<string, any>} */
  const options = {};

  const query = el('search-query').value;
  if (query.trim()) options.query = query;

  const names = value('search-name')
    .split('|')
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length) options.name = names.length === 1 ? names[0] : names;

  const codePoints = parseCodePoints(value('search-codepoints'));
  if (codePoints) options.codePoints = codePoints;

  if (value('search-group')) options.group = value('search-group');
  if (value('search-subgroup')) options.subgroup = value('search-subgroup');
  if (value('search-selected-group')) options.selectedGroup = value('search-selected-group');
  if (value('search-selected-subgroup')) {
    options.selectedSubgroup = value('search-selected-subgroup');
  }

  const selection = el('search-selection').value;
  options.selection = selection === 'all' ? 'all' : selection;

  const typoMap = {
    'search-maxtypos': 'maxTypos',
    'search-maxnametypos': 'maxNameTypos',
    'search-maxquerytypos': 'maxQueryTypos',
    'search-maxgrouptypos': 'maxGroupTypos',
    'search-maxsubgrouptypos': 'maxSubgroupTypos',
    'search-maxemojitypos': 'maxEmojiTypos',
    'search-maxhextypos': 'maxHexTypos',
    'search-maxcodepointtypos': 'maxCodePointTypos',
  };
  for (const [id, key] of Object.entries(typoMap)) {
    const parsed = optionalNumber(id);
    if (parsed !== undefined) options[key] = parsed;
  }

  const underscoreMap = {
    'search-allowunderscores': 'allowUnderscores',
    'search-allownameunderscores': 'allowNameUnderscores',
    'search-allowqueryunderscores': 'allowQueryUnderscores',
    'search-allowgroupunderscores': 'allowGroupUnderscores',
    'search-allowsubgroupunderscores': 'allowSubgroupUnderscores',
  };
  for (const [id, key] of Object.entries(underscoreMap)) {
    if (el(id).checked) options[key] = true;
  }

  const pageSize = optionalNumber('search-pagesize');
  if (pageSize !== undefined) options.pageSize = pageSize;

  return options;
}

/** @param {number} page */
function runSearch(page) {
  const options = searchState.options ?? buildSearchOptions();
  searchState.options = options;
  searchState.page = page;

  const request = { ...options };
  if (page > 1) {
    if (!request.pageSize) {
      toast('Pages after the first require a pageSize.');
      return;
    }
    request.page = page;
  }

  let result;
  try {
    result = emoji.searchEmojis(request);
  } catch (cause) {
    el('search-meta').textContent = 'Error: ' + (cause && cause.message);
    el('search-results').innerHTML = '';
    return;
  }

  searchState.totalPages = result.totalPages || 1;
  el('search-meta').textContent =
    result.total +
    ' match' +
    (result.total === 1 ? '' : 'es') +
    ' — page ' +
    result.page +
    ' of ' +
    (result.totalPages || 0) +
    ' — pageSize ' +
    result.pageSize;

  el('search-results').innerHTML = result.items
    .map(
      (row) =>
        '<div class="emoji-card" title="' +
        escapeHtml(row.name) +
        '\n' +
        escapeHtml(row.group + ' / ' + row.subgroup) +
        '\nv' +
        escapeHtml(row.version) +
        '">' +
        '<div class="glyph">' +
        escapeHtml(row.emoji) +
        '</div>' +
        '<div class="label">' +
        escapeHtml(row.name) +
        '</div>' +
        '<div class="status">' +
        escapeHtml(row.status) +
        '</div>' +
        '</div>',
    )
    .join('');

  el('search-page-label').textContent = 'Page ' + result.page + ' / ' + (result.totalPages || 0);
  el('search-prev').disabled = page <= 1;
  el('search-next').disabled = page >= (result.totalPages || 1);
}

el('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  searchState.options = null;
  runSearch(1);
});

el('search-prev').addEventListener('click', () => {
  if (searchState.page > 1) runSearch(searchState.page - 1);
});

el('search-next').addEventListener('click', () => {
  if (searchState.page < searchState.totalPages) runSearch(searchState.page + 1);
});

el('search-reset').addEventListener('click', () => {
  el('search-form').reset();
  searchState.options = null;
  runSearch(1);
});

const presets = {
  heart: () => {
    el('search-query').value = 'heart';
  },
  brazil: () => {
    el('search-query').value = '🇧🇷';
  },
  typo: () => {
    el('search-name').value = 'red haert';
    el('search-maxtypos').value = '1';
  },
  hex: () => {
    el('search-query').value = 'U+1F600';
  },
};

for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => {
    presets[button.dataset.preset]();
    searchState.options = null;
    runSearch(1);
  });
}

/* -------------------------------------------------------------------------- */
/* Groups                                                                     */
/* -------------------------------------------------------------------------- */

function renderGroups() {
  const groups = emoji.listEmojiGroups();
  el('groups-list').innerHTML = groups
    .map(
      (entry) =>
        '<div class="group-card">' +
        '<h3 data-group="' +
        escapeHtml(entry.group) +
        '">' +
        escapeHtml(entry.group) +
        ' (' +
        entry.subgroups.length +
        ')</h3>' +
        '<ul>' +
        entry.subgroups
          .map(
            (subgroup) =>
              '<li><button type="button" data-subgroup="' +
              escapeHtml(subgroup) +
              '" data-parent="' +
              escapeHtml(entry.group) +
              '">' +
              escapeHtml(subgroup) +
              '</button></li>',
          )
          .join('') +
        '</ul></div>',
    )
    .join('');

  for (const button of el('groups-list').querySelectorAll('button[data-subgroup]')) {
    button.addEventListener('click', () => {
      el('search-form').reset();
      el('search-selected-group').value = button.dataset.parent;
      el('search-selected-subgroup').value = button.dataset.subgroup;
      searchState.options = null;
      activateTab('tab-search');
      runSearch(1);
    });
  }

  for (const heading of el('groups-list').querySelectorAll('h3[data-group]')) {
    heading.addEventListener('click', () => {
      el('search-form').reset();
      el('search-selected-group').value = heading.dataset.group;
      searchState.options = null;
      activateTab('tab-search');
      runSearch(1);
    });
  }
}

function fillCategorySelects() {
  const groups = emoji.listEmojiGroups();
  const groupSelect = el('search-selected-group');
  const subgroupSelect = el('search-selected-subgroup');

  groupSelect.innerHTML =
    '<option value="">(any)</option>' +
    groups
      .map(
        (entry) =>
          '<option value="' +
          escapeHtml(entry.group) +
          '">' +
          escapeHtml(entry.group) +
          '</option>',
      )
      .join('');

  const subgroups = [...new Set(groups.flatMap((entry) => entry.subgroups))];
  subgroupSelect.innerHTML =
    '<option value="">(any)</option>' +
    subgroups
      .map(
        (subgroup) =>
          '<option value="' + escapeHtml(subgroup) + '">' + escapeHtml(subgroup) + '</option>',
      )
      .join('');
}

/* -------------------------------------------------------------------------- */
/* Plugins                                                                    */
/* -------------------------------------------------------------------------- */

const pluginTemplates = {
  translation: {
    groups: { 'Smileys & Emotion': 'Rostos e Emoções' },
    subgroups: { 'face-smiling': 'Rostos felizes' },
    names: { '😀': ['rosto sorridente', 'cara feliz'] },
  },
  aliases: {
    aliases: { '🇧🇷': ['Brasil', 'bandeira brasileira'] },
  },
  addition: {
    additions: {
      '😀😀': { group: 'Smileys & Emotion', subgroup: 'face-smiling', name: 'double smile' },
    },
  },
  invalid: {
    groups: { 'Not A Group': 'Nope' },
  },
};

/** @type {Array<() => void>} */
const uninstallers = [];

function logPlugin(message) {
  el('plugin-log').textContent = message + '\n' + el('plugin-log').textContent;
}

function refreshPluginCount() {
  el('plugin-count').textContent = String(uninstallers.length);
}

el('plugin-install').addEventListener('click', () => {
  let parsed;
  try {
    parsed = JSON.parse(el('plugin-json').value);
  } catch (cause) {
    logPlugin('JSON error: ' + cause.message);
    return;
  }

  try {
    const uninstall = emoji.installEmojiPlugin(parsed, {
      allowNewEmojis: el('plugin-allow-new').checked,
    });
    uninstallers.push(uninstall);
    logPlugin('Installed plugin #' + uninstallers.length + '.');
  } catch (cause) {
    logPlugin('Rejected: ' + cause.message);
  }

  refreshPluginCount();
  fillCategorySelects();
  renderGroups();
});

el('plugin-uninstall').addEventListener('click', () => {
  const uninstall = uninstallers.pop();
  if (!uninstall) return logPlugin('No plugin to uninstall.');
  try {
    uninstall();
    logPlugin('Uninstalled the last plugin.');
  } catch (cause) {
    logPlugin('Error: ' + cause.message);
  }
  refreshPluginCount();
  fillCategorySelects();
  renderGroups();
});

el('plugin-reset').addEventListener('click', () => {
  while (uninstallers.length) uninstallers.pop()();
  logPlugin('All plugins removed.');
  refreshPluginCount();
  fillCategorySelects();
  renderGroups();
});

for (const button of document.querySelectorAll('[data-plugin]')) {
  button.addEventListener('click', () => {
    el('plugin-json').value = JSON.stringify(pluginTemplates[button.dataset.plugin], null, 2);
  });
}

/* -------------------------------------------------------------------------- */
/* Suite                                                                      */
/* -------------------------------------------------------------------------- */

el('suite-run').addEventListener('click', () => {
  const output = el('suite-output');
  output.innerHTML = '';
  const results = runSuite(emoji);
  let passed = 0;

  for (const result of results) {
    if (result.group) {
      const item = document.createElement('li');
      item.className = 'group';
      item.textContent = result.group;
      output.appendChild(item);
      continue;
    }
    if (result.pass) passed++;
    const item = document.createElement('li');
    item.className = result.pass ? 'pass' : 'fail';
    item.textContent = result.pass ? result.name : result.name + ' — ' + result.message;
    output.appendChild(item);
  }

  const total = results.filter((result) => !result.group).length;
  el('suite-summary').textContent = passed + ' / ' + total + ' checks passed.';
});

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

function boot() {
  const groups = emoji.listEmojiGroups();
  const total = emoji.searchEmojis().total;
  el('catalog-stats').textContent =
    groups.length +
    ' groups · ' +
    groups.reduce((sum, entry) => sum + entry.subgroups.length, 0) +
    ' subgroups · ' +
    total +
    ' catalog entries · ' +
    emoji.searchEmojis({ selection: 'strict' }).total +
    ' fully qualified';

  fillCategorySelects();
  renderGroups();
  renderExtract();
  renderRegex();
  runSearch(1);
  el('plugin-json').value = JSON.stringify(pluginTemplates.translation, null, 2);
}

boot();
