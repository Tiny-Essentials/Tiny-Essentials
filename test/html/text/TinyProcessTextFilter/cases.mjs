// Shared fixtures run against the browser source and the compiled Node entrypoint.
export function createFilter(Filter, rules, settings) {
  const filter = new Filter(settings);
  for (const rule of rules) {
    let pattern;
    if (rule.htmlTag !== undefined) pattern = Filter.htmlTag(rule.htmlTag, rule.standalone);
    else if (rule.markdown !== undefined)
      pattern = Filter.markdown(rule.markdown, rule.close, rule.options);
    else if (rule.pattern !== undefined) pattern = new RegExp(rule.pattern, rule.flags);
    filter.register(rule.id, pattern, rule.includeTags, {
      priority: rule.priority,
      nested: rule.nested,
    });
  }
  return filter;
}

const html = (htmlTag, options = {}) => ({ id: htmlTag, htmlTag, ...options });
const md = (markdown, options = {}, close) => ({ id: markdown, markdown, options, close });
const b = html('b');
const strong = md('**');
const link = md('[', { suffix: ['(', ')'] }, ']');

const digits = { id: 'digits', pattern: '[0-9]+' };
// Inputs compared with DOMParser in the playground. Expected segments retain source spelling.
export const htmlSamples = [
  ['b', '<b data-url=https://site/>ok</b>', ['ok']],
  ['b', '<b title="1 > 0">ok</b>', ['ok']],
  ['b', '<b data-url="https://site/">ok</b>', ['ok']],
  ['p', '<p>one<p>two', ['one', 'two']],
  ['li', '<ul><li>one<p>two<li>three</ul>', ['one<p>two', 'three']],
  ['li', '<ul><li>a<li>b</ul>', ['a', 'b']],
  ['b', '<b/>ok</b>', ['ok']],
  ['b', '<b a=1/>ok</b>', ['ok']],
  ['b', '<b>abc<br>def</b>', ['abc<br>def']],
  ['td', '<table><tr><td>a<td>b</tr></table>', ['a', 'b']],
];

