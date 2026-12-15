import { cases, checkCase, htmlSamples } from './cases.mjs';

// Use the same public API checks in the Node runner and the browser worker.
export function testFilter(Filter, t) {
  const filter = new Filter();
  const text = '😀 <B title="x">two\nwords</B> **bold text** 42 42';
  t.deepEqual(filter.process(text).stats, { unfiltered: 1 }, 'starts empty');
  const digits = /\d+/g;
  digits.lastIndex = 2;
  filter
    .register('strong', [Filter.htmlTag('b'), Filter.markdown('**')])
    .register('numbers', digits)
    .register('fallback', /42/)
    .register('empty', /(?=.)/);
  const result = filter.process(text);
  const events = [];
  const input = '😀<b title="x">x<b>y</b>z</b> **a** 42';
  const offsets = [];
  const output = filter.replace(
    input,
    {
      strong(value, { source, segment, index, from, to }) {
        offsets.push([index, from, source.slice(from, to)]);
        segment.filterId = 'changed';
        return value.toUpperCase();
      },
      numbers: '$&',
      fallback: 'wrong',
    },
    {
      onTrace(event) {
        events.push(event);
        if (event.type === 'processed') event.result.vectorData.length = 0;
      },
    },
  );
  t.equal(
    output,
    '😀<b title="x">X<b>Y</b>Z</b> **A** $&',
    'replace preserves nested markup and attributes',
  );
  t.deepEqual(
    offsets,
    [
      [1, 15, 'x'],
      [1, 19, 'y'],
      [1, 24, 'z'],
      [3, 32, 'a'],
    ],
    'original UTF-16 ranges across merged fragments',
  );
  t.equal(events[0].type, 'start', 'trace begins before matching');
  t.equal(events.at(-1).output, output, 'trace ends with reconstructed string');
  t.ok(
    events.some((e) => e.type === 'reject' && e.filterId === 'fallback'),
    'trace overlapping candidate',
  );
  t.equal(events.filter((e) => e.type === 'replace').length, 5, 'trace each edit');
  const order = [];
  t.equal(
    filter.replace('x42', (value, ctx) => (ctx.segment.filterId === 'numbers' ? '' : undefined), {
      onTrace: (e) => order.push(e.type),
    }),
    'x',
    'delete and keep',
  );
  t.deepEqual(
    order,
    ['start', 'accept', 'reject', 'processed', 'keep', 'replace', 'done'],
    'trace order',
  );
  t.equal(
    filter.replace(input, (value) => value),
    input,
    'identity replacement',
  );
  t.equal(
    filter.replace('<b>a<b>b</b></b>', { strong: 'c' }, { field: 'rawText' }),
    'c',
    'replace whole merged segment',
  );
  t.equal(filter.replace('<b></b>', { strong: 'new' }), '<b>new</b>', 'insert into empty capture');
  t.equal(
    filter.replace('**a**', { strong: 'b' }, { rules: { markdown: false } }),
    '**a**',
    'local processing switches',
  );
  t.equal(filter.replace('**a**', { strong: '**b**' }), '****b****', 'no recursive processing');
  t.equal(new Filter().replace('abc', { unfiltered: 'xyz' }), 'xyz', 'unfiltered category');
  t.equal(new Filter().register('constructor', /x/).replace('x', {}), 'x', 'own keys only');
  t.equal(
    new Filter().register('x', /a(?<text>a)a/).replace('aaa', { x: 'B' }),
    'aBa',
    'repeated capture value',
  );
  t.equal(
    new Filter()
      .register('outer', Filter.htmlTag('b'))
      .register('inner', Filter.htmlTag('i'))
      .replace('<b><i>x</i></b>', { outer: 'oops', inner: 'y' }),
    '<b><i>y</i></b>',
    'skip tag-only parent fragments',
  );
  t.throws(() => filter.replace(text, () => null), 'invalid callback return');
  t.throws(() => filter.replace(text, { strong: 123 }), 'invalid handler');
  t.throws(() => filter.replace(text, {}, { field: 'invalid' }), 'invalid replacement field');
  t.throws(() => filter.replace(text, {}, { onTrace: false }), 'invalid trace');
  t.throws(
    () =>
      filter.replace(
        text,
        {},
        {
          onTrace() {
            throw new Error('stop');
          },
        },
      ),
    'observer errors propagate',
  );
  t.deepEqual(
    result.stats,
    { unfiltered: 4, strong: 2, numbers: 2, fallback: 0, empty: 0 },
    'ordered matches',
  );
  t.deepEqual(
    result.separatedTexts[1].segments,
    ['two\nwords', 'bold text'],
    'multiline and multiword',
  );
  t.equal(result.characterStats.unfiltered, 5, 'Unicode gaps');
  t.equal(
    result.vectorData.map((item) => text.slice(item.start, item.end)).join(''),
    text,
    'all offsets',
  );
  t.equal(digits.lastIndex, 2, 'caller state preserved');
  t.equal(filter.process(text).stats.numbers, 2, 'reusable');
  t.equal(new Filter().process(text).stats.strong, undefined, 'isolated instances');
  t.ok(filter.unregister('numbers'), 'removes category');
  t.equal(filter.process(text).stats.fallback, 2, 'fallback wins');
  filter.clear();
  t.deepEqual(filter.process('').stats, { unfiltered: 0 }, 'reset');
  filter.register('a', /a/).register('a', /b/);
  t.equal(filter.process('aba').stats.a, 3, 'repeated registrations');
  for (const marker of ['bold', 'italic', 'code', 'link', 'heading', '##']) {
    const raw = marker + 'content' + marker;
    t.equal(Filter.markdown(marker).exec(raw)?.[1], 'content', marker + ' is literal');
  }
  t.throws(() => filter.register('unfiltered', /a/), 'reserved category');
  t.throws(() => filter.register('bad', [/x/, 'oops']), 'rejects invalid regex');
  t.equal(filter.process('x').stats.bad, undefined, 'atomic registration');
  t.throws(() => Filter.htmlTag('.*'), 'invalid tag');
  t.deepEqual(
    '**one** **two**'.match(Filter.markdown('**')),
    ['**one**', '**two**'],
    'literal stars',
  );
  t.equal(Filter.markdown('##').test('## Heading'), false, 'requires closing marker');
  t.equal(Filter.markdown('bold').test('**hi**'), false, 'no named presets');
  t.equal('~~gone~~'.match(Filter.markdown('~~'))?.[0], '~~gone~~', 'strike');
  t.equal('[[a.b]]'.match(Filter.markdown('[[', ']]'))?.[0], '[[a.b]]', 'literal pair');
  t.equal(Filter.markdown('```').test('```js\nfoo\n```'), true, 'code fence');
  t.throws(() => Filter.markdown(''), 'empty marker');
  t.throws(() => Filter.markdown('[[', ''), 'empty closing marker');
  t.equal(result.totalCharacters, 27, 'total includes gaps without markup');
  t.equal(result.characterStats.strong, 18, 'category content only');
  t.equal(result.vectorData.map((item) => item.rawText).join(''), text, 'original source');
  const html = new Filter().register('html', Filter.htmlTag('b')).process('<b>😀</b><b></b>');
  t.deepEqual(
    html.vectorData[0],
    {
      rawText: '<b>😀</b>',
      text: '😀',
      characters: 1,
      tagCharacters: 7,
      filterId: 'html',
      start: 0,
      end: 9,
    },
    'UTF-16 offsets and Unicode counts',
  );
  t.equal(html.vectorData[1].text, '', 'empty capture');
  t.equal(html.totalCharacters, 1, 'empty content contributes zero');
  const mixed = new Filter()
    .register('tag', /#(\w+)/)
    .register('tag', /@(\w+)/, true)
    .process('#one@two');
  t.deepEqual(mixed.separatedTexts[1].segments, ['one', '@two'], 'per-registration opt-in');
  t.equal(mixed.totalCharacters, 7, 'opt-in total');
  t.equal(mixed.vectorData[1].tagCharacters, 1, 'markup size retained');
  t.equal(mixed.vectorData[1].characters, 4, 'opt-in characters');
  t.equal(
    new Filter().register('tag', /(#)(?<text>\w+)/).process('#abc').totalCharacters,
    3,
    'named capture',
  );
  t.equal(new Filter().process('').totalCharacters, 0, 'empty total');
  for (const [marker, raw, content] of [
    ['_', '_ok_', 'ok'],
    ['`', '`x`', 'x'],
    ['##', '##abc##', 'abc'],
    ['*', '*a\nb*', 'a\nb'],
    ['**', '**hi**', 'hi'],
    ['==', '==hi==', 'hi'],
  ]) {
    const item = new Filter().register('md', Filter.markdown(marker)).process(raw).vectorData[0];
    t.equal(item.text, content, marker + ' content');
    t.equal(item.tagCharacters, raw.length - content.length, marker + ' markup');
  }
  t.throws(() => filter.register('bad', /x/, 'yes'), 'boolean only');
  t.equal(filter.unprocess(result), text, 'round trip after changing filters');
  t.equal(filter.unprocess(result, 'text'), '😀 two\nwords bold text 42 42', 'counted text');
  t.equal(filter.unprocess(mixed, 'text'), 'one@two', 'respects includeTags');
  t.equal(filter.unprocess(html), '<b>😀</b><b></b>', 'preserves empty tags');
  t.equal(filter.unprocess(filter.process('')), '', 'empty round trip');
  t.throws(() => filter.unprocess(result, 'unknown'), 'rejects unknown field');
  const batchFilter = new Filter().register('bold', Filter.markdown('**'));
  const inputs = ['**Hi**', '', '😀', '**Hi**'];
  const batch = batchFilter.processMany(inputs);
  t.equal(batch.totalCharacters, 5, 'combined content count without separators');
  t.deepEqual(
    batch.results,
    inputs.map((value) => batchFilter.process(value)),
    'individual results',
  );
  t.deepEqual(
    batch.results.map((item) => batchFilter.unprocess(item)),
    inputs,
    'batch round trip',
  );
  t.deepEqual(
    batch.results.map((item) => batchFilter.unprocess(item, 'text')),
    ['Hi', '', '😀', 'Hi'],
    'batch content',
  );
  t.equal(batchFilter.processMany(['**a', 'b**']).totalCharacters, 6, 'matches cannot span inputs');
  t.deepEqual(batch.stats, { unfiltered: 1, bold: 2 }, 'aggregate segment counts');
  t.deepEqual(batch.characterStats, { unfiltered: 1, bold: 4 }, 'aggregate code points');
  t.equal(batch.totalSegments, 3, 'total segments');
  t.equal(batch.totalTagCharacters, 8, 'total markup');
  t.deepEqual(
    batch.separatedTexts,
    [
      { id: 'unfiltered', segments: ['😀'] },
      { id: 'bold', segments: ['Hi', 'Hi'] },
    ],
    'ordered groups',
  );
  t.deepEqual(
    batch.vectorData.map(({ start, end }) => [start, end]),
    [
      [0, 6],
      [6, 8],
      [8, 14],
    ],
    'global source offsets',
  );
  t.equal(batchFilter.unprocess(batch), inputs.join(''), 'whole batch round trip');
  t.equal(batchFilter.unprocess(batch, 'text'), 'Hi😀Hi', 'whole batch content');
  const { totalSegments, totalTagCharacters, results, ...empty } = batchFilter.processMany([]);
  t.deepEqual(empty, batchFilter.process(''), 'empty batch retains categories');
  t.deepEqual([totalSegments, totalTagCharacters, results], [0, 0, []], 'empty totals');
  t.throws(() => batchFilter.processMany('abc'), 'rejects non-arrays');
  t.throws(() => batchFilter.processMany(['abc', null]), 'rejects non-string entries');
  for (const scenario of cases) {
    try {
      checkCase(Filter, scenario);
      t.ok(true, scenario[0]);
    } catch (error) {
      t.ok(false, scenario[0], { error: error.message });
    }
  }
  t.throws(() => Filter.markdown('**', undefined, { escape: 'xx' }), 'invalid escape');
  t.throws(() => Filter.markdown('[', ']', { suffix: ['('] }), 'invalid suffix');
  t.throws(() => Filter.htmlTag('a', 1), 'invalid standalone');
  t.throws(() => filter.register('a', /a/, false, { priority: Infinity }), 'invalid priority');
  t.throws(() => filter.register('a', /a/, false, { nested: 0 }), 'invalid nesting flag');
  const deep = new Filter().register('b', Filter.htmlTag('b'));
  const nestedSource = '<b>'.repeat(2000) + '😀' + '</b>'.repeat(2000);
  const deepResult = deep.process(nestedSource);
  t.equal(deep.unprocess(deepResult, 'text'), '😀', 'deep nesting is iterative');
  t.equal(deepResult.vectorData[0].tagCharacters, 14000, 'nested tag count');
  t.equal(deep.unprocess(deepResult), nestedSource, 'deep round trip');
  const prefs = { nested: false, categories: { b: false } };
  const configured = new Filter(prefs)
    .register('b', Filter.htmlTag('b'))
    .register('i', Filter.htmlTag('i'));
  const example = '<b>A<i>B</i></b>';
  prefs.categories.b = true;
  const copy = configured.rules;
  copy.categories.b = true;
  copy.nested = true;
  t.equal(configured.rules.categories.b, false, 'category preferences are isolated');
  t.equal(configured.rules.nested, false, 'settings snapshot is isolated');
  const enable = { categories: { b: true } };
  t.equal(
    configured.unprocess(configured.process(example, enable), 'text'),
    'A<i>B</i>',
    'per-call override',
  );
  const enabledBatch = configured.processMany([example, example], { ...enable, nested: true });
  t.equal(configured.unprocess(enabledBatch, 'text'), 'ABAB', 'batch overrides');
  t.equal(configured.process(example).stats.b, 0, 'overrides do not persist');
  t.equal(configured.processMany([]).stats.b, 0, 'disabled categories remain registered');
  t.throws(() => new Filter({ unknown: true }), 'unknown switch');
  t.throws(() => configured.process('x', { nested: 1 }), 'invalid flag');
  t.throws(
    () => configured.processMany([], { categories: { b: null } }),
    'invalid category value on empty batch',
  );
  t.ok(
    Object.entries(new Filter().rules).every(
      ([id, value]) => id === 'categories' || value === true,
    ),
    'all switches default on',
  );

  for (const [name, source, expected] of htmlSamples) {
    const parser = new Filter().register(name, Filter.htmlTag(name));
    t.deepEqual(parser.process(source).separatedTexts[1].segments, expected, source);
  }
  for (const id of ['toString', '__proto__', 'valueOf', 'constructor', '0', 'categories']) {
    const special = new Filter().register(id, /#(\w+)/);
    t.equal(special.process('#hey').stats[id], 1, 'category ' + id);
    t.equal(special.process('#hey', { categories: { [id]: false } }).stats[id], 0, 'disable ' + id);
  }
  const emphasis = new Filter()
    .register('em', Filter.markdown('*'))
    .register('strong', Filter.markdown('**'));
  t.deepEqual(
    emphasis.process('*A **B** C*').characterStats,
    { unfiltered: 0, em: 4, strong: 1 },
    'inner category receives the correct characters',
  );
  const links = new Filter().register('link', Filter.markdown('[', ']', { suffix: ['(', ')'] }));
  const broken = '[x](a'.repeat(2000);
  t.equal(links.process(broken).stats.link, 0, 'unclosed suffixes');
  t.equal(
    links.process(broken + '[ok](url)').stats.link,
    1,
    'recovery after many incomplete links',
  );
  t.equal(
    new Filter().register('dot', /./gu).process('😀').totalCharacters,
    1,
    'Unicode RegExp code points',
  );
  t.equal(
    new Filter().register('dot', /./g).process('😀').totalCharacters,
    2,
    'non-Unicode RegExp code units',
  );

  const registry = new Filter();
  t.deepEqual(registry.filters, [], 'new registries have no filters');
  registry
    .register('tag', /#(\w+)/i, true, { priority: 3 })
    .register('markup', [Filter.htmlTag('b'), Filter.markdown('[', ']', { suffix: ['(', ')'] })]);
  const snapshot = registry.filters;
  t.deepEqual(
    snapshot.map((item) => item.id),
    ['tag', 'markup', 'markup'],
    'registration order and repeated IDs',
  );
  const [tag, element, link] = snapshot;
  t.ok(tag.pattern.ignoreCase && tag.includeTags && tag.priority === 3, 'registration flags');
  snapshot.pop();
  tag.id = 'edited';
  tag.pattern.lastIndex = 5;
  element.template.tag = 'i';
  link.template.options.suffix[0] = '{';
  const fresh = registry.filters;
  t.equal(fresh.length, 3, 'array edits stay local');
  t.equal(fresh[0].id, 'tag', 'entry edits stay local');
  t.equal(fresh[0].pattern.lastIndex, 0, 'pattern state stays local');
  t.equal(fresh[1].template.tag, 'b', 'HTML options stay local');
  t.deepEqual(fresh[2].template.options.suffix, ['(', ')'], 'Markdown options stay local');
  const restored = new Filter().register('copy', [element.pattern, link.pattern]);
  const sample = '<b>A<b>B</b></b> [go](url)';
  t.equal(
    restored.unprocess(restored.process(sample), 'text'),
    'AB go',
    'cloned patterns retain scanning behavior',
  );
  registry.clear();
  t.equal(fresh.length, 3, 'snapshot survives clear');
}
