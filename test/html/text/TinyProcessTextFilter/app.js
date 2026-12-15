import { literals } from './htmlSafety.mjs';
import HtmlEscape from '/src/v1/libs/text/TinyProcessTextFilter/plugins/HtmlEscape.mjs';
import TinyProcessTextFilter from '/src/v1/libs/text/TinyProcessTextFilter.mjs';

import { cases, checkCase, createFilter, htmlSamples } from './cases.mjs';

const source = document.querySelector('#source');
const rules = document.querySelector('#rules');

const results = document.querySelector('#results');
const error = document.querySelector('#error');
const preview = document.querySelector('#preview');
const body = document.querySelector('#results tbody');

const examples = document.querySelector('#examples');
const batchInput = document.querySelector('#batchInput');
const switchLabels = {
  html: 'HTML templates',
  markdown: 'Markdown templates',
  regexp: 'Custom regular expressions',
  htmlComments: 'Skip comments and CDATA',
  htmlRawText: 'Protect raw HTML bodies',
  htmlVoidElements: 'Recognize void elements',
  htmlSelfClosing: 'Recognize self-closing tags',
  htmlImplicitEnds: 'Allow omitted closing tags',
  markdownEscapes: 'Respect Markdown escapes',
  markdownExact: 'Match exact marker widths',
  markdownSkipHtml: 'Skip HTML syntax in Markdown',
  ignoreCode: 'Protect code spans and fences',
  nested: 'Allow nested matches',
  priority: 'Use category priorities',
  captures: 'Count captured content only',
  mergeNested: 'Merge nested fragments of the same category',
};
const optionsPanel = document.querySelector('#processing');
const categoryPanel = document.querySelector('#categorySwitches');
const optionInputs = new Map();
const categoryInputs = new Map();

function checkbox(container, label, name) {
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = name;
  input.checked = true;
  wrapper.append(input, label);
  container.append(wrapper);
  return input;
}

for (const [key, label] of Object.entries(switchLabels)) {
  optionInputs.set(key, checkbox(document.querySelector('#switches'), label, key));
}

function syncCategories(definitions) {
  const ids = new Set(definitions.map((rule) => rule.id));
  for (const [id, input] of categoryInputs) {
    if (!ids.has(id)) {
      input.parentElement.remove();
      categoryInputs.delete(id);
    }
  }
  for (const id of ids) {
    if (!categoryInputs.has(id)) categoryInputs.set(id, checkbox(categoryPanel, id, id));
  }
  categoryPanel.hidden = !categoryInputs.size;
}

function applySettings(settings = {}) {
  for (const [key, input] of optionInputs) input.checked = settings[key] !== false;
  for (const [id, input] of categoryInputs) input.checked = settings.categories?.[id] !== false;
}

function selectedSettings() {
  const disabled = (inputs) =>
    Object.fromEntries(
      [...inputs].filter(([, input]) => !input.checked).map(([id]) => [id, false]),
    );
  return { ...disabled(optionInputs), categories: disabled(categoryInputs) };
}

optionsPanel.onchange = () => {
  examples.value = '';
  render();
};
document.querySelector('#resetRules').onclick = () => {
  applySettings();
  examples.value = '';
  render();
};

const mixedRules = [
  { id: 'strong', htmlTag: 'strong' },
  { id: 'strong', markdown: '**' },
  { id: 'tag', pattern: '#([a-z]+)', flags: 'i' },
];
const presets = [
  {
    name: 'Getting started · HTML, Markdown and hashtags',
    input: source.defaultValue,
    definitions: mixedRules,
    batch: JSON.parse(batchInput.defaultValue),
  },
  {
    name: 'Getting started · Keep markup for one category',
    input: '**Hello** @Maria and #friends',
    definitions: [
      ...mixedRules,
      { id: 'mention', pattern: '@([a-z]+)', flags: 'i', includeTags: true },
    ],
    batch: ['**Hello**', '@Maria', '#friends'],
  },
  {
    name: 'Batch · Unicode, duplicates and empty strings',
    input: '**Hi** 😀',
    definitions: mixedRules,
    batch: ['**Hi**', '', '😀', '**Hi**'],
  },
  {
    name: 'Batch · Matches stop at input boundaries',
    input: '**one two**',
    definitions: mixedRules,
    batch: ['**one', 'two**'],
  },
  ...cases.map(([name, definitions, input, , , settings]) => ({
    settings,
    name,
    definitions,
    input,
    batch: [input, '', input],
  })),
];

