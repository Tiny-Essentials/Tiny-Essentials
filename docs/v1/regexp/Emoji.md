# Unicode emoji

Import from `tiny-essentials/regexp/Emoji`, `tiny-essentials/regexp` or the package root.

```js
import {
  EMOJI_REGEX,
  extractEmojis,
  isValidEmoji,
  parseEmojis,
} from 'tiny-essentials/regexp/Emoji';

'Olá 👩🏽‍💻!'.replace(EMOJI_REGEX, '⭐'); // 'Olá ⭐!'
extractEmojis('1 🇧🇷1️⃣🇧🇷'); // ['🇧🇷', '1️⃣', '🇧🇷']
isValidEmoji('❤'); // true
isValidEmoji('❤', true); // false
isValidEmoji('❤️', true); // true
parseEmojis('a👍🏽'); // [{ emoji: '👍🏽', start: 1, end: 5, codePoints: [128077, 127997] }]
```

The default matches all 5,225 entries in [Unicode Emoji 17.0](https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt),
including minimally qualified and unqualified forms (such as plain ©) and standalone
components. Pass `true` for strict mode to select only the 3,944 fully qualified entries.
Plain digits, # and * require a keycap mark. Search prefers the longest listed sequence
at each position. It can still extract valid parts of an unsupported sequence.
Use `isValidEmoji` to check the whole input.

### Selecting lists

All five functions accept a preset, a single Unicode status or an array of statuses.
Use `'strict'` (or `true`) for fully qualified input, `'text'` for ordinary text with
variants but no standalone components, and `'all'` (default or `false`) for complete coverage.
Modifiers inside selected sequences still match in text mode.

```js
const variants = ['minimally-qualified', 'unqualified'];
extractEmojis('👩‍⚕ ❤ 🏽', variants); // ['👩‍⚕', '❤']
isValidEmoji('🏽', 'component'); // true
extractEmojis('👍🏽 🏽', 'text'); // ['👍🏽']
```

The lists are `fully-qualified`, `minimally-qualified`, `unqualified` and `component`.
Order and duplicates do not affect matching. An empty list matches nothing.
Unknown statuses throw a `RangeError`.

| Export                                       | Result                                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `EMOJI_REGEX`, `FULLY_QUALIFIED_EMOJI_REGEX` | Shared global Unicode expressions (`gu`). Repeated `exec` and `test` calls advance `lastIndex`.            |
| `findEmojiRegex(selection = false)`          | Fresh global search expression.                                                                            |
| `emojiRegex(selection = false)`              | Fresh anchored expression for exactly one emoji.                                                           |
| `isValidEmoji(text, selection = false)`      | Boolean whole-string validation.                                                                           |
| `extractEmojis(text, selection = false)`     | Matched strings in order, including duplicates.                                                            |
| `parseEmojis(text, selection = false)`       | Matches with numeric code points and UTF-16 offsets. Use `text.slice(start, end)` to recover the sequence. |

Both array helpers return an empty array for no matches. Their results are independent of
the shared expressions' state. The patterns are generated from a fixed data file so the
runtime's Unicode version does not affect matching. See [Unicode License](../../../src/v1/regexp/_/Unicode-LICENSE.txt).

## Browse and search Unicode Emoji 17.0

```js
import { listEmojiGroups, searchEmojis } from 'tiny-essentials/regexp/Emoji';

const menu = listEmojiGroups(); // [{ group: 'Smileys & Emotion', subgroups: ['face-smiling', ...] }, ...]
const catalog = searchEmojis(); // all 5,225 entries in Unicode display order
const { items, total, page, pageSize, totalPages } = searchEmojis({
  group: 'Smileys & Emotion',
  subgroup: ['face-smiling', 'face-affection'],
  selection: 'strict',
  query: 'face',
  page: 1,
  pageSize: 12,
});

searchEmojis({ query: 'U+1F600' }).items[0];
// { emoji: '😀', name: 'grinning face', version: '1.0', status: 'fully-qualified',
//   group: 'Smileys & Emotion', subgroup: 'face-smiling', codePoints: [128512] }
```

Use `listEmojiGroups()` to populate a menu of 10 groups and 100 subgroups.
Both category filters accept a name or an array of names. Names match exactly
after trimming and ignoring case. A match in any selected group must also satisfy
the subgroup, query and qualification filters. Unknown categories yield no matches.
Use `selection: 'strict'` for a picker without alternate qualification forms.
The default `'all'` includes components and variants.

