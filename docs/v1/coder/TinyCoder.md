# TinyCoder

> 🏷️ **Since v1.30.16**

Build a Node.js or browser coding assistant with your own model adapter. TinyCoder persists each completed step, asks your host before executing model requests and keeps the full transcript available for branching.

## Getting started

Use Node.js 20.12+ or 22+. Create an explicit environment file, for example `/project/.env.coder`.

```dotenv
TINY_CODER_DIR=.local/conversations
TINY_CODER_STORAGE=files
```

```js
import TinyCoder from 'tiny-essentials/coder/TinyCoder';
// Also available as a named import from tiny-essentials/bin/edit.

const chat = new TinyCoder('/project/.env.coder');
try {
  const { id } = await chat.create('Inspect the README');
  await chat.append(id, 'system', 'Explain changes in plain English.');
  const answer = await chat.run(
    id,
    'Show the first heading',
    async ({ messages }) => {
      const last = messages.at(-1);
      if (last.role !== 'tool') return { name: 'read', file: 'README.md' };
      return JSON.parse(last.content).split('\n')[0];
    },
    { approve: (call) => call.name === 'read' && call.file === 'README.md' },
  );
  console.log(answer.content);
} finally {
  await chat.close();
}
```

The example uses a deterministic adapter. In a provider integration, translate the context into the provider's message format and return final text or one structured tool call per step. Pass the supplied AbortSignal to the provider and call `emit(chunk)` for streaming. Only the final returned text is stored.

## Configuration

`new TinyCoder(envFile, {root,dir})` reads an existing file using Node's dotenv parser. Relative environment paths start at the process working directory. The workspace root defaults to the file's directory. A relative root starts there. The chat folder resolves from the workspace using `dir`, then `TINY_CODER_DIR`, then `.tiny-coder`. Select storage exclusively in the file. The first operation opens the store.

| TINY_CODER_STORAGE | Transcript storage                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| files (default)    | One JSON file per conversation, replaced atomically under a per-conversation lock.                                                                                                                      |
| sqlite             | `tiny-coder.sqlite` in the chat folder. Use Node 22.13+ with built-in SQLite enabled.                                                                                                                   |
| pg                 | Set `TINY_CODER_PG_URL=postgresql://user:password@localhost/app` in the same file. Install `pg` alongside tiny-essentials in the host application. The selected PostgreSQL database must already exist. |

### Use an existing database

Set the following optional names in the same environment file for TinyCoder and both binaries.

| Setting                    | Default                                                                        | Purpose                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `TINY_CODER_DATABASE`      | `tiny-coder.sqlite` for SQLite, database in `TINY_CODER_PG_URL` for PostgreSQL | SQLite filename including its extension, or PostgreSQL database name overriding the URL path. |
| `TINY_CODER_TABLE`         | `tiny_coder`                                                                   | Conversation transcripts, one JSON document per row.                                          |
| `TINY_CODER_RECORDS_TABLE` | `tiny_coder_records`                                                           | Shared workspace records, attachment bytes and comparison reports.                            |

For an application that already uses `/srv/app/data/app.db`, select the directory and filename separately. Keep this directory outside the files the agent needs to edit. Workspace tools protect the entire data directory.

```dotenv
TINY_CODER_STORAGE=sqlite
TINY_CODER_DIR=/srv/app/data
TINY_CODER_DATABASE=app.db
TINY_CODER_TABLE=assistant_sessions
TINY_CODER_RECORDS_TABLE=assistant_records
```

For PostgreSQL, use the same table settings with the following connection settings. Omit `TINY_CODER_DATABASE` to use the database specified in the URL.

```dotenv
TINY_CODER_STORAGE=pg
TINY_CODER_PG_URL=postgresql://user:password@localhost/app
TINY_CODER_DATABASE=app
```

On first use, TinyCoder runs `CREATE TABLE IF NOT EXISTS` for both names. Choose unused names or tables with the matching TinyCoder schema. Existing application tables are left in place. Use distinct names, ignoring case, of up to 63 ASCII characters. Start with a letter or underscore and use letters, digits, underscores or hyphens afterward. Names are quoted. PostgreSQL preserves their case.

