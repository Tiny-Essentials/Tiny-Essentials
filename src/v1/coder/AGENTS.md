# TinyCoder maintenance guide

## Purpose and scope

Reserve `src/v1/coder/` for the JavaScript classes and internal modules that implement
TinyCoder. This API extends `tiny-edit` so developers can build coding agent platforms
inspired by Roo Code. Keep the API reusable across applications and model providers.
The host supplies the model adapter and user interface. Keep UI code, executable entry
points, generated data and credentials outside this directory.

The bin TypeScript project compiles this Node.js ESM API alongside `tiny-edit` and
`verifyHash`. Preserve both public imports, the default class from
`tiny-essentials/coder/TinyCoder` and the named `TinyCoder` export from
`tiny-essentials/bin/edit`.

## Directory layout

| Path                     | Responsibility                                                                 |
| ------------------------ | ------------------------------------------------------------------------------ |
| `TinyCoder.mjs`          | Node.js setup, workspace adapter and public type aliases.                      |
| `ConversationEngine.mjs` | Shared conversation lifecycle, model loop and approval checks.                 |
| `Browser.mjs`            | Browser entry point for TinyFSCore-backed editing, JSDoc and JSON transcripts. |
| `types.mjs`              | JSDoc contracts for messages, transcripts, callbacks and options.              |
| `tools/calls.mjs`        | Tool request types discriminated by the `name` field.                          |
| `tools/execute.mjs`      | Workspace path checks and dispatch to tiny-edit and verifyHash.                |
| `storage/store.mjs`      | JSON and SQL transcript persistence, revisions and schema setup.               |
| `storage/records.mjs`    | SQL workspace collections, attachments, reports and CLI connection lifetime.   |

Keep type-only modules free of runtime dependencies. Expose consumer types through
`TinyCoder.mjs` and check their emitted declarations when changing JSDoc. The binaries
import the shared workspace adapter directly so they can run without opening a chat.

Keep the browser import graph free of Node built-ins. Use a host-provided filesystem and
the shared conversation engine. Test the page at `/coder/TinyCoder/`. The local CLI lives
in `src/v1/bin/coder.mjs` and uses the Node constructor. Keep `--prompt` on stderr.

## Initialization and storage

- Require an explicit path to an existing, readable environment file at construction
  with `new TinyCoder(envFile, options)`. Reject missing or invalid paths. Never discover
  an environment file automatically or substitute `process.env` for the selected file.
- Resolve the workspace root from `options.root` relative to the environment file's
  directory. Default to that directory. Follow the configurable folder convention of
  `tiny-edit` for all local chat data. Resolve relative paths from the workspace root
  and use `options.dir`, then `TINY_CODER_DIR`, then `.tiny-coder` in order of precedence.
- Read the optional database selection and connection settings exclusively from the
  selected file. Never expose backend or connection overrides through constructor
  options, tool calls, model output or CLI flags. Reject unknown storage modes.

| `TINY_CODER_STORAGE` | Where conversations are saved                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| `files` or omitted   | One JSON transcript per conversation in the selected folder.                                        |
| `sqlite`             | The `tiny-coder.sqlite` database in the selected folder using `node:sqlite`.                        |
| `pg`                 | PostgreSQL using the host application's `pg` driver and `TINY_CODER_PG_URL` from the selected file. |

Use optional `TINY_CODER_DATABASE` for the SQLite filename or PostgreSQL database
name overriding the URL. Read `TINY_CODER_TABLE` and `TINY_CODER_RECORDS_TABLE`
for conversation and workspace tables, defaulting to `tiny_coder` and
`tiny_coder_records`. Validate and quote both identifiers before schema creation.
Use the same names for every query, including CLI writes. Preserve unrelated tables
in existing databases and never migrate data implicitly.

Keep messages, tool calls and results, summaries and conversation metadata together
in the chosen store. Preserve revision checks against stale writes and release database
resources on close. Share the selected database with `tiny-edit` and `tiny-verify-hash` when the
caller passes `--env <file>`. This flag selects the environment file only. Keep the
existing filesystem behavior when omitted or when the mode is `files`. Store notes,
task lists, attachment metadata and bytes, edit history and hash reports in
the selected records table in SQL modes. Keep edited project files on disk. Preserve dry runs,
sandbox checks, attachment links, command output and exit codes.

## Conversations and context

- Support creating, listing, reading, renaming, branching and deleting conversations.
  Branch from saved messages without replaying tools or changing workspace files.
- Persist completed steps so applications can resume a conversation after interruption.
  Preserve streaming, cancellation and bounded model calls in the agent loop.
- Support manual and automatic context compaction. Pass the prior summary and newly
  covered messages to the host's summarizer. Keep system instructions and recent
  messages in the active context. Preserve the full transcript for retrieval and
  branching. Advance the summary boundary only after successful summarization.

## Workspace tools

- Use the existing JavaScript APIs of `tiny-edit` directly for reading files, previewing
  and applying edits, recording and querying edit history, managing notes (comments),
  task lists and file attachments. Respect configured collection directories and
  workspace path restrictions. Associate written edits with their conversation.
- Call `verifyHash` directly to compare reference and target directories. Return the
  comparison summary and file details to the conversation.
- Require explicit host approval for every model-requested tool call. Reserve `tool()`
  for trusted host requests. Keep edits in preview mode unless `write: true` is explicit.
  Protect the selected environment file and private chat data from workspace tools.

## Cryptography

Use the Web Crypto API throughout TinyCoder. Generate conversation, branch and message
IDs with `globalThis.crypto.randomUUID()`. Do not import or require `node:crypto` in
this directory.
