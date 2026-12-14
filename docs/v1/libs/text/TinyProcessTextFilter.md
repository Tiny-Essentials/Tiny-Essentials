# TinyProcessTextFilter

TinyProcessTextFilter counts captured text by category in one string or a batch. Register regular expressions, use process() or processMany(), then call unprocess() to restore the original source or join the counted content.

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

## Categories

- `register(id, patterns, includeTags = false, options = {})` accepts a RegExp or a nonempty array of expressions and returns the instance. Registering the same ID again appends patterns. Use a nonblank string other than `unfiltered`.
- `unregister(id)` removes all expressions for that ID and returns whether it existed.
- `clear()` removes every category.
- `process(text)` scans the original text independently with each expression. It enables global matching and capture indices internally and preserves the caller's lastIndex. Use the Unicode flag for code point matching.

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
The registry associates the original object with its scanning rules. Cloning a pattern,
serializing its source or using it directly with `exec()` gives only the basic regular
expression. Calling a helper alone leaves the registry empty.

### HTML

`TinyProcessTextFilter.htmlTag(name, standalone = false)` matches names case-insensitively.
Use a bare name such as `strong`, `x-card` or `svg:path`. The scanner skips comments,
quoted attribute values and apparent tags inside raw text such as script bodies.
It pairs nested elements using a stack. Void elements such as `br` and `img` and
self-closing tags have empty content. Set `standalone` to match a custom opening tag
alone, or use the registration's `includeTags` flag to count the original markup.

The scanner recognizes common omitted ends such as adjacent paragraphs, list items
and table cells. It preserves source characters, including HTML entities. It does
not implement browser error recovery, sanitize HTML or compute rendered text.

### Markdown

`TinyProcessTextFilter.markdown(open, close = open, options = {})` uses literal markers.
There are no named presets. `markdown('bold')` captures `hello` from `boldhellobold`.
Use `markdown('**')` for `**hello**` and `markdown('[[', ']]')` for nested pairs.

| Option | Default | Effect |
| --- | --- | --- |
| `escape` | Backslash | One escape character, or `false` to disable escaping |
| `exact` | `true` | Distinguish repeated punctuation markers such as single and double stars |
| `ignoreCode` | `true` | Skip inline backtick spans and backtick or tilde fences for other markers |
| `lineStart` | `false` | Require the opening marker at the start of a line |
| `lineEnd` | `false` | Capture to the next line break or end of input |
| `suffix` | Omitted | Require a balanced delimiter pair after the closing marker and exclude its contents from the capture |

```js
const custom = new TinyProcessTextFilter();
custom.register('heading', TinyProcessTextFilter.markdown('## ', undefined, {
  lineStart: true, lineEnd: true,
}));
custom.register('link', TinyProcessTextFilter.markdown('[', ']', { suffix: ['(', ')'] }));
const linked = custom.process('## Read [this](docs/v1/example(a))');
console.log(custom.unprocess(linked, 'text')); // 'Read this'
```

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

Pass the result of `process()` or `processMany()` to `unprocess()` to restore the original string.
Select `'text'` to join the counted content instead. This preserves markup for
registrations with `includeTags` enabled. Both modes read `vectorData` in order
and work even after clearing the filters.

```js
const parsed = filter.process('Hello **world**!');
filter.unprocess(parsed); // 'Hello **world**!'
filter.unprocess(parsed, 'text'); // 'Hello world!'
```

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