When upgrading, update the environment keys to the `TINY_CODER_` prefix and explicitly select the previous directory, database and table names to reuse saved data. Changing settings does not move or rename existing data. All callers sharing a store can access its conversations. Restrict access to the environment file, transcripts and workspace records.

### Share tool data with the binaries

Run the commands from the chat workspace root with the same environment file. For SQLite, use the same resolved chat directory. The CLIs resolve `TINY_CODER_DIR` relative to the environment file. Use an absolute path when the workspace and environment file live in different directories.

```sh
tiny-edit comments add "Review parser" --env .env.coder --json
tiny-edit history list --env .env.coder --json
tiny-verify-hash reference dist --env .env.coder --json
```

Each SQL row has a `scope` (JSON pair of record kind and absolute collection path or hash target), `id`, `revision`, JSON `body` and optional base64 `payload`. Kinds are `comments`, `tasks`, `attachments`, `history` and `verifyHash`. Attachment bytes stay in the same row as their metadata. Hash reports include a timestamp, ID, summary, files and, for chat requests, the conversation ID. Removing a conversation preserves these shared records. Protect the database as you would the original files and diffs.

Omit `--env` to use normal CLI filesystem behavior. Selecting `files` also preserves that behavior. Workspace edits still change the original files. SQL records and workspace changes are separate writes.

## API

All methods return promises. IDs come from saved records.

| Method                                          | Result                                                                                                                                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create(title?)`, `rename(id,title)`, `get(id)` | Conversation with timestamps, revision, messages, summary and compacted prefix length (`through`).                                                                                           |
| `list()`                                        | Headers in descending update order.                                                                                                                                                          |
| `append(id,role,content)`                       | Saved user, assistant or system message.                                                                                                                                                     |
| `fork(id,messageId?)`                           | Independent copy up to and including the selected message, or all messages. Resets compaction. No tool replay or workspace rollback.                                                         |
| `context(id)`                                   | Summary and active messages, including all system messages.                                                                                                                                  |
| `compact(id,{summarize,keep,signal})`           | Updated context. The async summarizer receives the previous summary, newly covered non-system messages and an optional signal as its second argument. Keeps four recent messages by default. |
| `tool(id,call)`                                 | Trusted host operation. Saves the call and JSON-encoded result as a tool message.                                                                                                            |
| `run(id,prompt,model,options?)`                 | Final assistant message. Model receives context and `{signal,emit}`.                                                                                                                         |
| `remove(id)`, `close()`                         | Delete a transcript or release the instance after awaiting all work.                                                                                                                         |

```js
await chat.run(id, prompt, model, {
  signal: controller.signal,
  maxSteps: 6,
  onChunk: (text) => process.stdout.write(text),
  approve: async (call) => review(call),
  compact: {
    maxChars: 24000,
    keep: 6,
    summarize: async ({ summary, messages }, signal) =>
      summarizeWithProvider(summary, messages, signal),
  },
});
```

The optional character threshold measures serialized context before each model call. It triggers one compaction attempt and cannot guarantee a provider token limit. Keep summaries factual and preserve outstanding tasks. A rejected or empty summary leaves the previous context intact.

## Workspace tools

Supply a `name` and the fields below. See [tiny-edit](../bin/Edit.md) for edit operations and [verifyHash](../bin/VerifyHash.md) for comparison results.

| Name                                  | Input and behavior                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| jsdoc                                 | `file` to inspect JSDoc blocks.                                                                                        |
| read, attach                          | `file` to read as text or copy into the attachment collection.                                                         |
| edit                                  | `file`, `operations` and optional `write:true`. Preview by default. Writes record the conversation ID in edit history. |
| comment, task                         | `text` for a note or `title` for a new checklist.                                                                      |
| comments, tasks, attachments, history | List shared workspace records.                                                                                         |
| verifyHash                            | `reference` and `target` directories. Returns summary and file details.                                                |

Tool paths resolve under the workspace. The adapter uses the nearest `.tiny-edit.json` collection paths and sandbox deny patterns. Keep secrets outside tool directories. Review the full request and data exposure, including history and directory contents. Direct `tool` calls execute immediately. Model calls require an explicit true approval on every step. Denial, cancellation, provider errors and the step limit (default eight model calls) reject the run. Previously saved steps remain accessible.

Use a single writer per conversation. Concurrent mutations on one instance reject while busy. Revision checks prevent stale saves across instances. Workspace changes and chat saves are separate operations. Inspect history before retrying interrupted writes. A crashed file writer can leave a UUID.json.lock directory. Verify the writer has stopped before removing its stale lock.

## Local command

Use Node.js 20.12+ or 22+ and an existing environment file. The CLI runs locally without a model.
Put `--prompt` first to send agent guidance to stderr alongside the command. Read stdout as JSON
on success. Exit 2 indicates a usage or execution error.

```bash
tiny-coder --prompt --env .env.coder list
tiny-coder --env .env.coder create "Review sum"
# Set id to the UUID returned by create or list.
tiny-coder --env .env.coder jsdoc "$id" src/math.ts
tiny-coder --env .env.coder read "$id" src/math.ts
tiny-coder --env .env.coder show "$id"
```

Both `jsdoc` and `read` append a tool message to the selected conversation. Its `content`
contains JSON for the parsed blocks or the file text. Check the file for secrets before capturing
it. Use `tiny-essentials/bin/coder` for the Node constructor and CLI event channel.

## Browser workspace

Use a secure context such as localhost. Supply a dedicated, symlink-free filesystem implementing
the TinyFSCore methods in `WorkspaceFS`. OPFS keeps data in the current origin. Scripts on that
origin can read it. Use an explicit UTF-8 settings file with unquoted `KEY=value` lines, without
credentials. Only file storage is supported. The private folder must be under the workspace.
The browser adapter protects that folder and the settings file and does not load Node configuration.

```js
import OPFS from 'tiny-essentials/libs/fs/plugins/OPFS';
import { openBrowserTools, prompts } from 'tiny-essentials/coder/Browser';

