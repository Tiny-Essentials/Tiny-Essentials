/**
 * @fileoverview Node.js entry point for persistent coding conversations.
 * The host supplies a model adapter and decides which workspace tools may run.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import * as util from 'node:util';
import { realpathLoose } from '../bin/edit/sandbox.mjs';
import { openStore } from './storage/store.mjs';
import { workspaceRecords } from './storage/records.mjs';
import { execute } from './tools/execute.mjs';

/**
 * One workspace operation and its arguments.
 * @typedef {import('./tools/calls.mjs').ToolCall} ToolCall
 */
/**
 * A saved speaker message or tool result.
 * @typedef {import('./types.mjs').Message} Message
 */
/**
 * Full transcript and revision metadata.
 * @typedef {import('./types.mjs').Conversation} Conversation
 */
/**
 * Workspace and local storage paths.
 * @typedef {import('./types.mjs').ChatOptions} ChatOptions
 */
/**
 * Summary and messages sent to a provider.
 * @typedef {import('./types.mjs').Context} Context
 */
/**
 * Adapter that updates the accumulated summary.
 * @typedef {import('./types.mjs').Summarizer} Summarizer
 */
/**
 * Manual compaction policy.
 * @typedef {import('./types.mjs').CompactOptions} CompactOptions
 */
/**
 * Per-step streaming and cancellation hooks.
 * @typedef {import('./types.mjs').ModelControls} ModelControls
 */
/**
 * Provider adapter for one agent step.
 * @typedef {import('./types.mjs').Model} Model
 */
/**
 * Approval, compaction and execution limits.
 * @typedef {import('./types.mjs').RunOptions} RunOptions
 */

/**
 * Validate text while preserving whitespace in the stored value.
 * @param {string} value Candidate path, title, ID or message.
 * @returns {string} Original nonblank text.
 * @throws {TypeError} If the value is blank or is not a string.
 */
function required(value) {
  if (Object.prototype.toString.call(value) !== '[object String]' || !value.trim())
    throw new TypeError('Expected nonempty text');
  return value;
}

/**
 * Validate a message count, model step limit or character threshold.
 * @param {number} value Requested limit.
 * @returns {number} Positive safe integer.
 * @throws {RangeError} If the value cannot be used as a positive integer limit.
 */
function positive(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Expected positive integer');
  return value;
}

/**
 * Build a detached model input while keeping system instructions in their original order.
 * @param {Conversation} chat Full transcript and summary boundary.
 * @returns {Context} Summary, system messages and uncompressed messages.
 */
function active(chat) {
  return structuredClone({
    summary: chat.summary,
    messages: chat.messages.filter(
      (message, index) => index >= chat.through || message.role === 'system',
    ),
  });
}

/**
 * Persistent, provider-independent coding conversations for Node.js.
 *
 * Each instance reads one environment file and opens storage on first use.
 * Await pending operations before closing the instance.
 * @example
 * import TinyCoder from 'tiny-essentials/coder/TinyCoder';
 * const chat = new TinyCoder('./.env.coder');
 * try {
 *   const { id } = await chat.create('Review');
 *   await chat.append(id, 'system', 'Explain changes concisely.');
 *   const reply = await chat.run(id, 'Hello', async () => 'Ready.');
 *   console.log(reply.content);
 * } finally {
 *   await chat.close();
 * }
 * @since — v1.30.16
 */
class TinyCoder {
  /** Canonical environment file path excluded from tool access. */
  #file;
  /** Canonical workspace root for tool requests. */
  #root;
  /** Resolved private chat directory. */
  #folder;
  /** Settings parsed from the explicitly selected file. */
  #env;
  /**
   * Shared lazy connection.
   * @type {Promise<import('./storage/store.mjs').Store>}
   */
  #connection;
  /** Whether this instance rejects further operations. */
  #closed = false;
  /**
   * Conversation IDs with a mutation in progress.
   * @type {Set<string>}
   */
  #busy = new Set();

