# TinyFS and OPFS

**Critical data loss reproduced in Chromium.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [shared baseline](FunctionalAudit.md) and [contract](../../../docs/v1/libs/fs/TinyFS.md).

## Registered checks

`npm run test:mjs -- fs` passed 30/30 in the [memory-backed suite](../../libs/fs.mjs). Helpers accounted for 20 checks and OPFS for 10. Recorded functions were path 11/12, encoding 7/7, error 3/7, stats 3/35, core 17/40, handle 0/12, OPFS 18/20 and StorageBucket 0/9. Constants had no function records.

## Independent browser checks

Start each file case with a fresh disposable [OPFS](../../../src/v1/libs/fs/plugins/OPFS/index.mjs) instance and `await fs.writeFile('/a', 'x')`. Read text with `{ encoding: 'utf8' }`.

| Call                                             | Expected                             | Observed                             | Action                                                                         |
| ------------------------------------------------ | ------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------ |
| `await fs.rename('/a','/a')`                     | Preserve x                           | Resolved, then exists returned false | Compare canonical paths after checking the source. Skip self-copy and deletion |
| `await fs.rmdir('/a')`                           | Reject a regular file and preserve x | Resolved and removed the file        | Require a directory before delegating to rm                                    |
| `await (await fs.open('/a','a')).writeFile('y')` | xy under append semantics            | y                                    | Carry append mode through handle writes                                        |
| `await fs.exists('/missing/a')`                  | false                                | ENOENT                               | Treat missing ancestors like absent leaves                                     |
| `await fs.rm('/missing/a',{force:true})`         | Resolve                              | ENOENT                               | Cover parent resolution with the force check                                   |

The [backend rename](../../../src/v1/libs/fs/plugins/OPFS/index.mjs#L315) always removes the source after copying. Its directory branch also creates the destination before walking the source. Reject moves into descendants before creating anything. This recursion risk comes from inspection and was deliberately left unexecuted.

The [core](../../../src/v1/libs/fs/index.mjs) checks existence on open. A [handle](../../../src/v1/libs/fs/handle.mjs) opened with `r` still wrote y. The guide promises only an existence check for r. Clarify whether read-only enforcement is intended. CommonJS `hexToBytes('zz')` returned one zero byte. Define invalid hex behavior and reject malformed pairs if strict decoding is intended.

The [bucket adapter](../../../src/v1/libs/fs/plugins/OPFS/StorageBucket.mjs) wrote and read x and listed `tiny-fs`. No quota, expiry, cross-session persistence, concurrent writers or interrupted copies were tested. The guide already records stale metadata, recursive entry kinds, orphan records and limited copy flags. These remain separate from the new reproductions.