const groups = new Map();
for (const { name } of presets) {
  const group = name.includes(' · ') ? name.split(' · ')[0] : 'Getting started';
  if (!groups.has(group)) {
    const element = document.createElement('optgroup');
    element.label = group;
    groups.set(group, element);
    examples.append(element);
  }
  groups.get(group).append(new Option(name, name));
}

function loadExample(name) {
  const preset = presets.find((item) => item.name === name);
  if (!preset) return;
  examples.value = name;
  syncCategories(preset.definitions);
  applySettings(preset.settings);
  source.value = preset.input;
  rules.value = JSON.stringify(preset.definitions, null, 2);
  batchInput.value = JSON.stringify(preset.batch);
  render();
}

examples.onchange = () => loadExample(examples.value);
document.querySelector('#clear').onclick = () => {
  examples.value = '';
  rules.value = '[]';
  render();
};

function renderCounts(body, result) {
  const colors = new Map();
  body.replaceChildren();
  for (const [id, count] of Object.entries(result.characterStats)) {
    const row = body.insertRow();
    const color = id === 'unfiltered' ? 'transparent' : 'hsl(' + colors.size * 137.5 + ' 80% 85%)';
    colors.set(id, color);
    const label = row.insertCell();
    label.textContent = id;
    label.style.backgroundColor = color;
    row.insertCell().textContent = result.stats[id] ?? '—';
    row.insertCell().textContent = count;
  }
  return colors;
}

function renderBatch(filter, applyEscapes, restoreOptions) {
  const output = document.querySelector('#batchOutput');
  const message = document.querySelector('#batchError');
  try {
    const batch = filter.processMany(JSON.parse(document.querySelector('#batchInput').value));
    document.querySelector('#batchTotal').textContent = batch.totalCharacters;
    document.querySelector('#batchSegments').textContent = batch.totalSegments;
    document.querySelector('#batchTags').textContent = batch.totalTagCharacters;
    renderCounts(document.querySelector('#batchCounts'), batch);
    document.querySelector('#batchRaw').textContent = JSON.stringify(
      batch.results.map((item) => filter.unprocess(item, 'rawText', applyEscapes, restoreOptions)),
    );
    document.querySelector('#batchText').textContent = JSON.stringify(
      batch.results.map((item) => filter.unprocess(item, 'text', applyEscapes, restoreOptions)),
    );
    document.querySelector('#batchJson').textContent = JSON.stringify(batch, null, 2);
    output.hidden = false;
    message.textContent = '';
  } catch (err) {
    output.hidden = true;
    message.textContent = err.message;
  }
}

function renderReplacement(filter, text) {
  const mode = document.querySelector('#replaceMode').value;
  const output = document.querySelector('#replaceOutput');
  const trace = document.querySelector('#replaceTrace');
  document.querySelector('#replaceMapLabel').hidden = mode !== 'map';
  const events = [];
  try {
    const handler =
      mode === 'map'
        ? JSON.parse(document.querySelector('#replaceMap').value)
        : (value, { segment }) => {
            if (segment.filterId === 'unfiltered') return undefined;
            return mode === 'upper' ? value.toUpperCase() : value.toLowerCase();
          };
    output.value = filter.replace(text, handler, {
      field: document.querySelector('#replaceField').value,
      onTrace({ source, ...event }) {
        events.push(event);
      },
    });
    trace.textContent = JSON.stringify(events, null, 2);
  } catch (err) {
    output.value = err.message;
    trace.textContent = '';
  }
}

for (const control of document.querySelectorAll(
  '#replaceMode, #replaceField, #replaceMap, #htmlPolicies, #escapeOrder, #escapeOutput, #keepEncoded',
)) {
  control.addEventListener('input', render);
}

