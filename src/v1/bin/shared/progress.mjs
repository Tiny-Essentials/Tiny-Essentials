import { Worker } from 'node:worker_threads';
import { formatCustomTimer } from '../../basics/clock.mjs';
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

  /** @type {Worker | undefined} */
  let clock;
  const revision = new Int32Array(new SharedArrayBuffer(4));

  // Invalidate pending ticks before clearing or replacing the terminal line.
  function pauseClock() {
    for (;;) {
      const current = Atomics.load(revision, 0);
      if (current === -1) Atomics.wait(revision, 0, -1);
      else if (Atomics.compareExchange(revision, 0, current, current + 1) === current)
        return current + 1;
    }
  }

  function clear() {
    if (clock) pauseClock();
    if (previous) process.stderr.write('\r' + ' '.repeat(previous.length + 8) + '\r');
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
    const prefix =
      labels[phase] + ' ' + percent + '% | Time remaining: ' + remaining + ' | Elapsed: ';
    if (prefix === previous && done !== total) return;
    const id = pauseClock();
    const seconds = Math.floor(process.uptime());
    const elapsed = formatCustomTimer(seconds, 'hours', '{hours}:{minutes}:{seconds}');
    process.stderr.write('\r' + prefix + elapsed + (done === total ? '\n' : ''));
    previous = done === total ? '' : prefix;
    if (done === total) {
      void clock?.terminate();
      clock = undefined;
    } else {
      if (!clock) {
        clock = new Worker(new URL('./progressClock.mjs', import.meta.url), {
          workerData: revision,
          execArgv: [],
        });
        clock.unref();
      }
      clock.postMessage({ id, prefix, seconds });
    }
  }

  /** Close the streamed array and append the remaining report fields.
   * @param {object} fields Report fields excluding progress.
   */
  function finish(fields) {
    if (mode === 'json') process.stdout.write('\n],' + JSON.stringify(fields).slice(1) + '\n');
  }

  return { update, clear, history, finish };
}
