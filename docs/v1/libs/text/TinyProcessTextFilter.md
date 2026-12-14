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

- `register(id, patterns, includeTags = false)` accepts a RegExp or a nonempty array of expressions and returns the instance. Registering the same ID again appends patterns. Use a nonblank string other than `unfiltered`.
- `unregister(id)` removes all expressions for that ID and returns whether it existed.
- `clear()` removes every category.
- `process(text)` scans the original text independently with each expression. It enables global matching and capture indices internally and preserves the caller's lastIndex. Use the Unicode flag for code point matching.

The earliest starting match wins. Registration order breaks ties. Empty matches and matches overlapping an accepted range are skipped. Each contiguous gap, including whitespace, becomes one `unfiltered` segment. With no rules, a nonempty input produces one such segment.

## Optional templates

Both helpers return regular expressions. Calling a helper alone leaves the registry unchanged.

- `TinyProcessTextFilter.htmlTag('em')` matches paired elements case-insensitively, including attributes and multiline content.
- `TinyProcessTextFilter.markdown(open, close?)` accepts literal markers such as `**`, `~~` or `==`. The closing marker defaults to the opening marker. Use `markdown('[[', ']]')` for distinct delimiters. All markers follow the same rule, including across line breaks. For example, `markdown('bold')` matches `boldhellobold` and captures `hello`. Use `markdown('**')` for `**hello**`.

Templates capture the inner content. These templates target simple markup. Nested tags of the same name, escaped delimiters and complex Markdown can require a dedicated parser.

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

## Browser

Load `dist/v1/TinyProcessTextFilter.min.js` with a classic script tag to access
`window.TinyProcessTextFilter`.

Run `npm run dev` and open the [playground](http://localhost:3145/text/TinyProcessTextFilter/).
Select **Load examples** to try HTML, Markdown and custom patterns. Each JSON rule specifies
an `id` and one of `pattern` (with optional `flags`), `htmlTag` or `markdown` (with optional `close`).
Set `includeTags` per rule. **Clear categories** resets the registry.

The single-string panel compares the restored source with the input and displays the counted content.
The batch panel accepts a JSON array of strings and shows combined totals, per-category counts,
both reconstructed arrays and the full result. Both panels use the same rules.
