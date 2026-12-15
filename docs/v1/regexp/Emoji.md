# Unicode emoji

> 🏷️ **Since v1.30.12**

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

Use `searchEmojis(options)` to look up catalog entries. To find emoji **inside a
message**, start with `parseEmojis(message)` or `extractEmojis(message)` instead.
The catalog is decoded locally on first use and requires no network access.

### Start with a searchable picker

```js
import { listEmojiGroups, searchEmojis } from 'tiny-essentials/regexp/Emoji';

const menu = listEmojiGroups(); // 10 groups with 100 subgroups in the default catalog
const result = searchEmojis({
  selectedGroup: 'Smileys & Emotion', // exact label from the menu
  selectedSubgroup: 'face-smiling',
  query: 'grinning', // text typed into the search box
  selection: 'strict', // fully qualified forms only
  pageSize: 2,
  page: 1,
});

result.items.map((row) => row.emoji); // ['😀', '😃']
result.total; // 5 matches across all pages
result.totalPages; // 3
```

The examples use the default catalog without plugins. Call `searchEmojis()` with
no arguments for all 5,225 records. For one match, read `items[0]` and handle
`undefined` if there are no matches.

### Choose a filter

| What you have            | Option                              | How it matches                                                                               |
| ------------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Search box text          | `query: 'grinning'`                 | Fragment of a name or alias, or a complete group or subgroup label                           |
| Full name or alias       | `name: 'Brazil'`                    | Entire label, including aliases shared by several variants                                   |
| Emoji pasted by the user | `query: '❤️'`                       | Entire literal sequence, including variation selectors                                       |
| Hexadecimal text         | `query: 'U+2764 U+FE0F'`            | One 4–6 digit hex value per code point, separated by whitespace. Bare hex and `0x` also work |
| Numeric values           | `codePoints: [0x2764, 0xfe0f]`      | One ordered sequence. A single number works for a single code point                          |
| Selected menu labels     | `selectedGroup`, `selectedSubgroup` | Exact, case-sensitive labels from `listEmojiGroups()`                                        |
| Typed category labels    | `group`, `subgroup`                 | Complete labels, ignoring case and surrounding whitespace                                    |
| Qualification            | `selection`                         | A preset, one status or a list of statuses                                                   |

**Combine filters.** Different fields must all match. Within `name`, either menu
field, either typed category field or a status list, an array means any listed
value. An empty list matches nothing. Omit a filter to leave it unrestricted.
The order of the input list does not change Unicode display order or duplicate
results. A `codePoints` array always describes one sequence.

```js
searchEmojis({ query: 'heart' }).total; // 243, including names in other categories
searchEmojis({ subgroup: 'heart' }).total; // 29 entries in this subgroup
searchEmojis({ name: 'heart' }).total; // 0, no complete name or alias is "heart"
searchEmojis({ name: 'red heart' }).total; // 2, ❤️ and ❤
searchEmojis({ name: 'red heart', selection: 'strict' }).total; // 1, ❤️
searchEmojis({ selectedGroup: 'Flags', subgroup: 'heart' }).total; // 0
```

### Choose which variants to show

| `selection`                              | Default catalog count | Use                                                         |
| ---------------------------------------- | --------------------: | ----------------------------------------------------------- |
| `'all'`, `false` or omitted              |                 5,225 | Include every sequence and standalone component             |
| `'text'`                                 |                 5,216 | Include spelling variants and exclude standalone components |
| `'strict'` or `true`                     |                 3,944 | Use fully qualified sequences for an emoji picker           |
| `['minimally-qualified', 'unqualified']` |                 1,272 | Inspect only these two variant lists                        |
| `'component'`                            |                     9 | Find standalone skin tone and hair components               |