const root = await (
  await navigator.storage.getDirectory()
).getDirectoryHandle('review', {
  create: true,
});
const fs = new OPFS({ root });
if (!(await fs.exists('.env'))) await fs.writeFile('.env', 'TINY_CODER_STORAGE=files');
if (!(await fs.exists('math.ts')))
  await fs.writeFile('math.ts', '/** Sum. */\nexport function sum(a:number,b:number){return a+b}');
const tools = await openBrowserTools(fs, '.env');
const { coder } = tools;
try {
  const { id } = await coder.create('Review sum');
  await coder.append(id, 'system', prompts.coder);
  console.log(await coder.tool(id, { name: 'jsdoc', file: 'math.ts' }));
  const ops = [{ op: 'replace', pattern: 'a+b', replacement: 'a + b', literal: true, expect: 1 }];
  console.log((await tools.edit('math.ts', ops)).diff);
  const preview = await tools.describe('math.ts', 'sum', 'Add two numbers.', {
    tags: [{ op: 'set', tag: 'param', name: 'a', description: 'First term.' }],
  });
  console.log(preview.diff);
} finally {
  await coder.close();
}
```

Use `read(file)` for UTF-8 text and `jsdoc(file)` for blocks and declarations. After review,
repeat `edit` or `describe` with `write: true` in its options, keeping any `tags` operations. Refresh the source after each
write. The module also exports pure `operations`, JSDoc `writer` helpers, and `prompts.edit`,
`prompts.jsdoc` and `prompts.coder`. Browser conversations support `read`, `jsdoc` and `edit`
tool calls. Use the Node API for SQL, collections, separate edit history and hash comparisons.
Use `run` with a host model and per-call approval for untrusted requests. Only call `tool`
directly for trusted operations.
