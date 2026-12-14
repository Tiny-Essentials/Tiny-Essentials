import TinyProcessTextFilter from '/src/v1/libs/text/TinyProcessTextFilter.mjs';

import { cases, checkCase, createFilter } from './cases.mjs';

const source = document.querySelector('#source');
const rules = document.querySelector('#rules');

const results = document.querySelector('#results');
const error = document.querySelector('#error');
const preview = document.querySelector('#preview');
const body = document.querySelector('#results tbody');

const examples = document.querySelector('#examples');
const batchInput = document.querySelector('#batchInput');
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
  ...cases.map(([name, definitions, input]) => ({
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

function renderBatch(filter) {
  const output = document.querySelector('#batchOutput');
  const message = document.querySelector('#batchError');
  try {
    const batch = filter.processMany(JSON.parse(document.querySelector('#batchInput').value));
    document.querySelector('#batchTotal').textContent = batch.totalCharacters;
    document.querySelector('#batchSegments').textContent = batch.totalSegments;
    document.querySelector('#batchTags').textContent = batch.totalTagCharacters;
    renderCounts(document.querySelector('#batchCounts'), batch);
    document.querySelector('#batchRaw').textContent = JSON.stringify(
      batch.results.map((item) => filter.unprocess(item)),
    );
    document.querySelector('#batchText').textContent = JSON.stringify(
      batch.results.map((item) => filter.unprocess(item, 'text')),
    );
    document.querySelector('#batchJson').textContent = JSON.stringify(batch, null, 2);
    output.hidden = false;
    message.textContent = '';
  } catch (err) {
    output.hidden = true;
    message.textContent = err.message;
  }
}

function render() {
  try {
    const filter = createFilter(TinyProcessTextFilter, JSON.parse(rules.value));
    const text = source.value;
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
    const raw = filter.unprocess(result);
    document.querySelector('#rawOutput').value = raw;
    document.querySelector('#textOutput').value = filter.unprocess(result, 'text');
    document.querySelector('#roundTrip').textContent =
      raw === text ? 'Original text restored exactly.' : 'Restored text differs from the input.';
    document.querySelector('#json').textContent = JSON.stringify(result, null, 2);
    renderBatch(filter);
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
}

document.querySelector('#runChecks').onclick = runChecks;
runChecks();
