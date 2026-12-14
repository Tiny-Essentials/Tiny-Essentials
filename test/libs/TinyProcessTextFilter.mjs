import Filter from '../../dist/v1/libs/text/TinyProcessTextFilter.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testProcessTextFilter() {
  const t = new TestRunner('TinyProcessTextFilter');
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
  return t.summary();
}
