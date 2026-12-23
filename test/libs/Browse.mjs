import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
  const base = mkdtempSync(join(tmpdir(), 'tiny-policy-'));
  try {
    const allowed = join(base, 'app');
    const sibling = join(base, 'app-copy');
    const nested = join(allowed, 'src');
    mkdirSync(nested, { recursive: true });
    mkdirSync(sibling);
    const globalFile = join(base, 'policy.json');
    writeFileSync(globalFile, JSON.stringify({ allowedCwd: ['app'] }));
    const launch = (cwd, executable = cli, extra = {}) =>
      spawnSync(process.execPath, [executable, '--help'], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, TINY_ESSENTIALS_CONFIG: globalFile, ...extra },
      });
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    );
    for (const [name, path] of Object.entries(manifest.bin)) {
      const result = launch(sibling, fileURLToPath(new URL('../../' + path, import.meta.url)));
      t.equal(result.status, 2, name + ' rejects a sibling with a matching prefix');
      t.ok(result.stderr.includes('allowedCwd') && !result.stdout, name + ' fails before help');
    }
    t.equal(launch(nested).status, 0, 'global policy allows descendants');
    const local = join(allowed, '.tiny-browse.json');
    writeFileSync(local, JSON.stringify({ allowedCwd: ['src'] }));
    t.equal(launch(allowed).status, 2, 'command policy narrows global policy');
    t.equal(launch(nested).status, 0, 'both policies allow the same directory');
    writeFileSync(local, JSON.stringify({ allowedCwd: [sibling] }));
    t.equal(
      launch(sibling, cli, { TINY_BROWSE_CONFIG: local }).status,
      2,
      'global restriction persists',
    );
    writeFileSync(local, '{}');
    const custom = join(base, 'custom.json');
    writeFileSync(custom, '{"allowedCwd":[]}');
    t.equal(
      launch(nested, cli, { TINY_BROWSE_CONFIG: custom }).status,
      2,
      'explicit empty list denies all',
    );
    writeFileSync(join(allowed, '.tiny-essentials.json'), '{"allowedCwd":"src"}');
    t.equal(launch(nested).status, 2, 'malformed ancestor rule fails closed');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
  return t.summary();
}
