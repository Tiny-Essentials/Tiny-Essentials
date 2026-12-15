# Emoji.mjs test report

Tiny Essentials 1.30.14 · revision ce5957a5 · 2026-12-15 · Node.js 24.17.0

**Functional assessment** — Validation, extraction and the Unicode catalog passed
the tests. Fuzzy search misses results for a specific combination of two edits.
Plugins can also change pagination order or add a sequence that literal search
cannot find.

## Evidence

- The build succeeded. The dedicated suite passed **273 of 273 checks**.
  V8 recorded calls to all 21 named functions in the compiled ESM module,
  including all eight public functions. The suite also tested both RegExp constants.
  Function counts alone do not establish branch coverage.
- The reference was the [Unicode Emoji 17.0 fixture](../../fixtures/unicode/emoji-test-17.0.txt)
  included in the repository. Its SHA-256 digest was
  `1d8a944f88d7952f7ef7c5167fef3c67995bcae24543949710231b03a201acda`.
  The suite also verified all four hashes of the generated patterns.

| Qualification tested in isolation | Accepted | Rejected out of 5,225 |
| --------------------------------- | -------: | --------------------: |
| fully-qualified                   |    3,944 |                 1,281 |
| minimally-qualified               |    1,029 |                 4,196 |
| unqualified                       |      243 |                 4,982 |
| component                         |        9 |                 5,216 |

The [project suite](../../libs/Emoji.mjs) checked 64,483 mutations in each of
the two modes (all forms and strict), 4,433 distinct names, 82 pages, filters,
aliases, translations and catalog restoration. The suite aggregates individual
cases into the checks reported above.

In additional tests, I compared the default expression against the local fixture
for all 1,114,112 values from U+0000 through U+10FFFF, including isolated surrogates.
The 1,400 accepted values matched the reference exactly. I compared the ESM and
CommonJS catalogs and joined all 5,225 sequences without separators, placing
isolated surrogates at both ends. For each of the 16 qualification combinations,
an independent algorithm chose the longest listed sequence at each position.
Both module formats matched its results for extraction, UTF-16 offsets and code points.

I also confirmed that 11 invalid plugins threw errors and left the catalog unchanged,
that an alias worked for a new sequence and that incompatible numeric filters
rejected the result even with a one-edit allowance.

## Findings reproduced in ESM and CommonJS

After building the package, use the following import to reproduce the examples.
The expected behavior follows the [search guide](../../../docs/v1/regexp/Emoji.md).

```js
import { searchEmojis, installEmojiPlugin } from 'tiny-essentials/regexp/Emoji';
```

### 1. A transposition followed by an insertion causes missed matches

[matchesWithTypos](../../../src/v1/regexp/Emoji.mjs#L406) recognizes a transposition
only when the characters remain adjacent in the other string. The name of 🐂
can change from `ox` to `xo` and then to `xao` in two edits.

```js
searchEmojis({ query: '🐂', name: 'xao', maxNameTypos: 2 }).total; // 0, expected 1
searchEmojis({ query: '🐂', name: 'xao', maxNameTypos: 3 }).total; // 1
```

For every record whose name starts with two distinct lowercase ASCII letters,
I swapped those letters and inserted `~` between them. I used `codePoints` to isolate
the target. **All 5,126 eligible records failed** with a limit of two edits.
This rate applies only to that transformation. I recommend prioritizing a regression
test and implementing unrestricted Damerau–Levenshtein distance, or explicitly
documenting the restriction if it is intentional.

The test counts records, including qualification variants that share a name.

```js
let tested = 0;
let missed = 0;
for (const { name, codePoints } of searchEmojis().items) {
  if (!/^[a-z]{2}/.test(name) || name[0] === name[1]) continue;
  tested++;
  const input = name[1] + '~' + name[0] + name.slice(2);
  if (!searchEmojis({ name: input, codePoints, maxNameTypos: 2 }).total) missed++;
}
console.log({ tested, missed }); // { tested: 5126, missed: 5126 }
```

### 2. Numeric labels reorder categories and pages

```js
const remove = installEmojiPlugin({ groups: { Flags: '1' } });
try {
  searchEmojis({ pageSize: 1 }).items[0].emoji; // 🏁, previously 😀
} finally {
  remove();
}
```

Renaming just the `heart` subgroup to `'2'` also changes the first result to 💌.
[Key enumeration](../../../src/v1/regexp/Emoji.mjs#L567) places integer indices
before other labels. I recommend storing the order independently of the labels
and testing every page after renaming categories.

### 3. A custom sequence that looks like hexadecimal input

```js
const entry = { group: 'Flags', subgroup: 'country-flag', name: 'test' };
const remove = installEmojiPlugin({ additions: { 1234: entry } }, { allowNewEmojis: true });
try {
  searchEmojis({ query: '1234' }).total; // 0
  searchEmojis({ codePoints: [49, 50, 51, 52] }).total; // 1
} finally {
  remove();
}
```

[The search function](../../../src/v1/regexp/Emoji.mjs#L532) decodes the input
before looking up the literal sequence. This creates an ambiguity for plugins.
I recommend defining when a registered literal takes precedence or rejecting
ambiguous keys during installation.

### Additional internationalization limitation

With `names: { '😀': '𐐨' }` in a plugin, a search for `name: 'a'` with `query: '😀'`
and `maxNameTypos: 1` returned zero matches. The algorithm counts the supplementary
letter as two UTF-16 code units. The guide specifies Unicode scalar values for
literal emoji but leaves the unit for names unspecified. Clarify that choice
before changing the behavior.

## Commands and limitations

```sh
npm run build
NODE_V8_COVERAGE=/tmp/emoji14/coverage npm run test:mjs:emoji
npm test
```

The sandbox blocked subprocesses (`EPERM`) during the first `npm test` run.
The full suite completed with exit code 0 when rerun outside the sandbox.

The additional probes ran in separate processes and left the permanent suite
unchanged. The assessment covers the Node.js version listed above and the local
fixture. It did not cover browsers or other Node.js versions.
