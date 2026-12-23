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
import ConversationEngine from './ConversationEngine.mjs';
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
class TinyCoder extends ConversationEngine {
  /**
   * Select an existing environment file and optional workspace paths.
   * @param {string} envFile Required environment path.
   * @param {ChatOptions} [options] Paths relative to the environment file and workspace respectively.
   * @throws {Error} If the file or workspace cannot be resolved, dotenv parsing is unavailable, or the storage mode is unknown.
   */
  constructor(envFile, options = {}) {
    if (!envFile?.trim()) throw new Error('Expected environment file');
    const file = realpathSync(envFile);
    if (!statSync(file).isFile()) throw new Error('Expected environment file');
    if (!util.parseEnv) throw new Error('TinyCoder requires Node.js with util.parseEnv');
    const env = util.parseEnv(readFileSync(file, 'utf8'));
    if (!['files', 'sqlite', 'pg'].includes(env.TINY_CODER_STORAGE ?? 'files'))
      throw new Error('Unknown TINY_CODER_STORAGE');
    const root = realpathSync(resolve(dirname(file), options.root ?? '.'));
    const folder = realpathLoose(resolve(root, options.dir ?? env.TINY_CODER_DIR ?? '.tiny-coder'));
    super(
      () => openStore(env, folder),
      async (store, id, call) => {
        const records = workspaceRecords(store);
        const result = await execute(root, file, folder, id, call, records);
        await records?.flush();
        return result;
      },
    );
  }
}
export default TinyCoder;
