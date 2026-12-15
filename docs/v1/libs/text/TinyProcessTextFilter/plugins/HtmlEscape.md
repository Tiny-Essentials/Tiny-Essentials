# HtmlEscape plugin

> 🏷️ **Since v1.30.12**

Register the plugin under a local ID on a [TinyProcessTextFilter](../../TinyProcessTextFilter.md)
instance. The plugin receives only the source string and options. It never receives the filter.

```js
import TinyProcessTextFilter from 'tiny-essentials/libs/text/TinyProcessTextFilter';
import HtmlEscape from 'tiny-essentials/libs/text/TinyProcessTextFilter/plugins/HtmlEscape';

const filter = new TinyProcessTextFilter();
filter.registerEscape('html', HtmlEscape);
filter.escape('html', '<b>A & B</b>'); // '&lt;b&gt;A &amp; B&lt;/b&gt;'
filter.escape('html', '<b>A</b><i>B</i>', { whitelist: ['b'] });
// '<b>A</b>&lt;i&gt;B&lt;/i&gt;'
filter.escape('html', '<b>A</b><i>B</i>', { blacklist: ['b'] });
// '&lt;b&gt;A&lt;/b&gt;<i>B</i>'
```

For classic scripts, load both `TinyProcessTextFilter.min.js` and `HtmlEscape.min.js`
from `dist/v1/`. Call `filter.registerEscape('html', window.HtmlEscape)`.

## Automatic processing

Once registered, HTML escaping runs before category matching. A tag that was escaped
cannot match an HTML category. Forward policies through the registered ID to preserve
trusted tags, or use an empty selection to skip all escapes for a call.

```js
const source = '<b>Hi</b>';
const options = { escapeOptions: { html: { whitelist: ['b'] } } };
filter.unprocess(filter.process(source, { escapes: [] }), true); // '&lt;b&gt;Hi&lt;/b&gt;'
const result = filter.process(source);
filter.unprocess(result); // '<b>Hi</b>'
filter.unprocess(result, 'rawText', false, { restore: false }); // '&lt;b&gt;Hi&lt;/b&gt;'
filter.unprocess(filter.process(source, options)); // '<b>Hi</b>'
filter.processMany([source, '&'], { escapes: ['html'], ...options });
filter.replace(source, {}, { escapes: [] }); // '<b>Hi</b>'
```

Avoid calling `escape('html', ...)` on text that will pass through automatic HTML
escaping again. Each pass encodes existing ampersands.

## Restoring literal text

`HtmlEscape.inverse(encoded)` decodes one pass of the five entities emitted by this
plugin. The instance calls it automatically on reconstruction. Original entities such
as `&amp;lt;` survive the round trip. Tags preserved by a policy keep their attributes verbatim.
Restored output may contain live HTML markup. Display it with `textContent` or a text area.
Keep the encoded representation when inserting encoded text into HTML element content.

## Choosing a policy

Use the default for literal text in HTML element content. It encodes ampersands, angle
brackets and both quote characters. Existing entities are encoded again to display literally.
Apply it once to the original string. For direct DOM text assignment use the original string
with `textContent`.

**Only preserve trusted markup.** Every preserved tag retains all attributes, including
event handlers and URLs. This plugin does not sanitize HTML or validate tag nesting.
Do not use selective escaping to make untrusted markup safe, or use the output as
JavaScript, CSS, a URL or an attribute value.

Each call accepts two independent options. Lists contain case-insensitive tag names without
brackets. Each opening, closing or standalone tag is evaluated separately.

1. Omitted `blacklist` selects every tag for escaping. An explicit array replaces that
   default. An empty array preserves every recognized tag.
2. `whitelist` exempts selected tags and wins on conflicts. It defaults to no exemptions.
3. Text outside preserved tags, including comments and declarations, is encoded.
   The scanner recognizes quoted attributes but does not implement browser error recovery.

## Custom callbacks

Either option accepts a synchronous predicate returning a boolean. The whitelist runs only
for tags selected by the blacklist. Each predicate receives a frozen object containing
lowercase `name`, original `raw`, `closing`, original `source`, and UTF-16 offsets
`start` and `end` such that `source.slice(start, end) === raw`.

```js
const output = filter.escape('html', '<b>yes</b><br><br id="x">', {
  blacklist(tag) {
    console.log(tag.start, tag.raw);
    return true;
  },
  whitelist: ({ raw }) => ['<b>', '</b>', '<br>'].includes(raw),
});
// '<b>yes</b><br>&lt;br id=&quot;x&quot;&gt;'
```

The browser playground includes a JSON policy editor and a read-only output area.
The shared Node and browser suite tests both arrays and predicates.

## Defensive checks

Supply policies as own properties. Inherited policies and inherited escape selections
are ignored. When selective escaping is active, the scanner checks attribute boundaries
and encodes malformed candidates such as missing values, adjacent quoted attributes
without a separator, end tags with attributes and tags containing a null character.
This check does not validate the meaning of attributes on trusted tags.

Escaping runs before replacements by default. A later callback can introduce markup.
For literal display of the final result, assign it to `textContent`. If you need encoded
HTML text instead, apply `filter.escape('html', finalText)` once after all transformations,
with automatic input escapes disabled to prevent double encoding.

The shared regression suite checks 4,096 literal combinations, policy isolation and
malformed tags. The browser quick checks also parse 273 literal samples and verify that
the resulting element contains the expected text without nested elements.