  /**
   * Select an existing environment file and optional workspace paths.
   * @param {string} envFile Required environment path.
   * @param {ChatOptions} [options] Paths relative to the environment file and workspace respectively.
   * @throws {Error} If the file or workspace cannot be resolved, dotenv parsing is unavailable, or the storage mode is unknown.
   */
  constructor(envFile, options = {}) {
    this.#file = realpathSync(required(envFile));
    if (!statSync(this.#file).isFile()) throw new Error('Expected environment file');
    if (!util.parseEnv) throw new Error('TinyCoder requires Node.js with util.parseEnv');
    this.#env = util.parseEnv(readFileSync(this.#file, 'utf8'));
    if (!['files', 'sqlite', 'pg'].includes(this.#env.TINY_CODER_STORAGE ?? 'files'))
      throw new Error('Unknown TINY_CODER_STORAGE');
    this.#root = realpathSync(resolve(dirname(this.#file), options.root ?? '.'));
    this.#folder = realpathLoose(
      resolve(this.#root, options.dir ?? this.#env.TINY_CODER_DIR ?? '.tiny-coder'),
    );
  }

  /**
   * Open the configured backend once.
   * @returns {Promise<import('./storage/store.mjs').Store>} Shared connection for this instance.
   * @throws {Error} If close has already been called.
   * @since — v1.30.16
   */
  #store() {
    if (this.#closed) throw new Error('TinyCoder is closed');
    return (this.#connection ??= openStore(this.#env, this.#folder));
  }

  /**
   * Commit the next transcript revision.
   * @param {Conversation} chat Mutable working copy with the expected revision.
   * @returns {Promise<Conversation>} The same copy with updated time and revision.
   * @throws {Error} If another writer has changed the saved revision.
   * @since — v1.30.16
   */
  async #save(chat) {
    chat.updatedAt = new Date().toISOString();
    await (await this.#store()).save(chat);
    chat.revision++;
    return chat;
  }

  /**
   * Reject overlapping mutations of the same conversation on this instance.
   * @template T
   * @param {string} id Conversation UUID.
   * @param {(chat:Conversation)=>Promise<T>} action Operation on the latest saved snapshot.
   * @returns {Promise<T>} Operation result after releasing the busy flag.
   * @since — v1.30.16
   */
  async #change(id, action) {
    if (this.#busy.has(id)) throw new Error('Conversation busy');
    this.#busy.add(id);
    try {
      return await action(await this.get(id));
    } finally {
      this.#busy.delete(id);
    }
  }

  /**
   * Persist one completed step.
   * @param {Conversation} chat Working transcript.
   * @param {Message['role']} role Source of the message.
   * @param {string} content Nonempty text or serialized tool result.
   * @param {ToolCall} [call] Arguments for tool messages only.
   * @returns {Promise<Message>} Message after the transcript is saved.
   * @since — v1.30.16
   */
  async #push(chat, role, content, call = undefined) {
    const message = {
      id: globalThis.crypto.randomUUID(),
      role,
      content: required(content),
      createdAt: new Date().toISOString(),
      ...(call ? { call } : {}),
    };
    chat.messages.push(message);
    await this.#save(chat);
    return message;
  }

  /**
   * Create a conversation.
   * @param {string} [title='New conversation'] Nonempty display title.
   * @returns {Promise<Conversation>} Initial snapshot.
   * @since — v1.30.16
   */
  async create(title = 'New conversation') {
    const now = new Date().toISOString();
    return this.#save({
      id: globalThis.crypto.randomUUID(),
      title: required(title),
      createdAt: now,
      updatedAt: now,
      revision: 0,
      messages: [],
      summary: '',
      through: 0,
    });
  }

  /**
   * List conversations by most recent activity.
   * @returns {Promise<Omit<Conversation,'messages'|'summary'>[]>} Conversation metadata without messages or summary, newest update first.
   * @since — v1.30.16
   */
  async list() {
    return (await (await this.#store()).list())
      .map(({ messages, summary, ...header }) => header)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /**
   * Read the full transcript including compacted messages.
   * @param {string} id Conversation ID.
   * @returns {Promise<Conversation>} Detached snapshot.
   * @throws {Error} If the ID is invalid, missing or inconsistent with the stored record.
   * @since — v1.30.16
   */
  async get(id) {
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(required(id)))
      throw new Error('Invalid conversation ID');
    const chat = await (await this.#store()).get(id);
    if (chat.id !== id) throw new Error('Invalid transcript');
    return chat;
  }

  /**
   * Start a branch from the original messages, without replaying tools.
   * @param {string} id Conversation ID.
   * @param {string} [messageId] Last included message. Defaults to the latest.
   * @returns {Promise<Conversation>} Independent transcript.
   * @throws {Error} If the supplied message ID is absent from the source.
   * @since — v1.30.16
   */
  async fork(id, messageId) {
    const source = await this.get(id);
    const end =
      messageId === undefined
        ? source.messages.length
        : source.messages.findIndex((message) => message.id === messageId) + 1;
    if (messageId !== undefined && !end) throw new Error('Unknown message');
    return this.#save({
      ...source,
      id: globalThis.crypto.randomUUID(),
      revision: 0,
      createdAt: new Date().toISOString(),
      summary: '',
      through: 0,
      messages: source.messages.slice(0, end),
    });
  }

  /**
   * Rename a conversation.
   * @param {string} id Conversation ID.
   * @param {string} title New title.
   * @returns {Promise<Conversation>} Updated snapshot.
   * @since — v1.30.16
   */
  async rename(id, title) {
    return this.#change(id, (chat) => {
      chat.title = required(title);
      return this.#save(chat);
    });
  }

  /**
   * Delete the transcript. Shared workspace records and edited files remain intact.
   * @param {string} id Conversation ID.
   * @returns {Promise<void>} Resolves after removal.
   * @since — v1.30.16
   */
  async remove(id) {
    await this.#change(id, async (chat) => (await this.#store()).remove(chat));
  }

  /**
   * Append a trusted application message.
   * @param {string} id Conversation ID.
   * @param {'user'|'system'|'assistant'} role Speaker.
   * @param {string} content Message body.
   * @returns {Promise<Message>} Saved message.
   * @since — v1.30.16
   */
  async append(id, role, content) {
    if (!['user', 'system', 'assistant'].includes(role)) throw new Error('Invalid role');
    return this.#change(id, (chat) => this.#push(chat, role, content));
  }

  /**
   * Build the current model input.
   * @param {string} id Conversation ID.
   * @returns {Promise<Context>} Summary and recent messages.
   * @since — v1.30.16
   */
  async context(id) {
    return active(await this.get(id));
  }

  /**
   * Advance the summary boundary after successful summarization.
   * @param {Conversation} chat Working transcript.
   * @param {CompactOptions} options Summarizer, recent message count and signal.
   * @returns {Promise<Context>} Existing context if nothing qualifies, otherwise the saved summary and active messages.
   * @since — v1.30.16
   */
  async #compact(chat, { summarize, keep = 4, signal = undefined }) {
    const end = chat.messages.length - positive(keep);
    if (end > chat.through) {
      signal?.throwIfAborted();
      const messages = chat.messages
        .slice(chat.through, end)
        .filter((message) => message.role !== 'system');
      if (!messages.length) return active(chat);
      const summary = await summarize(structuredClone({ summary: chat.summary, messages }), signal);
      signal?.throwIfAborted();
      chat.summary = required(summary);
      chat.through = end;
      await this.#save(chat);
    }
    return active(chat);
  }