Search by a case-insensitive English name fragment, an exact emoji, or a complete
space-separated hexadecimal sequence such as `2764 FE0F` or `U+2764 U+FE0F`.
The catalog is decoded locally on first use and requires no network access.

Omit `pageSize` to receive every match in one response. Otherwise pages start at 1.
Both values must be positive safe integers. A page after the first requires a size.
Invalid pagination throws a `RangeError`. The total counts all filtered records.
An out-of-range page has empty items and preserves the total. No matches yield zero pages.

### Exact sequences and nested filters

```js
searchEmojis({ query: 'Ⓜ️' }); // preserve case and variation selectors
searchEmojis({ query: 'U+24C2 U+FE0F' });
searchEmojis({ query: '0x24C2 0xFE0F' });
searchEmojis({ codePoints: [0x24c2, 0xfe0f] });
searchEmojis({ codePoints: 0x1f600 }); // 😀
searchEmojis({ group: 'Flags' });
searchEmojis({ subgroup: 'country-flag' });
searchEmojis({ group: 'Flags', subgroup: 'country-flag', query: '🇧🇷' });
```

Pass the numeric `codePoints` from a parsed emoji directly to search for the entire
sequence. Invalid scalar values and empty sequences return no matches. Combine
`codePoints` with a name, category or qualification to require all filters to match.

### Search by name

Use `name` for one exact English name or an array of names. The search ignores case
and surrounding whitespace and returns every matching qualification variant in
catalog order. Repeated names do not duplicate results. An empty array selects nothing.

```js
searchEmojis({ name: 'red heart' }).items.map((row) => row.emoji); // ['❤️', '❤']
searchEmojis({ name: ['red heart', 'grinning face'], selection: 'strict' });
searchEmojis({ query: 'grinning' }); // partial emoji name
searchEmojis({ query: 'face-smiling' }); // subgroup name
```

A text `query` includes matches for an emoji name fragment and for an exact group
or subgroup name. For example, `query: 'heart'` includes the entire heart subgroup
and names containing “heart” elsewhere. Use `subgroup: 'heart'` to restrict the
results to that category. The `name` filter can be combined with all other filters.

### Optional typo tolerance

Set `maxTypos` to a non-negative safe integer. The default is `0`, which preserves
the usual search behavior. Start with `1` for short names or `2` for longer phrases.
Each insertion, deletion, substitution or adjacent transposition costs one edit.
Large limits can match most of the catalog, especially for short queries.

```js
searchEmojis({ name: 'red haert', maxTypos: 1 }); // ❤️ and ❤
searchEmojis({ query: 'grining', maxTypos: 1 }); // matches "grinning" inside names
searchEmojis({ name: 'grining fase', maxTypos: 2 }); // includes 😀
```

### Independent limits

Each option accepts a non-negative safe integer. Explicit zero disables tolerance
for that field even when it would inherit a positive value.

| Option              | Default    | Compared values                                              |
| ------------------- | ---------- | ------------------------------------------------------------ |
| `maxNameTypos`      | `maxTypos` | Each complete name in `name`                                 |
| `maxQueryTypos`     | `maxTypos` | Name fragments in text queries                               |
| `maxGroupTypos`     | `0`        | Complete group names in `group` or `query`                   |
| `maxSubgroupTypos`  | `0`        | Complete subgroup names in `subgroup` or `query`             |
| `maxEmojiTypos`     | `0`        | Unicode scalar values in literal emoji queries               |
| `maxHexTypos`       | `0`        | Canonical hexadecimal text in hexadecimal queries            |
| `maxCodePointTypos` | `0`        | Canonical hexadecimal text derived from numeric `codePoints` |

```js
searchEmojis({
  group: 'Smileys & Emotin',
  subgroup: 'face-smilng',
  name: 'grining fase',
  maxGroupTypos: 1,
  maxSubgroupTypos: 1,
  maxNameTypos: 2,
}); // includes 😀

searchEmojis({ maxTypos: 1, maxNameTypos: 0, name: 'grinning face', query: 'grining' });
searchEmojis({ query: 'U+1F601', maxHexTypos: 1, pageSize: 20 });
```

Text queries can match a name fragment, group or subgroup. Separate filter fields
must all match. Qualification selections stay exact. Matches remain in Unicode
display order, with pagination applied after filtering.

Hexadecimal and numeric inputs must decode to valid scalars. Both are compared as
lowercase hex values with at least four digits each, separated by single spaces.
Prefixes such as `U+` and `0x` do not count as edits. One scalar substitution can
match any single-scalar emoji, so use `maxEmojiTypos` with a category filter or a
longer sequence when looking for variants.
