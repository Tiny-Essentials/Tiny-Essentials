# TinyProcessTextFilter

> 🏷️ **Since v1.30.11**

TinyProcessTextFilter counts captured text by category in one string or a batch. Register regular expressions, use process() or processMany(), then call unprocess() to restore the original source or join the counted content.

## Escape registry

Each instance starts with an empty registry independent of category filters.
Plugins are synchronous functions that receive `(source, options)` and return a string.
By default, `process()`, `processMany()` and `replace()` run all registered plugins before
matching. Each plugin receives the previous output once per input string. A batch uses
the same snapshot of handlers for every entry. Changes to the registry take effect on
the next call.

Throughout this guide, **source** means the text after automatic escapes. All counts,
raw segments, UTF-16 offsets, replacement callbacks and trace events refer to that text.
By default, `unprocess()` reverses the recorded escapes that provide an inverse.
Plugins without an inverse leave their transformations in place.

```js
const editor = new TinyProcessTextFilter();
editor.registerEscape('brackets', (text) => text.replaceAll('[', '&#91;'));
editor.registerEscape('upper', (text) => text.toUpperCase(), 0);
editor.escapes; // ['upper', 'brackets']
editor.setEscapeOrder(['brackets', 'upper']);
editor.unprocess(editor.process('[hello]')); // '&#91;HELLO]'
editor.replace('[hello]', {}, { escapes: ['upper'] }); // '[HELLO]'
editor.unprocess(editor.process('[hello]', { escapes: [] })); // '[hello]'
editor.escape('brackets', '[hello]'); // '&#91;hello]'
editor.hasEscape('brackets'); // true
editor.unregisterEscape('brackets'); // true
editor.clearEscapes();
```

- `registerEscape(id, handler, index?)` appends by default. An integer from zero through
  the current list length inserts at that position, shifting later entries. It returns the instance. IDs are nonblank, case-sensitive
  strings. Unregister an existing ID before reusing it.
- `escapes` returns a detached array of IDs in execution order.
- `setEscapeOrder(ids)` changes the default order and returns the instance. Supply every
  registered ID exactly once. Invalid orders leave the previous order intact.
- Pass `{ escapes: ['second', 'first'] }` to select and order plugins for a single call.
  Omit the array for the instance default or pass `[]` to bypass all escapes. Unknown
  and duplicate IDs throw. Use `escapeOptions` to supply per-plugin settings by ID.
  Both options belong at the top level of the options object, including for `replace()`.
- `hasEscape(id)` checks membership. `unregisterEscape(id)` reports whether it removed an entry.
- `clearEscapes()` removes all plugins and returns the instance. Category filters are preserved.
- `escape(id, source, options?)` runs only the named plugin and forwards its options. Unknown IDs,
  non-string input and non-string output throw. Plugin errors propagate.

### Official plugins

- [HtmlEscape](./TinyProcessTextFilter/plugins/HtmlEscape.md) escapes HTML using configurable tag lists and callbacks.

## Getting started

Each instance starts empty. Register expressions in priority order before processing.
The examples below share the same `filter` unless they create a separate instance.

```js
import TinyProcessTextFilter from 'tiny-essentials/libs/text/TinyProcessTextFilter';

const filter = new TinyProcessTextFilter();
filter
  .register('tag', /#(\w+)/)
  .register('strong', [
    TinyProcessTextFilter.htmlTag('strong'),
    TinyProcessTextFilter.markdown('**'),
  ]);

const result = filter.process('<strong>Hello world</strong> **hello** #art');
console.log(result.totalCharacters); // 21
console.log(result.stats); // { unfiltered: 2, tag: 1, strong: 2 }
```

## Processing rules

All 16 switches start enabled. The registry starts empty, so enabling a feature alone
does not register any categories. Pass only the settings you want to change.

```js
const configured = new TinyProcessTextFilter({ nested: false });
configured.register('bold', TinyProcessTextFilter.markdown('**'));
configured.register('italic', TinyProcessTextFilter.htmlTag('i'));

const input = '**A<i>B</i>**';
const normal = configured.process(input);
configured.unprocess(normal, 'text'); // 'A<i>B</i>'

const once = configured.process(input, { nested: true });
configured.unprocess(once, 'text'); // 'AB'

const paused = configured.processMany([input], { categories: { bold: false } });
configured.unprocess(paused, 'text'); // '**AB**'
console.log(configured.rules.nested); // false
```

