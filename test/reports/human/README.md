# Human review register

Check the source path and symbols before editing. Each linked report explains the risk,
the checks to run and the scope of any human decision. A pending entry still warrants care.

| Source                                                             | Sensitive code                                                     | Human review | Report                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------ | ----------------------------------------------------------------- |
| [TinySimpleDice.mjs](../../../src/v1/libs/math/TinySimpleDice.mjs) | `parseString` and `applyModifiers` (`matchTokens`) choice matching | Approved     | [1.30.17](../1.30.17/TinySimpleDice.md)                           |
| [TinySimpleDice.mjs](../../../src/v1/libs/math/TinySimpleDice.mjs) | `createDiceCounter` and `maxDiceCount` enforcement                 | Approved     | [1.30.17](../1.30.17/TinySimpleDice.md#optional-dice-count-limit) |

## Before writing

1. Read the linked report and compare the proposed change with its protected scope.
   Include changes through shared helpers, regression tests, moves, generated edits
   and formatters. Keep unrelated edits in the same file outside the protected diff.
   If scope or authorship is unclear, ask before touching the disputed lines.
2. Show the maintainer the current status, the exact lines or behavior at stake,
   the proposed change, the regression risk and the checks you will run. Ask for
   permission to make that change and wait. An existing explicit authorization
   for that scope suffices. Ask again if the scope expands. Silence, a report,
   a prior review decision and passing tests cannot grant permission.
3. Until authorized, keep the affected work intact, including local edits and the
   Git index. Avoid bulk commands that would rewrite it. Continue independent work.
   After editing, inspect both staged and unstaged diffs and run the report's checks.

Example request for a future change to the dice parser:

> The choice matcher is Pending. Changing separator handling could block the event
> loop or split the original token. May I change only the separator scan in
> `parseString` and add a regression case? I will rebuild, run the math suite
> and run the full suite. I will leave `applyModifiers` unchanged.

## Recording a correction

1. Create an English report under `test/reports/<version>/<Module>.md` using the
   [template](./template.md). Append a section if the module already has a report.
   Keep private correspondence, personal addresses and unpublished exploit details out of Git.
2. Add a row above and a short `Human review:` comment near each sensitive block.
   Identify protected symbols, relevant tests and any expert-authored passages.
   Record a commit, source blob or precise diff so reviewers can identify the candidate.
3. Keep technical evidence separate from human decisions. Agents may append dated
   observations and test results to the evidence section without rewriting earlier
   entries. Start each changed candidate as **Pending** and update its register row.
   Keep earlier decisions attached to the revision and scope they covered.
4. Preserve human entries verbatim. Only append a decision on the maintainer's
   explicit instruction, using the supplied wording or an authorized reference.
   Record the date, reviewer, scope, revision and outcome (**Approved** or
   **Changes requested**). Append corrections separately. Mirror the decision in
   the register only for the matching candidate. If records disagree, ask the
   maintainer to resolve the discrepancy before relying on an approval.
