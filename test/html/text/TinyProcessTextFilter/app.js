import TinyProcessTextFilter from '/src/v1/libs/text/TinyProcessTextFilter.mjs';

const source = document.querySelector('#source');
const rules = document.querySelector('#rules');

const results = document.querySelector('#results');
const error = document.querySelector('#error');
const preview = document.querySelector('#preview');
const body = document.querySelector('tbody');

document.querySelector('#examples').onclick = () => {
  rules.value = JSON.stringify(
    [
      { id: 'strong', htmlTag: 'strong' },
      { id: 'strong', markdown: '**' },
      { id: 'tag', pattern: '#([a-z]+)', flags: 'i' },
    ],
    null,
    2,
  );
  render();
};
document.querySelector('#clear').onclick = () => {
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
    const filter = new TinyProcessTextFilter();
    for (const rule of JSON.parse(rules.value)) {
      let pattern;
      if (rule.htmlTag !== undefined) pattern = TinyProcessTextFilter.htmlTag(rule.htmlTag);
      else if (rule.markdown !== undefined)
        pattern = TinyProcessTextFilter.markdown(rule.markdown, rule.close);
      else if (rule.pattern !== undefined) pattern = new RegExp(rule.pattern, rule.flags);
      filter.register(rule.id, pattern, rule.includeTags);
    }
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

document.addEventListener('input', render);
render();