The constructor copies its options. `filter.rules` returns a detached snapshot.
The second argument to `process()` or `processMany()` overrides the instance for one
call. Category settings merge by ID. Use `true` to restore a disabled rule or category
for that call. Disabled registrations remain in the totals with zero matches unless
another enabled rule shares their ID. Unmatched text falls through to `unfiltered`.

| Switch             | Effect when false                                              |
| ------------------ | -------------------------------------------------------------- |
| `html`             | Skip registered HTML templates                                 |
| `markdown`         | Skip registered Markdown templates                             |
| `regexp`           | Skip ordinary regular expressions                              |
| `htmlComments`     | Scan inside comments and CDATA                                 |
| `htmlRawText`      | Scan inside raw element bodies such as scripts                 |
| `htmlVoidElements` | Stop automatically treating void names as standalone           |
| `htmlSelfClosing`  | Ignore the self-closing slash when pairing elements            |
| `htmlImplicitEnds` | Require explicit closing tags for optional-end elements        |
| `markdownEscapes`  | Treat escape characters literally                              |
| `markdownExact`    | Allow a marker to match within a longer punctuation run        |
| `markdownSkipHtml` | Allow Markdown markers inside HTML syntax                      |
| `ignoreCode`       | Allow templates inside Markdown code spans and fences          |
| `nested`           | Keep the outer match without processing contained matches      |
| `priority`         | Break same-start ties by registration order alone              |
| `captures`         | Count and return complete matches while retaining markup sizes |
| `mergeNested`      | Keep nested fragments of the same category separate            |

`categories` maps category IDs to booleans. Disabling a category skips all of its
registrations. The family switches control matching independently of scanner protections.
For example, to process Markdown inside HTML attributes, set `markdownSkipHtml: false`.
A switch set to true permits the corresponding behavior while respecting individual
template and registration options. Unknown switches and non-boolean values throw a TypeError.

## Categories

Read `filter.filters` to inspect a deep copy of the registry in registration order.
Each entry contains `id`, `pattern`, `includeTags`, `priority`, `nested` and `template`.
An array of patterns produces one entry per expression. Disabled categories remain
in the list. Editing the snapshot leaves the instance unchanged.

```js
const snapshot = filter.filters;
const copy = new TinyProcessTextFilter();
for (const { id, pattern, includeTags, priority, nested } of snapshot) {
  copy.register(id, pattern, includeTags, { priority, nested });
}
```

- `register(id, patterns, includeTags = false, options = {})` accepts a RegExp or a nonempty array of expressions and returns the instance. Registering the same ID again appends patterns. Use a nonblank string other than `unfiltered`.
- `unregister(id)` removes all expressions for that ID and returns whether it existed.
- `clear()` removes every category.
- `process(text)` scans the prepared source independently with each expression. It enables global matching and capture indices internally and preserves the caller's lastIndex. Use the Unicode flag for code point matching.

The earliest start wins. For ties, the higher numeric `options.priority` wins (default 0),
then registration order. Empty matches and partially overlapping ranges are skipped.
Each contiguous gap, including whitespace, becomes one `unfiltered` segment.

### Nesting and ownership

The fourth argument to `register(id, patterns, includeTags, options)` accepts `nested` and
`priority`. Templates allow nested matches by default. For a custom RegExp, set
`{ nested: true }` to let other matches inside its captured content claim their own ranges.
Use `{ nested: false }` to keep a template's entire inner content as one string.
An `includeTags` registration always retains its full match.

```js
const nested = new TinyProcessTextFilter();
nested.register('outer', TinyProcessTextFilter.htmlTag('b'));
nested.register('inner', TinyProcessTextFilter.htmlTag('i'), false, { priority: 1 });
const formatted = nested.process('<b title="1 > 0">A<i>😀</i>B</b>');
console.log(formatted.characterStats); // { unfiltered: 0, outer: 2, inner: 1 }
console.log(nested.unprocess(formatted, 'text')); // 'A😀B'
```

Each source position belongs to one segment. Nested categories split their parents into
fragments, which may include a markup-only fragment with zero counted characters.
Adjacent fragments of the same category within a single outer match are combined.
`stats` counts those output segments. Unregistered markup remains part of the text.

## Optional templates

