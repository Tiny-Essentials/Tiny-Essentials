// Shared by the source CLIs, their compiled versions and the pre-build fork command.
import { EventEmitter } from 'node:events';
import { isPromise } from 'node:util/types';

/**
 * @typedef {'checkExports' | 'syncExports' | 'checkSince' | 'removeSince' | 'coder' | 'edit' | 'traceUsage' | 'browse' | 'verifyHash' | 'jsdoc' | 'fork'} Binary
 */

/**
 * @typedef {Readonly<{ binary: Binary, operation: string, args: readonly unknown[] }>} Invocation
 */

/**
 * Lifecycle events shared by all CLI and API operations.
 * @typedef {import('../jsdoc/EventEmitter.mjs').ICustomEventEmitter<{
 *   start: (context: Invocation) => void,
 *   progress: (context: Invocation, update: import('./shared/progress.mjs').ProgressUpdate) => void,
 *   complete: (context: Invocation, result: unknown) => void,
 *   failure: (context: Invocation, error: unknown) => void
 * }>} BinaryEmitter
 */

/**
 * Independent plugin channels, keyed by public API subpath.
 * @type {Readonly<Record<Binary, BinaryEmitter>>}
 * @since — v1.30.9
 */
export const binEvents = Object.freeze({
  checkExports: new EventEmitter(),
  syncExports: new EventEmitter(),
  checkSince: new EventEmitter(),
  removeSince: new EventEmitter(),
  coder: new EventEmitter(),
  edit: new EventEmitter(),
  traceUsage: new EventEmitter(),
  browse: new EventEmitter(),
  verifyHash: new EventEmitter(),
  jsdoc: new EventEmitter(),
  fork: new EventEmitter(),
});

/**
 * Preserve synchronous returns and report asynchronous results after settlement.
 * @template T
 * @param {Binary} binary
 * @param {string} operation
 * @param {unknown[]} args
 * @param {(context: Invocation) => T} execute
 * @returns {T}
 * @since — v1.30.9
 */
export function observe(binary, operation, args, execute) {
  const channel = binEvents[binary];
  const context = { binary, operation, args };
  /**
   * Emit the completion event and forward the resolved value.
   *
   * @param {unknown} result
   */
  const complete = (result) => {
    channel.emit('complete', context, result);
    return result;
  };
  /**
   * Emit the failure event and rethrow the original error.
   *
   * @param {unknown} error
   */
  const fail = (error) => {
    channel.emit('failure', context, error);
    throw error;
  };
  let result;
  try {
    channel.emit('start', context);
    result = execute(context);
  } catch (error) {
    return fail(error);
  }
  return /** @type {T} */ (isPromise(result) ? result.then(complete, fail) : complete(result));
}
