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

| Export                                       | Result                                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `EMOJI_REGEX`, `FULLY_QUALIFIED_EMOJI_REGEX` | Shared global Unicode expressions (`gu`). Repeated `exec` and `test` calls advance `lastIndex`.            |
| `findEmojiRegex(strict = false)`             | Fresh global search expression.                                                                            |
| `emojiRegex(strict = false)`                 | Fresh anchored expression for exactly one emoji.                                                           |
| `isValidEmoji(text, strict = false)`         | Boolean whole-string validation.                                                                           |
| `extractEmojis(text, strict = false)`        | Matched strings in order, including duplicates.                                                            |
| `parseEmojis(text, strict = false)`          | Matches with numeric code points and UTF-16 offsets. Use `text.slice(start, end)` to recover the sequence. |

Both array helpers return an empty array for no matches. Their results are independent of
the shared expressions' state. The patterns are generated from a fixed data file so the
runtime's Unicode version does not affect matching. See [Unicode License](../../../src/v1/regexp/_/Unicode-LICENSE.txt).
