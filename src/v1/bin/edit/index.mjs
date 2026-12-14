import { readSource, writeFileAtomic } from './io.mjs';
import { applyOperations } from './ops.mjs';
export * from './ops.mjs';
export * from './io.mjs';
export * from './patch.mjs';
export * from './text.mjs';
export * from './transforms.mjs';
export * from './history.mjs';
export * from './validate.mjs';
export { readConfig, CONFIG_NAME } from './config.mjs';
export { findUp, findGitRoot, parseIgnore, createMatcher, loadIgnore } from './ignore.mjs';
export { createSandbox, resolveRoot, realpathLoose, isInside } from './sandbox.mjs';

/**
 * @typedef {Object} EditOptions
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
  const original = readSource(file, { encoding });
  const result = applyOperations(original, operations);
  const changed = result.source !== original;
  const written = changed && write === true;
  const saved = written ? writeFileAtomic(file, result.source, { encoding, backup }) : null;
  return { ...result, changed, written, backup: saved?.backup ?? null };
}
export default edit;