export const cases = [
  [
    'Markdown · nested widths without spaces',
    [md('*'), strong],
    '*A**B**C*',
    'ABC',
    { '*': 2, '**': 1 },
  ],
  ['Markdown · adjacent narrow spans', [strong, md('*')], '*a**b*', 'ab', { '*': 2, '**': 0 }],
  [
    'HTML · custom URL ending in slash',
    [html('x-card')],
    '<x-card src=https://site/>ok</x-card>',
    'ok',
  ],
  [
    'HTML · explicit custom closing slash',
    [html('x-card')],
    '<x-card src=https://site/ />tail',
    'tail',
  ],

  ['HTML · unquoted URL ending in slash', [b], '<b data-url=https://site/>ok</b>', 'ok', { b: 1 }],
  ['HTML · slash in unquoted attribute', [b], '<b a=1/>ok</b>', 'ok', { b: 1 }],
  ['HTML · non-void slash', [b], '<b/>ok</b>', 'ok', { b: 1 }],
  [
    'HTML · paragraph in an implicit item',
    [html('li')],
    '<ul><li>one<p>two<li>three</ul>',
    '<ul>one<p>twothree</ul>',
    { li: 2 },
  ],
  [
    'HTML · combined implicit ends',
    [html('li'), html('p')],
    '<ul><li>one<p>two<li>three</ul>',
    '<ul>onetwothree</ul>',
  ],
  [
    'Mixed · backtick inside an attribute',
    [b, strong],
    '<b title="`">x</b> and `y`',
    'x and `y`',
    { b: 1 },
  ],
  [
    'Mixed · code outside attributes',
    [b, strong],
    '`<b>ignore</b>` <b title="`">ok</b>',
    '`<b>ignore</b>` ok',
    { b: 1 },
  ],
  [
    'Markdown · nested marker widths',
    [md('*'), strong],
    '*A **B** C*',
    'A B C',
    { '*': 2, '**': 1 },
  ],
  [
    'Markdown · double outer marker',
    [md('*'), strong],
    '**A *B* C**',
    'A B C',
    { '*': 1, '**': 2 },
  ],
  ['Markdown · double quoted link title', [link], '[x](url "a)b")', 'x', { '[': 1 }],
  ['Markdown · single quoted link title', [link], "[x](url 'a(b')", 'x', { '[': 1 }],
  ['Markdown · escaped link close', [link], '[x](a\\)b)', 'x', { '[': 1 }],
  [
    'Markdown · multiple links after missing end',
    [link],
    '[bad](oops [a](url) [b](more)',
    '[bad](oops a b',
    { '[': 2 },
  ],

  ['Switches · HTML off', [b, strong], '<b>x</b> **y**', '<b>x</b> y', { b: 0 }, { html: false }],
  [
    'Switches · Markdown off',
    [b, strong],
    '<b>x</b> **y**',
    'x **y**',
    { '**': 0 },
    { markdown: false },
  ],
  ['Switches · RegExp off', [digits], '12', '12', { digits: 0 }, { regexp: false }],
  ['Switches · HTML comments', [b], '<!-- <b>x</b> -->', '<!-- x -->', {}, { htmlComments: false }],
  [
    'Switches · HTML raw text',
    [b],
    '<script><b>x</b></script>',
    '<script>x</script>',
    {},
    { htmlRawText: false },
  ],
  [
    'Switches · HTML void elements',
    [html('br')],
    'a<br>b',
    'a<br>b',
    {},
    { htmlVoidElements: false },
  ],
  [
    'Switches · self-closing tags',
    [html('x-card')],
    '<x-card/>',
    '<x-card/>',
    {},
    { htmlSelfClosing: false },
  ],
  [
    'Switches · implicit ends',
    [html('p')],
    '<p>x<p>y',
    '<p>x<p>y',
    {},
    { htmlImplicitEnds: false },
  ],
  ['Switches · escapes', [strong], '\\**ok**', '\\ok', {}, { markdownEscapes: false }],
  ['Switches · marker width', [md('==')], '===abc===', '=abc=', {}, { markdownExact: false }],
  [
    'Switches · Markdown inside attributes',
    [strong],
    '<a title="**x**">',
    '<a title="x">',
    {},
    { markdownSkipHtml: false },
  ],
  ['Switches · code protection', [strong], '`**x**`', '`x`', {}, { ignoreCode: false }],
  ['Switches · nested matches', [b, strong], '<b>**x**</b>', '**x**', {}, { nested: false }],
  [
    'Switches · priority',
    [digits, { id: 'high', pattern: '[0-9]+', priority: 1 }],
    '12',
    '12',
    { digits: 1, high: 0 },
    { priority: false },
  ],
  ['Switches · include markup', [strong], '**x**', '**x**', {}, { captures: false }],
  [
    'Switches · separate nested fragments',
    [b],
    '<b>a<b>b</b>c</b>',
    'abc',
    { b: 3 },
    { mergeNested: false },
  ],
  [
    'Switches · one category',
    [b, html('i')],
    '<b>x</b><i>y</i>',
    '<b>x</b>y',
    { b: 0, i: 1 },
    { categories: { b: false } },
  ],

  ['Mixed · HTML in code', [b, strong], '`<b>x</b>` <b>y</b>', '`<b>x</b>` y'],
  [
    'HTML · nested lists',
    [html('li')],
    '<ul><li>A<ul><li>B</ul>C<li>D</ul>',
    '<ul>A<ul>B</ul>CD</ul>',
  ],
  ['Markdown · adjacent markers', [strong], '**a****b**', 'ab', { '**': 2 }],
  ['Markdown · literal whitespace', [strong], '** a **', ' a '],
  ['Markdown · escaped closer', [strong], '**a\\**b**', 'a\\**b'],
  ['Markdown · adjacent link recovery', [link], '[broken](x [ok](url)', '[broken](x ok'],
  ['Markdown · custom boundary', [md('==', { exact: false })], '===abc===', '=abc='],
  ['Markdown · code fence capture', [md('```')], '```js\na\n```', 'js\na\n'],
  ['HTML · mixed attributes', [b], '<b a="1 > 2" b=word c=\'x>y\' checked>😀</b>', '😀'],
  ['HTML · sibling cells', [html('td')], '<tr><td>a<td>b</tr>', '<tr>ab</tr>'],

  ['Empty registry', [], 'plain 😀', 'plain 😀'],
  ['HTML · quotes and >', [b], '<b title="1 > 0">ok</b>', 'ok'],
  ['HTML · closing tag in attribute', [b], "<B title='</b>'>text</B>", 'text'],
  [
    'HTML · multiline attributes',
    [b],
    '<b\n hidden data-n=2 aria-label="a > b">one\ntwo</b>',
    'one\ntwo',
  ],
  ['HTML · empty and adjacent', [b], '<b></b><b>x</b>', 'x', { b: 2 }],
  ['HTML · comments', [b], '<!-- <b>ignore</b> --><b>ok</b>', '<!-- <b>ignore</b> -->ok'],
  [
    'HTML · attribute lookalike',
    [b],
    '<div title="<b>fake</b>"><b>ok</b></div>',
    '<div title="<b>fake</b>">ok</div>',
  ],
  [
    'HTML · raw script',
    [b],
    '<script>"<b>x</b>"</script><b>ok</b>',
    '<script>"<b>x</b>"</script>ok',
  ],
  ['HTML · namespace', [html('svg:path')], '<svg:path id="n">x</svg:path>', 'x'],
  ['HTML · literal dot', [html('x-a.b')], '<x-axb>x</x-axb><x-a.b>y</x-a.b>', '<x-axb>x</x-axb>y'],
  ['HTML · same name nested', [b], '<b>one <b>two</b> three</b>', 'one two three', { b: 1 }],
  ['HTML · nested categories', [b, html('i')], '<b>A<i>😀</i>B</b>', 'A😀B', { b: 2, i: 1 }],
  ['HTML · nested off', [{ ...b, nested: false }, html('i')], '<b>A<i>B</i></b>', 'A<i>B</i>'],
  [
    'HTML · retain markup',
    [{ ...b, includeTags: true }, html('i')],
    '<b>A<i>B</i></b>',
    '<b>A<i>B</i></b>',
  ],
  [
    'HTML · void',
    [html('br'), html('img')],
    'a<br><img alt="a > b" src=x />b',
    'ab',
    { br: 1, img: 1 },
  ],
  ['HTML · standalone', [html('widget', { standalone: true })], '<widget a=1>tail', 'tail'],
  ['HTML · self-closing', [html('x-card')], '<x-card/>hi', 'hi'],
  ['HTML · omitted paragraphs', [html('p')], '<p>one<p>two', 'onetwo', { p: 2 }],
  ['HTML · omitted list ends', [html('li')], '<ul><li>a<li>b</ul>', '<ul>ab</ul>', { li: 2 }],
  ['HTML · incomplete pair', [b], '<b>unfinished', '<b>unfinished'],
  [
    'Markdown · exact widths',
    [md('*'), strong, md('***')],
    '*a* **b** ***c***',
    'a b c',
    { '*': 1, '**': 1, '***': 1 },
  ],
  ['Markdown · escape', [strong], '\\**escaped** **ok**', '\\**escaped** ok'],
  ['Markdown · escape disabled', [md('**', { escape: false })], '\\**ok**', '\\ok'],
  ['Markdown · custom escape', [md('==', { escape: '!' })], '!==skip!== ==yes==', '!==skip!== yes'],
  ['Markdown · asymmetric nesting', [md('[[', {}, ']]')], '[[a [[b]] c]]', 'a b c'],
  ['Markdown · nested endings', [md('[[', {}, ']]')], '[[a [[b]]]]', 'a b'],
  ['Markdown · inline code', [strong], '`**ignored**` **ok**', '`**ignored**` ok'],
  ['Markdown · inside code enabled', [md('**', { ignoreCode: false })], '`**ok**`', '`ok`'],
  [
    'Markdown · fenced code',
    [strong],
    '```js\n**skip**\n```\n**yes**',
    '```js\n**skip**\n```\nyes',
  ],
  [
    'Markdown · heading',
    [md('## ', { lineStart: true, lineEnd: true })],
    'x ## no\r\n## yes\n',
    'x ## no\r\nyes\n',
  ],
  ['Markdown · balanced link', [link], '[go](https://site/path(a))', 'go'],
  ['Markdown · nested label', [link], '[a [b] c](url)', 'a [b] c'],
  ['Markdown · literal marker', [md('bold')], 'boldhellobold **x**', 'hello **x**'],
  [
    'Mixed · category inside HTML',
    [b, strong],
    '<b>abc **def**!</b>',
    'abc def!',
    { b: 2, '**': 1 },
  ],
  [
    'Mixed · markers in attributes',
    [strong],
    '<span title="**skip**">**ok**</span>',
    '<span title="**skip**">ok</span>',
  ],
  [
    'RegExp · named capture',
    [{ id: 'tag', pattern: '(#)(?<text>[a-z]+)', flags: 'i' }],
    '#Hello',
    'Hello',
  ],
  [
    'RegExp · priority',
    [
      { id: 'first', pattern: '#[a-z]+' },
      { id: 'second', pattern: '#([a-z]+)', priority: 1 },
    ],
    '#ok',
    'ok',
    { first: 0, second: 1 },
  ],
  [
    'RegExp · nested capture',
    [
      { id: 'outer', pattern: '<(.*?)>', nested: true },
      { id: 'inner', pattern: '#([a-z]+)' },
    ],
    '<a #b c>',
    'a b c',
  ],
];

export function checkCase(Filter, [name, rules, source, expected, counts = {}, settings]) {
  const filter = createFilter(Filter, rules, settings);
  const result = filter.process(source);
  const actual = filter.unprocess(result, 'text');
  if (actual !== expected)
    throw new Error(
      `${name} expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`,
    );
  if (filter.unprocess(result) !== source) throw new Error('Original text changed');
  if (result.totalCharacters !== [...expected].length) throw new Error('Incorrect content length');
  let offset = 0;
  for (const item of result.vectorData) {
    if (
      item.start !== offset ||
      source.slice(item.start, item.end) !== item.rawText ||
      [...item.text].length !== item.characters
    )
      throw new Error('Invalid segment range or count');
    offset = item.end;
  }
  for (const [id, count] of Object.entries(counts)) {
    if (result.stats[id] !== count)
      throw new Error(`${id} expected ${count} segments, got ${result.stats[id]}`);
  }
  const batch = filter.processMany([source, '', source]);
  if (
    filter.unprocess(batch) !== source + source ||
    batch.totalCharacters !== 2 * result.totalCharacters ||
    filter.unprocess(batch, 'text') !== expected + expected
  )
    throw new Error('Batch reconstruction mismatch');
  return result;
}
