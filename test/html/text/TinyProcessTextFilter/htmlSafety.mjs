// Literal text fixtures shared by the Node suite, the browser worker and the DOM check.
export const literals = [
  'A & B',
  '5 < 7 > 2',
  '"quoted" and \'single\'',
  '&amp; &#60; &#x3c;',
  '<b>hello</b>',
  '<span title="a > b">ok</span>',
  '<!-- comment -->',
  '<![CDATA[<b>]]>',
  '<!DOCTYPE html>',
  '<svg><title>Demo</title></svg>',
  '<template>text</template>',
  '<x-item data-id="1" />',
  '<i',
  '</b>',
  '😀 e\u0301',
  '\n\t',
];

function expected(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function checkHtmlSafety(Filter, t, HtmlEscape) {
  checkEncodingContract(Filter, t, HtmlEscape);
  const filter = new Filter().registerEscape('html', HtmlEscape);
  const raw = '<b>one</b>';
  const encoded = expected(raw);
  const inherited = Object.create({ escapes: [], escapeOptions: { html: { whitelist: ['b'] } } });
  t.equal(
    HtmlEscape(raw, Object.create({ whitelist: ['b'] })),
    encoded,
    'ignore inherited whitelist',
  );
  t.equal(HtmlEscape(raw, Object.create({ blacklist: [] })), encoded, 'ignore inherited blacklist');
  t.equal(
    filter.unprocess(filter.process(raw, inherited), 'rawText', false, { restore: false }),
    encoded,
    'ignore inherited process selection',
  );
  t.equal(
    filter.unprocess(filter.processMany([raw], inherited), 'rawText', false, { restore: false }),
    encoded,
    'ignore inherited batch selection',
  );
  t.equal(filter.replace(raw, {}, inherited), encoded, 'ignore inherited replacement selection');
  const original = filter.process(raw, { escapes: [] });
  t.equal(
    filter.unprocess(original, 'rawText', true, inherited),
    encoded,
    'ignore inherited output selection',
  );
  t.equal(
    filter.replace(raw, {}, Object.create({ escapeOptions: { html: { blacklist: [] } } })),
    encoded,
    'ignore inherited plugin configuration',
  );
  t.equal(
    HtmlEscape(raw, Object.assign(Object.create(null), { whitelist: ['b'] })),
    raw,
    'explicit null-prototype configuration',
  );
  for (const text of [
    '<b data=>',
    '<b a="1"b="2">',
    '<b/extra>',
    '</b title="abc">',
    '<b\u00a0id=x>',
    '<b id="\0">',
    '<b title="unfinished>',
  ]) {
    t.equal(
      HtmlEscape(text, { whitelist: ['b'] }),
      expected(text),
      'encode malformed tag ' + JSON.stringify(text),
    );
  }
  for (const text of [
    '<B disabled data-x="a > b">',
    "<b\nclass = 'note'>",
    '<b id=abc />',
    '</B >',
  ]) {
    t.equal(HtmlEscape(text, { whitelist: ['b'] }), text, 'keep complete trusted tag ' + text);
  }
  t.throws(() => HtmlEscape(raw, { whitelist: async () => true }), 'reject asynchronous policies');
  t.throws(
    () =>
      HtmlEscape(raw, {
        blacklist: () => {
          throw new Error('stop');
        },
      }),
    'policy failures propagate',
  );
  t.equal(
    HtmlEscape(raw, { whitelist: (tag) => Object.isFrozen(tag) }),
    raw,
    'policy context frozen',
  );
  const samples = literals.flatMap((a) => literals.flatMap((b) => literals.map((c) => a + b + c)));
  const batch = filter.processMany(samples);
  t.equal(batch.results.length, samples.length, 'literal batch size');
  let offset = 0;
  for (const [i, input] of samples.entries()) {
    const output = expected(input);
    if (
      HtmlEscape(input) !== output ||
      HtmlEscape(input, { whitelist: [] }) !== output ||
      filter.replace(input, {}) !== output ||
      filter.unprocess(batch.results[i]) !== input ||
      filter.unprocess(batch.results[i], 'rawText', false, { restore: false }) !== output ||
      batch.vectorData[i].start !== offset
    )
      throw new Error('Literal encoding mismatch at index ' + i);
    offset += output.length;
  }
  t.equal(batch.vectorData.at(-1).end, offset, '4096 literal combinations across entry points');
  const large = literals.join('').repeat(1024);
  t.equal(HtmlEscape(large) === expected(large), true, 'large literal text');
}

// Exhaustive over individual code points, not over arbitrary strings.
// Keep chunks small enough for the browser worker and include lone UTF-16 surrogates.
function checkEncodingContract(Filter, t, HtmlEscape) {
  const filter = new Filter().registerEscape('html', HtmlEscape);
  let checked = 0;
  for (let base = 0; base < 0x110000; base += 4096) {
    const input = String.fromCodePoint(...Array.from({ length: 4096 }, (_, i) => base + i));
    const reference = expected(input);
    const encoded = HtmlEscape(input);
    const result = filter.process(input);
    if (
      encoded !== reference ||
      HtmlEscape.inverse(encoded) !== input ||
      filter.unprocess(result, 'rawText', false, { restore: false }) !== reference ||
      filter.unprocess(result) !== input ||
      /[<>"']|&(?!(?:amp|lt|gt|quot|#39);)/.test(encoded)
    ) {
      throw new Error('HTML encoding contract failed in block starting at U+' + base.toString(16));
    }
    checked += 4096;
  }
  t.equal(checked, 0x110000, 'all Unicode code points including surrogate range');

  const text = literals.join('|') + '\0\r\n\ud800|\udfff';
  const encoded = expected(text);
  const segmented = new Filter().registerEscape('html', HtmlEscape).register('unit', /[\s\S]/);
  const result = segmented.process(text);
  t.equal(
    result.vectorData.length,
    encoded.length,
    'one classified segment per encoded UTF-16 unit',
  );
  t.equal(segmented.unprocess(result), text, 'restore only after joining split entities');
  t.equal(segmented.unprocess(result, 'text'), text, 'counted text restores split entities');
  t.equal(
    segmented.unprocess(result, 'rawText', false, { restore: false }),
    encoded,
    'encoded units kept verbatim',
  );
  for (let i = 0; i <= text.length; i++) {
    const batch = filter.processMany([text.slice(0, i), '', text.slice(i)]);
    if (
      filter.unprocess(batch) !== text ||
      filter.unprocess(batch, 'rawText', false, { restore: false }) !== encoded
    )
      throw new Error('HTML batch reconstruction failed at UTF-16 boundary ' + i);
  }
  t.equal(filter.escape('html', text), encoded, 'explicit encoding matches the reference');

  // Each forward pass and each restoration must be intentional.
  for (const inputEnabled of [true, false]) {
    const parsed = filter.process(text, { escapes: inputEnabled ? ['html'] : [] });
    for (const restore of [true, false]) {
      for (const apply of [true, false]) {
        const joined = inputEnabled && !restore ? encoded : text;
        t.equal(
          filter.unprocess(parsed, 'rawText', apply, { restore }),
          apply ? expected(joined) : joined,
          'HTML input=' + inputEnabled + ' restore=' + restore + ' output=' + apply,
        );
      }
    }
  }
  const replacement = filter.replace('plain', () => text);
  t.equal(replacement, text, 'replacement callbacks produce literal output after input escaping');
  t.equal(
    filter.escape('html', replacement),
    encoded,
    'explicit encoding of final callback output',
  );
  const preserved = '<b title="A &amp; B">one & two</b>';
  const allowed = filter.process(preserved, { escapeOptions: { html: { whitelist: ['b'] } } });
  t.equal(filter.unprocess(allowed), preserved, 'trusted attributes survive one inverse');
  t.equal(
    filter.unprocess(allowed, 'rawText', false, { restore: false }),
    '<b title="A &amp; B">one &amp; two</b>',
    'trusted markup remains markup',
  );
  t.equal(
    filter.escape('html', preserved),
    expected(preserved),
    'previous policy does not change defaults',
  );
}