Pass the RegExp returned by each helper directly to `register()` on the same class.
The registry associates the original object with its scanning rules. The `filters` getter preserves this association. Manually cloning a pattern,
serializing its source or using it directly with `exec()` gives only the basic regular
expression. Calling a helper alone leaves the registry empty.

### HTML

`TinyProcessTextFilter.htmlTag(name, standalone = false)` matches names case-insensitively.
Use a bare name such as `strong`, `x-card` or `svg:path`. The scanner skips comments,
quoted attribute values and apparent tags inside raw text such as script bodies.
It pairs nested elements using a stack. Void elements such as `br` and `img` and
self-closing custom tags have empty content. A trailing slash on a normal paired HTML
element such as `<b/>` does not close it. A slash touching an unquoted attribute
value belongs to that value. Separate it with a space when closing a custom tag. Set `standalone` to match a custom opening tag
alone, or use the registration's `includeTags` flag to count the original markup.

The scanner recognizes common omitted ends such as adjacent paragraphs, list items
and table cells. It preserves source characters, including HTML entities. It does
not implement browser error recovery, sanitize HTML or compute rendered text.

### Markdown

`TinyProcessTextFilter.markdown(open, close = open, options = {})` uses literal markers.
There are no named presets. `markdown('bold')` captures `hello` from `boldhellobold`.
Use `markdown('**')` for `**hello**` and `markdown('[[', ']]')` for nested pairs.

| Option       | Default   | Effect                                                                                               |
| ------------ | --------- | ---------------------------------------------------------------------------------------------------- |
| `escape`     | Backslash | One escape character, or `false` to disable escaping                                                 |
| `exact`      | `true`    | Distinguish repeated punctuation markers such as single and double stars                             |
| `ignoreCode` | `true`    | Skip inline backtick spans and backtick or tilde fences for other markers                            |
| `lineStart`  | `false`   | Require the opening marker at the start of a line                                                    |
| `lineEnd`    | `false`   | Capture to the next line break or end of input                                                       |
| `suffix`     | Omitted   | Require a balanced delimiter pair after the closing marker and exclude its contents from the capture |

```js
const custom = new TinyProcessTextFilter();
custom.register(
  'heading',
  TinyProcessTextFilter.markdown('## ', undefined, {
    lineStart: true,
    lineEnd: true,
  }),
);
custom.register('link', TinyProcessTextFilter.markdown('[', ']', { suffix: ['(', ')'] }));
const linked = custom.process('## Read [this](docs/v1/example(a))');
console.log(custom.unprocess(linked, 'text')); // 'Read this'
```

When both `*` and `**` are registered, `*A **B** C*` assigns only B to the
double marker. The suffix scanner indexes pairs once per template and input.
Parentheses inside single- or double-quoted link titles following whitespace
do not terminate the destination. An incomplete link can precede a valid one.

Use either `suffix` or `lineEnd` for a given rule. Escapes prevent matching and stay
in the original text. These literal rules do not implement the full CommonMark grammar.
For example, ambiguous combinations of several emphasis markers can require a custom rule.

## Captures and markup

By default the filter counts the named group `text`, then the first participating capture if no such group matched. Without a capture it counts the full match. Use a group around the part to count, for example `/#(\w+)/` for a hashtag without its prefix. Captures outside the match fall back to the full match.

```js
const sample = new TinyProcessTextFilter();
sample.register('bold', TinyProcessTextFilter.markdown('**'));
sample.register('literal', TinyProcessTextFilter.htmlTag('b'), true);
const output = sample.process('**hi**<b>hi</b>');
console.log(output.totalCharacters); // 11
console.log(output.vectorData[0].rawText); // '**hi**'
console.log(output.vectorData[0].text); // 'hi'
console.log(output.vectorData[1].text); // '<b>hi</b>'
```

The third argument applies to that registration only. It includes markup in the returned text, grouped segments and counts. The original range and markup size stay the same.

## Results

- `stats` counts accepted segments by category.
- `totalCharacters` sums all entries in `characterStats`, including unmatched text and spaces.
- `characterStats` counts Unicode code points in each category.
- `vectorData` lists segments in source order. Each segment includes `filterId`, `rawText` (the original match), `text` (the counted content), `characters` (code points in `text`) and `tagCharacters` (code points outside the capture). The UTF-16 offsets `start` and `end` satisfy `source.slice(start, end) === rawText`.
- `separatedTexts` groups segments into `{ id, segments }` entries, including unused categories.

