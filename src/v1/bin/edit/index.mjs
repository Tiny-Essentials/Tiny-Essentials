/**
 * Expose file edits, project comments, task lists and attachments to JavaScript callers.
 * @fileoverview Public API of `tiny-essentials/bin/edit`.
 */
import { observe, binEvents } from '../BinEvents.mjs';

/**
 * EventEmitter for edit plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.edit;
import { readSource, writeFileAtomic } from './io.mjs';
import { applyOperations } from './ops.mjs';
export * from './ops.mjs';
export * from './io.mjs';
export * from './patch.mjs';
export * from './text.mjs';
export * from './transforms.mjs';
export * from './history.mjs';
export { comments, tasks, attachments } from './collections.mjs';
/**
 * Control how a collection reads and saves records.
 * @typedef {import('./collections.mjs').CollectionOptions} CollectionOptions - Directory, author, path guard and write policy.
 */
/**
 * A project note stored as a single JSON document.
 * @typedef {import('./collections.mjs').Comment} Comment - Comment text and its original attribution.
 */
/**
 * A checklist stored independently of other lists.
 * @typedef {import('./collections.mjs').TaskList} TaskList - List metadata, title, description and ordered items.
 */
/**
 * One entry in a checklist.
 * @typedef {import('./collections.mjs').TaskItem} TaskItem - Stable item ID, editable text and completion state.
 */
export * from './validate.mjs';
export { readConfig, CONFIG_NAME } from './config.mjs';
export { findUp, findGitRoot, parseIgnore, createMatcher, loadIgnore } from './ignore.mjs';
export { createSandbox, resolveRoot, realpathLoose, isInside } from './sandbox.mjs';

/**
 * Control how an edit reaches disk.
 * @typedef {Object} EditOptions - Write mode, encoding and backup policy.
 * @property {boolean} [write] Atomically write changed text after all operations succeed.
 * @property {string} [encoding] File encoding.
 * @property {boolean|string} [backup] Create a backup before writing.
 */

/**
 * Applies a sequence of text operations to one explicit file, in memory by default.
 * @param {string} file Source path.
 * @param {Parameters<typeof applyOperations>[1]} operations Ordered edits.
 * @param {EditOptions} [options] - Configuration for `edit`.
 * @returns {{source:string,applied:number,changed:boolean,written:boolean,backup:string|null}} - Summary of the selected edits.
 * @since — v1.30.9
 */
export function edit(file, operations, { write = false, encoding, backup } = {}) {
  return observe('edit', 'edit', Array.from(arguments), () => {
    const original = readSource(file, { encoding });
    const result = applyOperations(original, operations);
    const changed = result.source !== original;
    const written = changed && write === true;
    const saved = written ? writeFileAtomic(file, result.source, { encoding, backup }) : null;
    return { ...result, changed, written, backup: saved?.backup ?? null };
  });
}
export default edit;
export { default as TinyCoder } from '../../coder/TinyCoder.mjs';