All four [qualification lists](#selecting-lists) can be used individually or
combined. A status filter never converts one sequence into another.

### Read results and paginate

```js
searchEmojis({ query: 'U+1F600' }).items[0];
// { emoji: '😀', name: 'grinning face', aliases: [], version: '1.0',
//   status: 'fully-qualified', group: 'Smileys & Emotion',
//   subgroup: 'face-smiling', codePoints: [128512] }

const filters = { selectedGroup: 'Flags', selection: 'strict', pageSize: 24 };
const first = searchEmojis(filters);
for (let page = 2; page <= first.totalPages; page++) {
  const next = searchEmojis({ ...filters, page });
  // Append next.items to the already displayed first.items.
}
```

`items` contains the current page. `total` counts all matching sequences.
`page` starts at 1. Omit `pageSize` to return every match, with `pageSize` equal
to `total`. An empty search result has `totalPages: 0`. A page beyond the last
returns empty `items` and preserves the totals. Reset to page 1 whenever filters
change. Supplied page numbers and sizes must be positive safe integers. A page
after the first requires a size.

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

A literal or recognized hexadecimal sequence takes priority over name matching.
Use `name` if a plugin label also looks like a code. Plain words such as `face`
still work as text queries. Use numeric code points to distinguish a bare symbol
from its emoji presentation form.

```js
import { parseEmojis } from 'tiny-essentials/regexp/Emoji';

const records = parseEmojis('Hello 👋🏽!').map(
  ({ codePoints }) => searchEmojis({ codePoints }).items[0],
);
records[0].aliases; // ['waving hand', 'medium skin tone']
```

Pass the numeric `codePoints` from a parsed emoji directly to search for the entire
sequence. Invalid scalar values and empty sequences return no matches. Combine
`codePoints` with a name, category or qualification to require all filters to match.

### Search by name

Use `name` for an exact primary name, alias or array of names. The search ignores case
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

### Menu selections and typed filters

Use the labels returned by `listEmojiGroups()` as `selectedGroup` and
`selectedSubgroup`. Each accepts a string or an array. These menu filters compare
exact labels, including case, and never apply typo tolerance or underscore conversion.
Use `group` and `subgroup` for typed category names. All supplied filters intersect.

```js
searchEmojis({
  selectedGroup: 'Smileys & Emotion',
  selectedSubgroup: 'face-smiling',
  group: 'Smileys_&_Emotin',
  maxGroupTypos: 1,
  allowGroupUnderscores: true,
  query: 'grinning_face',
  allowQueryUnderscores: true,
});
```

Set `allowUnderscores: true` to treat underscores and spaces alike on both sides of
a text comparison. It defaults to false. Override it independently with
`allowNameUnderscores`, `allowQueryUnderscores`, `allowGroupUnderscores` and
`allowSubgroupUnderscores`. A field set to false keeps the literal separator.
Normalization happens before edit distance, so equivalent separators cost no edits.
The group and subgroup flags also apply when matching category labels through
`query`. Literal emoji, hexadecimal and numeric sequences keep their own matching rules.

### Default aliases

The Unicode test file supplies one display name per sequence. Tiny Essentials keeps
that name and derives an `aliases` array from its labeled parts. A colon contributes
the base label and details. Comma-separated details also contribute individual
qualifiers. Parenthetical labels contribute the base and qualifier, and quoted
labels contribute the quoted text. Entries with no extra labels return an empty array.
These are search aids derived from the file, not a separate Unicode keyword list.

```js
searchEmojis({ query: '🇧🇷' }).items[0].aliases; // ['flag', 'Brazil']
searchEmojis({ name: 'Brazil' }).items[0].emoji; // 🇧🇷
searchEmojis({ query: '👋🏽' }).items[0].aliases; // ['waving hand', 'medium skin tone']
```

### Troubleshooting a search

- **No results.** Reset `page` to 1, check the selected path, and try `selection: 'all'`.
  Clear inactive list filters by omitting them. An empty text `query` applies no text filter.
- **Too many results.** Try `name` for a complete label, narrow the category or lower
  the typo limits. Results follow catalog order rather than a relevance score.
- **Unexpected variants.** A name can be shared across qualifications and skin tones.
  For a single sequence use a literal or numeric code points.
- **Invalid options.** Unknown qualification values, invalid pagination and invalid
  typo limits throw `RangeError`. Underscore flags must be booleans or they throw
  `TypeError`. An unknown category normally yields an empty result.

### Catalog plugins

`installEmojiPlugin()` changes the active catalog for all callers of the same
module instance. It validates the complete plugin before switching catalogs.
Keep the returned function to restore the preceding catalog. Remove stacked plugins
in reverse installation order. Refresh menu selections after switching languages.

```js
import { installEmojiPlugin, searchEmojis } from 'tiny-essentials/regexp/Emoji';

const uninstall = installEmojiPlugin({
  groups: { 'Smileys & Emotion': 'Rostos e Emoções' },
  subgroups: { 'face-smiling': 'Rostos felizes' },
  names: { '😀': ['rosto sorridente', 'cara feliz'] },
  aliases: { '🇧🇷': ['Brasil', 'bandeira brasileira'] },
});
try {
  searchEmojis({ selectedGroup: 'Rostos e Emoções', name: 'cara feliz' });
  searchEmojis({ query: 'bandeira_brasileira', allowUnderscores: true });
} finally {
  uninstall();
}
```

Category keys refer to current labels. Emoji keys are exact sequences, including
variation selectors. `names` replaces the entire name list, with the first value as
the primary name. `aliases` appends to existing names without replacing them.
Supply a string or an array for either. Use separate keys for qualification variants.
Plugins cannot change existing sequences, code points, qualifications, versions or
category membership. Duplicate category labels and unknown keys reject installation.

New sequences require explicit permission from the caller. Use the resulting
category labels after translations. New rows appear in catalog searches with
version `custom` and the fully qualified search status. They do not extend the
official Unicode regular expressions, validation or text extraction.

```js
const remove = installEmojiPlugin(
  {
    additions: {
      '😀‍😀': { group: 'Smileys & Emotion', subgroup: 'face-smiling', name: 'double smile' },
    },
  },
  { allowNewEmojis: true },
);
remove();
```