Processing `**😀**` with the first example's filter gives the following segment.
The emoji occupies two UTF-16 positions and counts as one code point.

```json
{
  "rawText": "**😀**",
  "text": "😀",
  "characters": 1,
  "tagCharacters": 4,
  "filterId": "strong",
  "start": 0,
  "end": 6
}
```

## Reconstructing text

Pass the result of `process()` or `processMany()` to `unprocess()` to join the segments and undo reversible input escapes.
Select `'text'` to join the counted content instead. This preserves markup for
registrations with `includeTags` enabled. Both modes read `vectorData` in order
and work even after clearing the filters.

```js
const parsed = filter.process('Hello **world**!');
filter.unprocess(parsed); // 'Hello **world**!'
filter.unprocess(parsed, 'text'); // 'Hello world!'
```

### Reversible plugins

Give the registered function an optional `inverse` property. Both functions take the
text and the same options argument and must return a string synchronously.

```js
const wrap = Object.assign((text) => '[' + text + ']', { inverse: (text) => text.slice(1, -1) });
const reversible = new TinyProcessTextFilter().registerEscape('wrap', wrap);
const result = reversible.process('abc');
reversible.unprocess(result); // 'abc'
reversible.unprocess(result, 'rawText', false, { restore: false }); // '[abc]'
```

The instance remembers inverse handlers in reverse execution order for each result,
even if the registry changes later. For a batch it restores each entry separately
before concatenation. Keep plugin options stable until restoration. The private history
is associated with the result object on the processing instance. Copies, serialized
results, and results passed to another instance only join their stored segments.

Exact reconstruction requires unchanged `rawText` segments and reversible transformations.
Editing segments changes the input to the inverse. The `text` field can omit markup.
The `replace()` method keeps the prepared representation and never automatically decodes
the replacement output.

### Optional output escapes

Pass `true` after the field to run the current escape registry once on the joined string.
This explicitly requests another forward pass and skips restoration by default.
Use `{ restore: true }` as the fourth argument to restore before that forward pass.
`unprocess(result, true)` is shorthand for `unprocess(result, 'rawText', true)`.
The optional fourth argument accepts `escapes` and `escapeOptions` just like `process()`.

```js
const output = new TinyProcessTextFilter().registerEscape('upper', (s) => s.toUpperCase());
const data = output.process('Hello', { escapes: [] });
output.unprocess(data); // 'Hello'
output.unprocess(data, true); // 'HELLO'
output.unprocess(data, 'text', true, { escapes: ['upper'] }); // 'HELLO'
```

For a batch, passing the aggregate result runs the plugins once across all joined entries.
Map over `batch.results` to escape each entry separately. Enabling both input and output
escapes can encode HTML twice. Use `{ escapes: [] }` on input for output-only escaping.
The internal reconstruction in `replace()` keeps output escapes disabled.

## Replacing classified text

`replace(source, replacements, options?)` processes the input once, applies edits in source order
and returns a string assembled by `unprocess()`. Replacement strings are literal, including
`$&` and `$1`. New content is never scanned again.

```js
const events = [];
const output = filter.replace(
  '<strong title="hi">hi</strong> **ok** #art',
  {
    strong: (value) => value.toUpperCase(),
    tag: 'design',
  },
  {
    onTrace(event) {
      events.push(event);
    },
  },
);
// <strong title="hi">HI</strong> **OK** #design
const original = events.find((event) => event.type === 'processed').result;
console.log(original.stats);
```

Pass a category map to change only its own keys, or a single callback to visit every range,
including `unfiltered`. Return `undefined` to keep a range or `''` to delete it. Callbacks and
observers run synchronously. Errors propagate to the caller.

```js
const edits = [];
const updated = filter.replace(
  '**hi** #art',
  (value, { segment, index, from, to, source }) => {
    if (segment.filterId !== 'strong') return undefined;
    edits.push({ index, from, to, before: source.slice(from, to) });
    return value.toUpperCase();
  },
  { rules: { categories: { tag: false } } },
);
// **HI** #art
```

