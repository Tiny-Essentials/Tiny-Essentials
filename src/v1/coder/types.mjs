/**
 * @fileoverview Public conversation and provider contracts exposed through TinyCoder.
 * This module contains types only. Import the types from the TinyCoder entry point.
 */

/**
 * Workspace paths provided by the host. Only the environment file selects the backend.
 * @typedef {Object} ChatOptions
 * @property {string} [root] Existing workspace directory, relative to the environment file's directory by default.
 * @property {string} [dir] Local transcript or SQLite directory relative to the workspace. Overrides TINY_CODER_DIR, which defaults to .tiny-coder.
 */

/**
 * One persisted step. Streaming chunks are delivered separately.
 * @typedef {Object} Message
 * @property {string} id UUID retained when copying the message to a branch.
 * @property {'user'|'assistant'|'tool'|'system'} role Source of the message.
 * @property {string} content Text for speakers, or a JSON-encoded result for a tool.
 * @property {string} createdAt UTC timestamp in ISO 8601 format.
 * @property {import('./tools/calls.mjs').ToolCall} [call] Arguments that produced a tool result.
 */

/**
 * Detached transcript snapshot. Persist changes through TinyCoder methods.
 * @typedef {Object} Conversation
 * @property {string} id UUID used to load or change this conversation.
 * @property {string} title Nonempty display title.
 * @property {string} createdAt UTC creation time in ISO 8601 format.
 * @property {string} updatedAt UTC time of the last saved revision in ISO 8601 format.
 * @property {number} revision Starts at one and increments on each successful save.
 * @property {Message[]} messages Complete chronological history, including compacted messages.
 * @property {string} summary Accumulated summary, initially empty.
 * @property {number} through Exclusive end index of the summarized prefix. System messages remain active at any index.
 */

/**
 * Input passed to a provider. A summarizer receives only the newly covered messages.
 * @typedef {Object} Context
 * @property {string} summary Previous summary or an empty string before compaction.
 * @property {Message[]} messages For model calls, all system messages and the unsummarized suffix in chronological order.
 */

/**
 * Merge previously summarized information with the newly covered messages.
 * @callback Summarizer
 * @param {Context} context Previous summary and newly covered non-system messages.
 * @param {AbortSignal} [signal] Forward to the provider for cooperative cancellation.
 * @returns {Promise<string>} Nonempty replacement summary. Rejection preserves the last saved boundary.
 */

/**
 * Control which messages are summarized without deleting the original transcript.
 * @typedef {Object} CompactOptions
 * @property {Summarizer} summarize Called only when older non-system messages are available.
 * @property {number} [keep=4] Positive number of recent messages to retain verbatim.
 * @property {AbortSignal} [signal] Cancellation signal for manual compaction. Automatic compaction uses the run signal.
 */

/**
 * Per-step controls passed to the model adapter.
 * @typedef {Object} ModelControls
 * @property {AbortSignal} [signal] Signal supplied by the caller of run.
 * @property {(chunk:string)=>void} emit Forward a partial text chunk to onChunk. Return the complete reply separately.
 */

/**
 * Translate a conversation into one provider request.
 * @callback Model
 * @param {Context} context Detached snapshot of the current model input.
 * @param {ModelControls} controls Streaming and cancellation hooks.
 * @returns {Promise<string|import('./tools/calls.mjs').ToolCall>} Final nonempty reply or one tool request for host approval.
 */

/**
 * Trigger at most one compaction attempt before each model request.
 * @typedef {Object} CompactionThreshold
 * @property {number} maxChars Positive threshold measured by JSON.stringify(context).length in UTF-16 code units. The result may still exceed this threshold.
 */

/**
 * Host policy for a single run. Completed steps remain saved if a later step fails.
 * @typedef {Object} RunOptions
 * @property {(call:import('./tools/calls.mjs').ToolCall)=>boolean|Promise<boolean>} [approve] Review a copy of each request. Only an explicit true permits execution.
 * @property {AbortSignal} [signal] Forwarded to the model and automatic summarizer. Cancellation does not undo completed edits.
 * @property {(chunk:string)=>void} [onChunk] Receive text emitted by the adapter before the final reply is saved.
 * @property {number} [maxSteps=8] Positive limit on model calls, including the final reply.
 * @property {CompactOptions & CompactionThreshold} [compact] Enable automatic compaction before model calls.
 */
export {};
