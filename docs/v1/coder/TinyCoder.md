# TinyCoder

> 🏷️ **Since v1.30.16**

Build a Node.js coding assistant with your own model adapter. TinyCoder persists each completed step, asks your host before executing model requests and keeps the full transcript available for branching.

## Getting started

Use Node.js 20.12+ or 22+. Create an explicit environment file, for example `/project/.env.chat`.

```dotenv
TINY_CHAT_DIR=.local/conversations
TINY_CHAT_STORAGE=files
```

```js
import TinyCoder from 'tiny-essentials/coder/TinyCoder';
// Also available as a named import from tiny-essentials/bin/edit.

const chat = new TinyCoder('/project/.env.chat');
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

`new TinyCoder(envFile, {root,dir})` reads an existing file using Node's dotenv parser. Relative environment paths start at the process working directory. The workspace root defaults to the file's directory. A relative root starts there. The chat folder resolves from the workspace using `dir`, then `TINY_CHAT_DIR`, then `.tiny-chat`. Select storage exclusively in the file. The first operation opens the store.

| TINY_CHAT_STORAGE | Transcript storage                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| files (default)   | One JSON file per conversation, replaced atomically under a per-conversation lock.                                                                                                    |
| sqlite            | `chat.sqlite` in the chat folder. Use Node 22.13+ with built-in SQLite enabled.                                                                                                       |
| pg                | Set `TINY_CHAT_PG_URL=postgresql://user:password@localhost/app` in the same file. Install `pg` alongside tiny-essentials in the host application. Use a dedicated database or schema. |

SQL modes create a `tiny_chat` table and store one JSON transcript per row. Switching backends does not migrate data. All callers sharing a store can access its conversations. Restrict filesystem and database access and keep secrets out of version control. Messages and tool results are stored in plain text. SQL modes also store tool data in `tiny_chat_records`.

### Share tool data with the binaries

Run the commands from the chat workspace root with the same environment file. For SQLite, use the same resolved chat directory. The CLIs resolve `TINY_CHAT_DIR` relative to the environment file. Use an absolute path when the workspace and environment file live in different directories.

```sh
tiny-edit comments add "Review parser" --env .env.chat --json
tiny-edit history list --env .env.chat --json
tiny-verify-hash reference dist --env .env.chat --json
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
| read, attach                          | `file` to read as text or copy into the attachment collection.                                                         |
| edit                                  | `file`, `operations` and optional `write:true`. Preview by default. Writes record the conversation ID in edit history. |
| comment, task                         | `text` for a note or `title` for a new checklist.                                                                      |
| comments, tasks, attachments, history | List shared workspace records.                                                                                         |
| verifyHash                            | `reference` and `target` directories. Returns summary and file details.                                                |

Tool paths resolve under the workspace. The adapter uses the nearest `.tiny-edit.json` collection paths and sandbox deny patterns. Keep secrets outside tool directories. Review the full request and data exposure, including history and directory contents. Direct `tool` calls execute immediately. Model calls require an explicit true approval on every step. Denial, cancellation, provider errors and the step limit (default eight model calls) reject the run. Previously saved steps remain accessible.

Use a single writer per conversation. Concurrent mutations on one instance reject while busy. Revision checks prevent stale saves across instances. Workspace changes and chat saves are separate operations. Inspect history before retrying interrupted writes. A crashed file writer can leave a UUID.json.lock directory. Verify the writer has stopped before removing its stale lock.
