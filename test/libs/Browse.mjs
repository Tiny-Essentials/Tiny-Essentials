import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import browse, { events } from '../../dist/v1/bin/browse.mjs';
import { binEvents } from '../../dist/v1/bin/BinEvents.mjs';
import { TestRunner } from './_helpers.mjs';

export default function testBrowse() {
  const t = new TestRunner('tiny-browse');
  const cli = fileURLToPath(new URL('../../dist/v1/bin/browse.mjs', import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: tmpdir(),
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '', FORCE_COLOR: '1' },
    });
  t.equal(events, binEvents.browse, 'shared emitter');
  const calls = [];
  for (const event of ['start', 'complete', 'failure'])
    events.once(event, (ctx) => calls.push(ctx.operation + '/' + event));
  const page = browse('shufflearray', { exact: true });
  t.throws(() => browse('', { limit: 0 }));
  t.equal(calls.join(','), 'browse/start,browse/complete,browse/failure', 'lifecycle');
  t.equal(page.matches[0].subpath, './basics/array', 'symbol');
  t.equal(
    browse('tiny-essentials/basics/array.js', { exact: true }).matches[0].specifier,
    page.matches[0].specifier,
    'alias',
  );
  t.equal(browse('tiny-browse', { exact: true }).matches[0].subpath, './bin/browse', 'command');
  t.equal(browse('shufflearray', { group: 'bin' }).total, 0, 'group filter');
  t.equal(
    browse('', { offset: 1, limit: 1 }).matches[0].subpath,
    browse().matches[1].subpath,
    'pagination',
  );
  const json = run('shuffleArray', '--exact', '--json');
  t.equal(json.status, 0, 'success');
  t.equal(json.stdout.trim(), JSON.stringify(page), 'JSON matches API outside package');
  t.ok(run('shuffleArray').stdout.includes('\x1b['), 'styled');
  t.ok(!run('shuffleArray', '--no-color').stdout.includes('\x1b['), 'plain');
  const bad = run('--limit', '0', '--json');
  t.equal(bad.status, 2, 'usage error');
  t.equal(bad.stdout, '', 'clean stdout');
  return t.summary();
}
