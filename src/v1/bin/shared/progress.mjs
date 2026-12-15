import TinyTimeRemaining from '../../libs/tools/TinyTimeRemaining.mjs';
import { binEvents } from '../BinEvents.mjs';

/**
 * @typedef {Readonly<{phase: 'check' | 'resolve' | 'preview' | 'remove', completed: number, total: number, percentage: number}>} ProgressUpdate
 */

/**
 * Share percentage changes across API listeners, reports and CLI output.
 * @param {import('../BinEvents.mjs').Invocation} context Active invocation.
 * @param {(update: ProgressUpdate) => void} [onProgress] Per-call listener.
 * @param {'silent' | 'terminal' | 'json'} [mode] CLI output format.
 * @since — v1.30.11
 */
export function createProgress(context, onProgress, mode = 'silent') {
  const labels = {
    check: 'Checking files',
    resolve: 'Resolving versions',
    preview: 'Previewing files',
    remove: 'Removing tags from files',
  };
  /** @type {ProgressUpdate[]} */
  const history = [];
  /** @type {TinyTimeRemaining | undefined} */
  let timer;
  let previous = '';

  function clear() {
    if (previous) process.stderr.write('\r' + ' '.repeat(previous.length) + '\r');
    previous = '';
  }

  /**
   * @param {ProgressUpdate['phase']} phase Phase name.
   * @param {number} done Completed items.
   * @param {number} total Items in this phase.
   */
  function update(phase, done, total) {
    const percent = total ? Math.floor((done * 100) / total) : 100;
    const last = history.at(-1);
    if (last?.phase !== phase || last.percentage !== percent) {
      const item = Object.freeze({ phase, completed: done, total, percentage: percent });
      history.push(item);
      binEvents[context.binary].emit('progress', context, item);
      onProgress?.(item);
      if (mode === 'json') {
        const prefix = last ? ',\n' : '{"progress":[\n';
        process.stdout.write(prefix + JSON.stringify(item));
      }
    }
    if (mode !== 'terminal' || !process.stderr.isTTY) return;
    if (total && last?.phase !== phase) timer = new TinyTimeRemaining(total);
    const remaining = total ? timer.update(done).format() : '00:00:00';
    const line = labels[phase] + ' ' + percent + '% | Time remaining: ' + remaining;
    if (line === previous) return;
    process.stderr.write('\r' + line + (done === total ? '\n' : ''));
    previous = done === total ? '' : line;
  }

  /** Close the streamed array and append the remaining report fields.
   * @param {object} fields Report fields excluding progress.
   */
  function finish(fields) {
    if (mode === 'json') process.stdout.write('\n],' + JSON.stringify(fields).slice(1) + '\n');
  }

  return { update, clear, history, finish };
}
