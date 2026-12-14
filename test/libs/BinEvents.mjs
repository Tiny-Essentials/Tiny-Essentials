import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { binEvents } from '../../dist/v1/bin/events.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testBinEvents() {
  const t = new TestRunner('Binary plugin events');
  const root = new URL('../../', import.meta.url);
  const { bin, exports: paths } = JSON.parse(readFileSync(new URL('package.json', root)));
  t.equal(Object.keys(binEvents).length, Object.keys(bin).length, 'Every executable has a channel');
  const plugin =
    'data:text/javascript,' +
    encodeURIComponent(`
    import {binEvents} from '${new URL('dist/v1/bin/events.mjs', root)}';
    for (const channel of Object.values(binEvents)) {
      for (const event of ['start','complete','failure']) {
        channel.on(event, ({binary,operation}, value) => {
          if (operation === 'cli') console.error('@plugin', binary, event, value ?? '');
        });
      }
    }
  `);
  for (const [name, channel] of Object.entries(binEvents)) {
    const api = await import(new URL(paths['./bin/' + name].import, root));
    t.ok(
      channel instanceof EventEmitter && channel === api.events,
      name + ' shares a native emitter',
    );
    const file = name === 'fork' ? 'dist/v1/bin/TinyFork.mjs' : 'dist/v1/bin/' + name + '.mjs';
    t.ok(Object.values(bin).includes(file), name + ' is installed');
    const result = spawnSync(process.execPath, ['--import', plugin, file, '--help'], {
      cwd: root,
      encoding: 'utf8',
    });
    t.deepEqual(
      result.stderr
        .split('\n')
        .filter((line) => line.startsWith('@plugin'))
        .map((line) => line.trim()),
      ['@plugin ' + name + ' start', '@plugin ' + name + ' complete ' + result.status],
      name + ' CLI lifecycle',
    );
  }
  for (const name of ['traceUsage', 'fork']) {
    const api = await import(new URL(paths['./bin/' + name].import, root));
    let started, failed;
    api.events.once('start', (ctx) => {
      started = ctx;
    });
    api.events.once('failure', (ctx, error) => {
      failed = { ctx, error };
    });
    try {
      await api.default([]);
    } catch (error) {
      t.ok(
        started && started === failed?.ctx && error === failed.error,
        name + ' propagates original failure',
      );
    }
    t.ok(failed, name + ' reports failure');
  }
  return t.summary();
}
