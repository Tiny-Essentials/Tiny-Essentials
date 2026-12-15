# HtmlEscape defensive verification

Reviewed Tiny Essentials 1.30.12 at `7467a1d7` with additional regression checks in
`test/html/text/TinyProcessTextFilter/`. Node.js v24.17.0 and headless Chromium were used.
This is a functional assessment of the encoding contract. It cannot certify the absence
of vulnerabilities in applications consuming these strings.

## Decision

Full encoding met the tested contract for literal HTML element text. The claim only
applies to the final string after full encoding. Selective policies preserve markup,
and automatic restoration intentionally returns the original text.

| Operation                 | Verified behavior                                                              | Integration guidance                                          |
| ------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `HtmlEscape(text)`        | Encodes ampersand, angle brackets and both quotes, including existing entities | Use only for ordinary HTML element text                       |
| `process` with the plugin | Classifies encoded text                                                        | Preserve the encoded representation explicitly if needed      |
| `unprocess(result)`       | Reverses recorded reversible plugins on the original instance                  | Assign the restored value to a normal element's `textContent` |
| `replace`                 | Callback output is inserted after input encoding                               | Treat the final result as plain text                          |
| Selective tag policies    | Allowed tags retain original attributes                                        | Restrict to trusted markup and trusted configuration          |

For ordinary DOM text display, use `element.textContent = value` directly. For HTML
serialization, apply full encoding once after all transformations to the final literal
text. Do not rely on earlier processing to protect a later concatenation. The tested
contract does not cover URL, JavaScript, CSS, attribute or raw-text element contexts.
See the [OWASP encoding guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
and [MDN on innerHTML](https://developer.mozilla.org/en-US/docs/Web/API/Element/innerHTML).

## Evidence

- All 384 module assertions passed in ESM, CommonJS and Webpack. The browser worker
  also passed source, compiled ESM and Webpack checks.
- The reference encoder uses five sequential literal replacements. The shared suite
  compared encoded and restored strings across 272 blocks of 4,096 code points,
  covering U+0000 through U+10FFFF. This covers individual values, not every sequence.
- The suite also checked 4,096 combinations of literal fixtures, isolated surrogates,
  split entities, 252 batch split positions, empty entries, all eight combinations of
  input encoding, restoration and output encoding, and final callback output.
- Chromium checked 273 fixed strings using both direct text assignment after restoration
  and parsing fully encoded text inside a div. The latter required a single text node,
  exact content and no unexpected head or body nodes. Unicode string checks are separate
  from DOM tests because HTML parsing can normalize input.
- The general marathon ran two matrices of 65,536 rule combinations and 20,000 generated
  inputs. These exercise the classifier, not exhaustive HTML policy coverage.

## Packaging regression

The previous incremental build left five obsolete files in the dry-run package,
`dist/v1/withHtmlEscape.min.js` and four `dist/v1/build/withHtmlEscape.*` files.
Full builds now recreate `dist/` before compiling. The npm `prepack` hook triggers this
build for packing and publishing. Verification on the affected workspace found no
legacy files in the new package. The current browser bundle, ESM and CommonJS modules,
types and documentation were present. No package was published.

## Reproduction

Run `npm run build`, `npm run test:mjs:processtextfilter` and
`npm run test:mjs:processtextfilter:marathon`. Run `npm run dev`, open
`/text/TinyProcessTextFilter/`, and run quick checks and the worker marathon with
compiled bundles enabled. Run `npm pack --dry-run --json` and check the file list for obsolete files. The assertions live in `htmlSafety.mjs` and `app.js`.
