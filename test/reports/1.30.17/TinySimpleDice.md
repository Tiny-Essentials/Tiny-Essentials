# TinySimpleDice choice group review

**Approved by the maintainer on 2026-12-29** for both matchers at the revisions
listed in the [decision history](#human-decision-history). The external proposal
covers the tokenizer change only.

## Scope and origin

- Recorded 2026-12-23 for 1.30.17, based on `5af24141` with local changes.
- [Source](../../../src/v1/libs/math/TinySimpleDice.mjs) — `TinySimpleDice.parseString`
  and `TinySimpleDice.applyModifiers`, including the local `matchTokens` helper.
- The private report attributed to F1Security Team HLML (@HLMLSAMDO) proposed the tokenizer change.
  The agent implemented the same expression independently and checked it against the full
  proposal. The agent also changed the related parser expression. The external tests
  concerned the reporter's own patch.

- Candidate identified on 2026-12-29 by the staged source blob
  `a673cb29068ea9f09e48d04aa2dc50bf2f0e80d5`. This identifies the file for review.

## Before editing

Follow the [permission procedure](../human/README.md#before-writing) for both choice
matchers and the choice group regressions in `test/libs/TinyMath.mjs`.
Ask before changing either matcher, even while review is pending.

Warn the maintainer that ambiguous matching can block synchronous callers even when
evaluation eventually rejects the input. Review both expressions together.

- Consume one non-parenthesis character before looking for the first eligible separator.
  A leading pipe can occupy that first position. Keep at least one character after the separator.
- Preserve additional alternatives, whitespace, empty-option filtering and the error for
  all-empty choices. Keep the original choice group as a single token in the step history.
- Avoid overlapping whitespace repetitions and repeated searches for alternate separators.
  Check malformed groups as well as successful rolls.

## Technical evidence

### Verification

On Node.js 24.17.0, the original modifier call took about 3.42 seconds in the reported
2,000-tab case. The corrected call rejected it in under 1 ms locally. These measurements
depend on the machine. The old and new expressions agreed on 488,281 strings of length
zero through eight over parentheses, a pipe, a tab and the digit one.

Run `npm run build`, then `npm run test:mjs:math` and `npm test`. The
[runtime suite](../../libs/TinyMath.mjs) checks malformed groups, empty options and
original tokens. The [consumer fixture](../../types/TinySimpleDice.mts) checks types.
All three commands passed for the correction. The first sandboxed full run encountered
Git subprocess restrictions and passed on retry outside the sandbox. ESM, CommonJS
and the standalone bundle were checked in Node. Browser engines and the report's HTTP
demonstration were not tested.

### 2026-12-29 — Agent verification of the expanded regression suite

After rebuilding on Node.js 24.17.0, `npm run test:mjs:math` passed all 98 dice
checks for source blob `a673cb29` and test blob `35fcf8f4`. Each module format
ran 100 warm-up pairs and two measurements per input at each reported size.
The parser preserved both input fields and evaluation rejected invalid characters.
The separate parser regression with 12,000 separators also passed.

| 3,000 characters of padding | Tabs (ms)   | Digit control (ms) |
| --------------------------- | ----------- | ------------------ |
| CommonJS                    | 0.05 / 0.05 | 0.08 / 0.07        |
| ESM                         | 0.09 / 0.09 | 0.12 / 0.08        |

The CommonJS timer fired 0.69 ms late for tabs and 0.60 ms late for the control.
This offline check measures event loop delay against a 300 ms timer. It does not
exercise HTTP. The 500 ms limit for each call and for timer lateness is a local
regression threshold. Timings vary by host.

## Human decision history

- 2026-12-23 — **Pending** for both methods. Record the reviewed revision and decision
  following the [human review register](../human/README.md).
- 2026-12-29 — **Approved** by Yasmin Seidel (JasminDreasond), repository maintainer,
  through explicit confirmation in the review conversation. The maintainer authorized
  recording approval of both the `applyModifiers` tokenizer correction and the additional
  `parseString` choice matcher change in source blob
  `a673cb29068ea9f09e48d04aa2dc50bf2f0e80d5` with regression suite blob
  `35fcf8f457a937593e335386d6be0c4a2af6e38b`. Reopen review if the protected code changes.

## Optional dice count limit

**Implementation approved by the maintainer on 2026-12-29.** On 2026-12-29 the maintainer accepted the
optional suggestion from F1Security Team HLML (@HLMLSAMDO) to address unrestricted
dice counts. The agent implemented `maxDiceCount` separately from the approved
choice matchers. The earlier approval covers only those matchers.

### Protected behavior

Follow the [permission procedure](../human/README.md#before-writing) before changing
`DiceCountOptions`, `createDiceCounter`, any enforcement site or its regression tests.
A short expression can request enough dice to exhaust CPU or memory.

- Keep the limit disabled by default. Accept non-negative safe integers, including zero.
- Count implicit dice and share one counter across groups per call. In `parseString`,
  count only the selected alternative. Keep `tokenizeValues` forwarding the option.
- In `replaceValues`, `parseString` and `applyModifiers`, reject excess counts with
  `RangeError` before expanding the offending group.

### Verification and decision history

Rebuild with `npm run build`, run `npm run test:mjs:math` and `npm test`.
Check the [runtime regressions](../../libs/TinyMath.mjs) and
[consumer types](../../types/TinySimpleDice.mts) for default behavior, exact limits,
cumulative overflow and invalid options.

- 2026-12-29 — **Pending** for source blob `8d861bb444fcc2f054097ff6dab02a88a9fd8c66` and test blob `64806ffad103d6e7334cc99ce034f93bb060ca8d`.
- 2026-12-29 — **Approved** by Yasmin Seidel (JasminDreasond), repository maintainer,
  after reviewing the implementation and explicitly confirming approval in this conversation.
  The decision covers `createDiceCounter` and `maxDiceCount` enforcement in `parseString`,
  `applyModifiers`, `replaceValues` and `tokenizeValues` for source blob
  `8d861bb444fcc2f054097ff6dab02a88a9fd8c66` with test blob
  `64806ffad103d6e7334cc99ce034f93bb060ca8d`.