- `options.rules` accepts the same overrides as `process()` for this call.
- `field: 'text'` targets counted content by default. With `includeTags` or disabled
  `captures`, counted content includes markup. A merged segment can trigger multiple calls
  with the same `index` to preserve intervening tags. Tag-only fragments of split parents
  are skipped. Empty captures allow insertion, including immediately after a standalone tag.
- `field: 'rawText'` targets each entire segment once, including its markup. Nested categories
  can split one HTML element across segments.
- `segment` is a detached copy of the original `vectorData[index]`. The half-open range
  `[from, to)` uses UTF-16 offsets in the original `source`, even after length-changing edits.

### Trace events

`onTrace` receives the following events in order. The observer's return value is ignored.

| Type               | Data                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`            | Original `source`, effective `rules` and active filter IDs in `active`.                                                                     |
| `accept`, `reject` | Each sorted candidate's `filterId`, raw `start` and `end`, capture `from` and `to`. Rejected candidates conflict with an earlier selection. |
| `processed`        | A detached `result` with all counts, groups and segments before editing.                                                                    |
| `replace`, `keep`  | Callback context plus `before` and `after` for each targeted range.                                                                         |
| `done`             | Final `output` after reconstruction.                                                                                                        |

## Processing multiple strings

`processMany(texts)` applies the same registered filters independently to every string.
The batch includes every field returned by `process()` plus `results`, `totalSegments` and
`totalTagCharacters`. Both `stats` and `characterStats` sum counts by category.
`separatedTexts` groups all segments by category in input order, preserving duplicates.
Offsets in the combined `vectorData` refer to `texts.join('')`. Matches never cross
input boundaries. Markup is measured even when included in the counted text.
Each entry in `results` retains its own offsets and can be passed directly to `unprocess()`.
An empty array keeps zero counts for every category and returns an empty results list.

| Batch field          | Meaning                                                                |
| -------------------- | ---------------------------------------------------------------------- |
| `totalCharacters`    | Sum of counted code points across all inputs, including unmatched gaps |
| `totalSegments`      | Length of the combined `vectorData`, including separate unmatched runs |
| `totalTagCharacters` | Sum of `tagCharacters`, including markup retained by `includeTags`     |
| `results`            | One complete `process()` result per input, including empty strings     |

Use `results` to preserve input boundaries. Reconstructing the whole batch produces one string.
When `includeTags` is enabled, adding the two character totals would count retained markup twice.

```js
const batch = filter.processMany(['**Hello**', '', '#art']);
console.log(batch.totalCharacters); // 8
console.log(batch.totalSegments); // 2
console.log(batch.totalTagCharacters); // 5
console.log(batch.stats); // { unfiltered: 0, tag: 1, strong: 1 }
console.log(batch.characterStats); // { unfiltered: 0, tag: 3, strong: 5 }
console.log(filter.unprocess(batch)); // '**Hello**#art'
const original = batch.results.map((item) => filter.unprocess(item));
const content = batch.results.map((item) => filter.unprocess(item, 'text'));
// original = ['**Hello**', '', '#art']
// content = ['Hello', '', 'art']
```

## Instance lifetime

Call `filter.destroy()` to release registered categories, escape plugins, processing settings
and inverse history. Calling it again is safe. The `filter.destroyed` getter remains available
and returns `true`. Other instance methods and getters throw after destruction. Static templates
and other instances remain usable. Reconstruct any results that need inverse plugins before
destroying the instance. To reuse the instance, use `clear()` or `clearEscapes()` instead.

## Testing in the repository

Run `npm run build` and `npm run test:mjs:processtextfilter` for the class suite.
Use `npm run test:mjs:processtextfilter:marathon` for the compiled ESM, CommonJS and
Webpack checks, two exhaustive matrices of boolean settings, deterministic generated
inputs and load tests. Each timing is the median of five runs after a warm-up.

Run `npm run dev` and open the [playground](http://localhost:3145/text/TinyProcessTextFilter/).
**Run quick checks** verifies the examples and compares HTML boundaries with the browser DOM.
**Explore test cases** loads individual fixtures. **Run marathon** runs the shared suite
and both matrices in a worker. Load tests and compiled ESM/Webpack checks are selectable.
**Cancel** stops the worker without changing the editor. CommonJS and process memory
measurements are specific to Node.

The Node and worker suites both run the [HTML escape regression checks](./TinyProcessTextFilter/plugins/HtmlEscape.md#defensive-checks).
Browser quick checks also verify literal text with the DOM parser.
