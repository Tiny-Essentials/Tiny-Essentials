import { testFilter } from './suite.mjs';

function eq(actual, expected, label = 'Unexpected result') {
  if (!Object.is(actual, expected))
    throw new Error(
      label +
        ' — expected ' +
        String(expected).slice(0, 200) +
        ', got ' +
        String(actual).slice(0, 200),
    );
}
const assert = {
  ok(value, label) {
    eq(Boolean(value), true, label);
  },
  deepEqual(actual, expected, label) {
    eq(JSON.stringify(actual), JSON.stringify(expected), label);
  },
};
export function runSuite(Filter, HtmlEscape) {
  let count = 0;
  testFilter(
    Filter,
    {
      equal(...args) {
        eq(...args);
        count++;
      },
      ok(value, label, details) {
        assert.ok(value, details?.error || label);
        count++;
      },
      deepEqual(...args) {
        assert.deepEqual(...args);
        count++;
      },
      throws(fn, label) {
        try {
          fn();
        } catch {
          count++;
          return;
        }
        throw new Error(label + ' did not throw');
      },
    },
    HtmlEscape,
  );
  return count;
}

export function runMarathon(F, { bench = false, log = console.log, progress = () => {} } = {}) {
  const len = (s) => [...s].length;
  const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);
  const joined = (values) => values.join('');

  function verify(filter, source, r) {
    eq(filter.unprocess(r), source);
    eq(len(filter.unprocess(r, 'text')), r.totalCharacters);
    eq(sum(r.stats), r.vectorData.length);
    eq(sum(r.characterStats), r.totalCharacters);
    const groups = new Map(r.separatedTexts.map(({ id, segments }) => [id, segments]));
    const seen = new Map();
    let offset = 0;
    for (const v of r.vectorData) {
      eq(v.start, offset);
      assert.ok(v.end > v.start);
      eq(source.slice(v.start, v.end), v.rawText);
      eq(len(v.text), v.characters);
      assert.ok(v.tagCharacters >= 0 && v.tagCharacters <= len(v.rawText));
      const i = seen.get(v.filterId) ?? 0;
      eq(groups.get(v.filterId)[i], v.text);
      seen.set(v.filterId, i + 1);
      offset = v.end;
    }
    eq(offset, source.length);
    for (const [id, segments] of groups) {
      eq(segments.length, r.stats[id]);
      eq(len(joined(segments)), r.characterStats[id]);
    }
  }

  const f = new F()
    .register('b', F.htmlTag('b'))
    .register('i', F.htmlTag('i'))
    .register('br', F.htmlTag('br'))
    .register('p', F.htmlTag('p'))
    .register('md', F.markdown('**'))
    .register('link', F.markdown('[', ']', { suffix: ['(', ')'] }))
    .register('tag', /#(\w+)/u)
    .register('priority', /#hi/u, false, { priority: 2 })
    .register('digit', /\d+/u, true);
  const defaults = f.rules;
  const switches = Object.keys(defaults).filter((k) => k !== 'categories');
  const corpus = [
    '<b a="x > y">😀<b>z</b><i>A</i></b><br><br/>',
    '<!-- <b>ab</b> --><script><i>c</i></script><p>1<p>2',
    '\\**x** **B** ***c*** `**code**` #hi [go](a(b))',
    '<a title="**x**">#tag</a>',
    '',
  ];
  function batch(inputs, opts) {
    const b = f.processMany(inputs, opts);
    verify(f, joined(inputs), b);
    eq(b.results.length, inputs.length);
    eq(b.totalSegments, b.vectorData.length);
    eq(
      b.totalTagCharacters,
      b.vectorData.reduce((n, s) => n + s.tagCharacters, 0),
    );
    let total = 0;
    for (const [index, r] of b.results.entries()) {
      verify(f, inputs[index], r);
      total += r.totalCharacters;
    }
    eq(total, b.totalCharacters);
  }
  function matrix() {
    for (let mask = 0; mask < 2 ** switches.length; mask++) {
      const options = Object.fromEntries(switches.map((key, i) => [key, Boolean(mask & (1 << i))]));
      batch(corpus, options);
      if ((mask + 1) % 8192 === 0) progress('Integrity', mask + 1, 2 ** switches.length);
    }
    assert.deepEqual(f.rules, defaults);
    log('masks', 2 ** switches.length, 'individual results', corpus.length * 2 ** switches.length);
  }
  function randomCases() {
    let state = 42;
    const rand = (n) => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % n;
    const tokens = [
      '',
      ' ',
      'a',
      '\0',
      '😀',
      'e\u0301',
      '\r\n',
      '👨‍👩‍👦',
      '中',
      'ا',
      '<b>',
      '</b>',
      '<i>',
      '</i>',
      '<p>',
      '<!--',
      '-->',
      '<b a="x>y">',
      '<br/>',
      '**',
      '***',
      '\\',
      '`',
      '~~~',
      '[',
      '](',
      ')',
      '(',
      '#hi',
      '#x',
      '2026',
      '\t',
      '<script>',
      '</script>',
    ];
    for (let i = 0; i < 20000; i++) {
      if ((i + 1) % 5000 === 0) progress('Generated', i + 1, 20000);
      const source = Array.from({ length: rand(64) }, () => tokens[rand(tokens.length)]).join('');
      const options = {
        categories: { i: !!rand(2), md: !!rand(2) },
        [switches[rand(switches.length)]]: false,
      };
      const r = f.process(source, options);
      verify(f, source, r);
      assert.deepEqual(f.processMany([source], options).results[0], r);
      eq(f.unprocess(JSON.parse(JSON.stringify(r))), source);
    }
    log('generated inputs', 20000);
  }
  // Independent expectations for family gates, priority, nesting and capture totals.
  function semanticMatrix() {
    const filter = new F()
      .register('outer', F.htmlTag('b'))
      .register('inner', F.markdown('**'))
      .register('first', /#(hi)/u)
      .register('second', /#(hi)/u, false, { priority: 2 });
    const raw = '<b>A**B**C</b> #hi';
    for (let mask = 0; mask < 2 ** switches.length; mask++) {
      const options = Object.fromEntries(switches.map((key, i) => [key, Boolean(mask & (1 << i))]));
      const r = filter.process(raw, options);
      if ((mask + 1) % 8192 === 0) progress('Semantics', mask + 1, 2 ** switches.length);
      const inner = options.markdown && (!options.html || options.nested);
      const expected =
        (options.html && options.captures ? '' : '<b>') +
        'A' +
        (inner && options.captures ? 'B' : '**B**') +
        'C' +
        (options.html && options.captures ? '' : '</b>') +
        (options.captures && options.regexp ? ' hi' : ' #hi');
      eq(filter.unprocess(r, 'text'), expected);
      eq(r.stats.inner, Number(inner));
      eq(r.stats.first, Number(options.regexp && !options.priority));
      eq(r.stats.second, Number(options.regexp && options.priority));
      eq(
        r.characterStats.outer,
        options.html ? (options.captures ? 0 : 7) + 2 + (inner ? 0 : 5) : 0,
      );
    }
    log('masks with expected content and category checks', 2 ** switches.length);
  }

  matrix();
  randomCases();
  semanticMatrix();
  // Time just process/processMany. Construction and reconstruction are outside the timer.
  let completed = 0;
  function benchmark(label, filter, input) {
    const timings = [];
    const source = Array.isArray(input) ? joined(input) : input;
    let segments = 0;
    for (let i = 0; i < 6; i++) {
      globalThis.gc?.();
      const start = performance.now();
      const result = Array.isArray(input) ? filter.processMany(input) : filter.process(input);
      const elapsed = performance.now() - start;
      eq(filter.unprocess(result), source);
      segments = result.vectorData.length;
      if (i) timings.push(elapsed);
    }
    timings.sort((a, b) => a - b);
    if (label.startsWith('links-')) eq(segments, Number(label.slice(6)), label);
    if (label.startsWith('incomplete-')) eq(segments, 1, label);
    progress('Load tests', ++completed, 15);
    log(
      label,
      source.length + ' UTF-16',
      segments + ' segments',
      'median ' + timings[2].toFixed(2) + ' ms',
      timings.map((t) => t.toFixed(2)).join(' '),
    );
  }
  if (bench) {
    const html = new F().register('b', F.htmlTag('b'));
    const md = new F().register('link', F.markdown('[', ']', { suffix: ['(', ')'] }));
    progress('Load tests', 0, 15);
    benchmark('plain', new F(), 'x'.repeat(1_000_000));
    benchmark('mixed', f, '<b>Hi</b> **MD** #hi 42 '.repeat(10000));
    benchmark('deep', html, '<b>'.repeat(20000) + 'x' + '</b>'.repeat(20000));
    benchmark('batch', f, Array(10000).fill('<b>Hi</b> #hi'));
    for (const n of [100, 500, 1000]) {
      const rules = new F();
      for (let k = 0; k < n; k++) rules.register('id' + k, new RegExp('absent' + k));
      benchmark('rules-' + n, rules, 'text '.repeat(20000));
    }
    for (const n of [250, 500, 1000, 2000]) {
      benchmark('links-' + n, md, '[x](a)'.repeat(n));
      benchmark('incomplete-' + n, md, '[x](a'.repeat(n));
    }
  }
}
