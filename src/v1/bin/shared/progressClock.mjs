// Synchronous file scans and Git lookups block timers on the CLI thread.
import { writeSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { formatCustomTimer } from '../../basics/clock.mjs';

/** @type {Int32Array} */
const revision = workerData;
let timeout;
parentPort.on('message', ({ id, prefix, seconds }) => {
  clearTimeout(timeout);
  function tick() {
    const now = process.uptime();
    if (Math.floor(now) > seconds) {
      seconds = Math.floor(now);
      const elapsed = formatCustomTimer(seconds, 'hours', '{hours}:{minutes}:{seconds}');
      // Reserve stderr for one write only if this line is still visible.
      if (Atomics.compareExchange(revision, 0, id, -1) !== id) return;
      try {
        writeSync(2, '\r' + prefix + elapsed);
      } finally {
        Atomics.store(revision, 0, id);
        Atomics.notify(revision, 0);
      }
    }
    timeout = setTimeout(tick, Math.ceil((seconds + 1 - now) * 1000));
  }
  tick();
});