  /**
   * Summarize older messages while retaining the full transcript.
   * @param {string} id Conversation ID.
   * @param {CompactOptions} options Summary callback and recent message count.
   * @returns {Promise<Context>} Updated input.
   * @example
   * await chat.compact(id, { keep: 6, summarize: summarizeWithProvider });
   * @since — v1.30.16
   */
  async compact(id, options) {
    return this.#change(id, (chat) => this.#compact(chat, options));
  }

  /**
   * Record an approved operation alongside its result.
   * @param {Conversation} chat Working transcript.
   * @param {ToolCall} call Host request or approved model request.
   * @returns {Promise<Message>} Saved tool message with the JSON result.
   * @since — v1.30.16
   */
  async #tool(chat, call) {
    const records = workspaceRecords(await this.#store());
    const result = await execute(this.#root, this.#file, this.#folder, chat.id, call, records);
    await records?.flush();
    return this.#push(chat, 'tool', JSON.stringify(result), call);
  }

  /**
   * Execute a trusted host request and save the arguments and result.
   * This method bypasses the approval callback. Use run for model-generated requests.
   * Workspace changes can succeed before the transcript is saved.
   * @param {string} id Conversation ID.
   * @param {ToolCall} call Explicit operation.
   * @returns {Promise<Message>} Tool message.
   * @example
   * const result = await chat.tool(id, { name: 'read', file: 'README.md' });
   * const text = JSON.parse(result.content);
   * @since — v1.30.16
   */
  async tool(id, call) {
    const copy = structuredClone(call);
    return this.#change(id, (chat) => this.#tool(chat, copy));
  }

  /**
   * Run a bounded agent loop. Each successful step is saved independently.
   * @param {string} id Conversation ID.
   * @param {string} prompt User request.
   * @param {Model} model Provider adapter.
   * @param {RunOptions} [options] Approval, cancellation, streaming and compaction.
   * @returns {Promise<Message>} Final assistant reply.
   * @throws {Error} If the conversation is busy, a tool is denied, the provider fails,
   * the signal aborts or the model exhausts its step budget.
   * @example
   * await chat.run(id, 'Read the project guide', model, {
   *   approve: call => call.name === 'read' && call.file === 'README.md',
   *   maxSteps: 3,
   * });
   * @since — v1.30.16
   */
  async run(id, prompt, model, options = {}) {
    const { signal, approve, onChunk, compact } = options;
    const limit = positive(options.maxSteps ?? 8);
    if (compact) positive(compact.maxChars);
    return this.#change(id, async (chat) => {
      signal?.throwIfAborted();
      await this.#push(chat, 'user', prompt);
      for (let step = 0; step < limit; step++) {
        signal?.throwIfAborted();
        let context = active(chat);
        if (compact && JSON.stringify(context).length > compact.maxChars)
          context = await this.#compact(chat, { ...compact, signal });
        const reply = await model(context, {
          signal,
          emit: (chunk) => {
            signal?.throwIfAborted();
            onChunk?.(chunk);
          },
        });
        signal?.throwIfAborted();
        if (Object.prototype.toString.call(reply) === '[object String]')
          return this.#push(chat, 'assistant', /** @type {string} */ (reply));
        const call = /** @type {ToolCall} */ (structuredClone(reply));
        if ((await approve?.(structuredClone(call))) !== true) throw new Error('Tool denied');
        signal?.throwIfAborted();
        await this.#tool(chat, call);
      }
      throw new Error('Agent step limit reached');
    });
  }

  /**
   * Release storage resources. Await active operations before calling this method.
   * @returns {Promise<void>} Resolves when closed.
   * @throws {Error} If a conversation mutation is still in progress.
   * @since — v1.30.16
   */
  async close() {
    if (this.#busy.size) throw new Error('Conversation busy');
    if (this.#closed) return;
    this.#closed = true;
    if (this.#connection) await (await this.#connection).close();
  }
}

export default TinyCoder;