function render() {
  try {
    const definitions = JSON.parse(rules.value);
    if (!Array.isArray(definitions)) throw new TypeError('Expected an array of categories.');
    syncCategories(definitions);
    const settings = selectedSettings();
    document.querySelector('#settingsJson').textContent = JSON.stringify(settings, null, 2);
    const filter = createFilter(TinyProcessTextFilter, definitions, settings);
    const text = source.value;
    const order = document.querySelector('#escapeOrder').value;
    const htmlOutput = document.querySelector('#htmlOutput');
    htmlOutput.value = '';
    const policy = JSON.parse(document.querySelector('#htmlPolicies').value);
    const plugins = {
      html: Object.assign((value) => HtmlEscape(value, policy), { inverse: HtmlEscape.inverse }),
      upper: (value) => value.toUpperCase(),
    };
    htmlOutput.value = plugins.html(text);
    for (const id of order.split(',').filter(Boolean)) filter.registerEscape(id, plugins[id]);
    const result = filter.process(text);
    document.querySelector('#total').textContent = result.totalCharacters;
    const colors = renderCounts(body, result);
    preview.replaceChildren();
    for (const { rawText, tagCharacters, text: value, filterId } of result.vectorData) {
      const mark = document.createElement('mark');
      mark.style.backgroundColor = colors.get(filterId);
      mark.title = `${filterId} · ${tagCharacters} markup characters · ${rawText}`;
      mark.textContent = value;
      preview.append(mark);
    }
    const applyEscapes = document.querySelector('#escapeOutput').checked;
    const restoreOptions = document.querySelector('#keepEncoded').checked
      ? { restore: false }
      : undefined;
    const raw = filter.unprocess(result, 'rawText', applyEscapes, restoreOptions);
    document.querySelector('#rawOutput').value = raw;
    document.querySelector('#textOutput').value = filter.unprocess(
      result,
      'text',
      applyEscapes,
      restoreOptions,
    );
    document.querySelector('#roundTrip').textContent =
      raw === text
        ? 'Original text restored exactly.'
        : 'Reconstructed text includes automatic escapes.';
    document.querySelector('#json').textContent = JSON.stringify(result, null, 2);
    renderReplacement(filter, text);
    renderBatch(filter, applyEscapes, restoreOptions);
    error.textContent = '';
    results.hidden = false;
  } catch (err) {
    error.textContent = err.message;
    results.hidden = true;
  }
}

for (const editor of [source, rules, batchInput]) {
  editor.addEventListener('input', () => {
    examples.value = '';
    render();
  });
}
render();

function checkDom() {
  const parser = new DOMParser();
  const template = document.createElement('template');
  for (const [tag, sourceText] of htmlSamples) {
    const doc = parser.parseFromString(sourceText, 'text/html');
    const expected = Array.from(doc.querySelectorAll(tag), (el) => el.innerHTML);
    const filter = new TinyProcessTextFilter().register(tag, TinyProcessTextFilter.htmlTag(tag));
    const raw = filter.process(sourceText).separatedTexts[1].segments;
    // Normalize omitted end tags for DOM comparison only. The shared suite checks raw offsets.
    const actual = raw.map((value) => {
      template.innerHTML = value;
      return template.innerHTML;
    });
    if (JSON.stringify(expected) !== JSON.stringify(actual))
      throw new Error('DOM mismatch for ' + sourceText);
  }
}

function checkPresets() {
  const names = new Set();
  for (const preset of presets) {
    if (names.has(preset.name)) throw new Error('Duplicate example ' + preset.name);
    names.add(preset.name);
    const { definitions, settings, input, batch } = JSON.parse(JSON.stringify(preset));
    const filter = createFilter(TinyProcessTextFilter, definitions, settings);
    const originals = filter.processMany(batch).results.map((item) => filter.unprocess(item));
    if (
      filter.unprocess(filter.process(input)) !== input ||
      JSON.stringify(originals) !== JSON.stringify(batch)
    ) {
      throw new Error('Example round trip failed for ' + preset.name);
    }
  }
}

function runChecks() {
  const rows = document.querySelector('#checks');
  rows.replaceChildren();
  let passed = 0;
  for (const scenario of cases) {
    const [name, , , expected] = scenario;
    const row = rows.insertRow();
    const load = document.createElement('button');
    load.textContent = name;
    load.onclick = () => {
      loadExample(name);
      source.focus();
    };
    row.insertCell().append(load);
    row.insertCell().textContent = JSON.stringify(expected);
    const status = row.insertCell();
    try {
      checkCase(TinyProcessTextFilter, scenario);
      status.textContent = 'Passed';
      status.className = 'pass';
      passed++;
    } catch (err) {
      status.textContent = err.message;
      status.className = 'fail';
    }
  }
  document.querySelector('#checkSummary').textContent = passed + ' / ' + cases.length + ' passed';
  const dom = document.querySelector('#domChecks');
  try {
    const sample = '<b title=">">Hello</b><script>alert(1)</script>&amp;';
    const encoder = new TinyProcessTextFilter().registerEscape('html', HtmlEscape);
    const domSamples = [
      sample,
      ...literals,
      ...literals.flatMap((a) => literals.map((b) => a + b)),
    ];
    const parser = new DOMParser();
    for (const [index, input] of domSamples.entries()) {
      const result = encoder.process(input);
      const restored = document.createElement('div');
      restored.textContent = encoder.unprocess(result);
      if (restored.childElementCount || restored.textContent !== input)
        throw new Error('HTML round trip mismatch at ' + index);
      const encoded = encoder.unprocess(result, 'rawText', false, { restore: false });
      const parsed = parser.parseFromString(
        '<!doctype html><body><div>' + encoded + '</div></body>',
        'text/html',
      );
      const container = parsed.body.firstElementChild;
      if (
        parsed.body.childNodes.length !== 1 ||
        container?.localName !== 'div' ||
        container.childNodes.length !== 1 ||
        container.firstChild?.nodeType !== Node.TEXT_NODE ||
        container.textContent !== input ||
        parsed.head.childNodes.length
      )
        throw new Error('HTML literal DOM mismatch at index ' + index);
    }
    checkDom();
    checkPresets();
    dom.textContent =
      htmlSamples.length +
      ' DOM comparisons, ' +
      domSamples.length +
      ' HTML literal checks and ' +
      presets.length +
      ' example round trips passed';
    dom.className = 'pass';
    return passed === cases.length;
  } catch (err) {
    dom.className = 'fail';
    dom.textContent = err.message;
    return false;
  }
}

document.querySelector('#runChecks').onclick = runChecks;
runChecks();

const runButton = document.querySelector('#runMarathon');
const stopButton = document.querySelector('#cancelMarathon');
const status = document.querySelector('#marathonStatus');
const progress = document.querySelector('#marathonProgress');
const log = document.querySelector('#marathonLog');
let worker;

function finish(message, state) {
  worker?.terminate();
  worker = undefined;
  status.textContent = message;
  status.className = state;
  progress.hidden = true;
  runButton.disabled = false;
  stopButton.disabled = true;
}

stopButton.onclick = () => finish('Cancelled', '');
runButton.onclick = () => {
  log.textContent = '';
  log.hidden = false;
  status.className = '';
  status.textContent = 'Starting…';
  runButton.disabled = true;
  stopButton.disabled = false;
  try {
    if (!runChecks()) throw new Error('Quick checks failed. Inspect the cases above.');
    worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    worker.onerror = (event) => finish(event.message || 'Worker failed to load', 'fail');
    worker.onmessage = ({ data }) => {
      if (data.error) return finish(data.error, 'fail');
      if (data.finished) return finish('Marathon passed', 'pass');
      if (data.log) {
        log.append(data.log + '\n');
      }
      if (data.stage) {
        progress.hidden = false;
        progress.max = data.total;
        progress.value = data.done;
        status.textContent = data.stage + ' · ' + data.done + ' / ' + data.total;
      }
    };
    worker.postMessage({
      bench: document.querySelector('#bench').checked,
      bundles: document.querySelector('#bundles').checked,
    });
  } catch (err) {
    finish(err.message, 'fail');
  }
};
