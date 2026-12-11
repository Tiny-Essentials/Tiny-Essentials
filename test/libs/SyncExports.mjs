/*
 * Covers `src/v1/bin/syncExports.mjs`, the `tiny-sync-exports` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` when `package.json` is up to date (or was updated), `1` when
 * `--check` finds a stale file and `2` when the command itself cannot run.
 */

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';

const BIN = resolve(import.meta.dirname, '../../dist/v1/bin/syncExports.mjs');

/**
 * Runs the binary and resolves with the exit code and the captured output.
 *
 * @param {string[]} args - Arguments forwarded to the binary.
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
const run = (args) =>
  new Promise((resolveRun) => {
    execFile(process.execPath, [BIN, ...args], (error, stdout, stderr) => {
      resolveRun({ code: error ? (error.code ?? 1) : 0, stdout, stderr });
    });
  });

/**
 * Creates a throwaway project with the given `exports` map.
 *
 * @param {Record<string, unknown>} exportsField - The `exports` field to write.
 * @returns {{ dir: string, pkg: string }} The folder and the package.json path.
 */
const createProject = (exportsField) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-sync-exports-'));
  const pkg = join(dir, 'package.json');
  writeFileSync(pkg, JSON.stringify({ name: 'fixture', exports: exportsField }, null, 2));
  return { dir, pkg };
};

/**
 * Writes the source map used by the command.
 *
 * @param {string} dir - Folder that receives the file.
 * @param {Record<string, unknown>} exportsField - The source `exports` map.
 * @returns {string} The path of the source file.
 */
const writeSource = (dir, exportsField) => {
  const file = join(dir, 'exports.json');
  writeFileSync(file, JSON.stringify(exportsField, null, 2));
  return file;
};

/**
 * Runs the `tiny-sync-exports` test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testSyncExports = async () => {
  const t = new TestRunner('build/syncExports');
  const dirs = [];

  try {
    section('sync-exports - help', '🖥️');
    const help = await run(['--help']);
    t.equal(help.code, 0, 'Exits with 0 for --help');
    t.ok(help.stdout.includes('tiny-sync-exports'), 'Prints the usage line');
    t.ok(help.stdout.includes('--check'), 'Documents --check');

    const version = await run(['--version']);
    t.equal(version.code, 0, 'Exits with 0 for --version');
    t.ok(/^\d+\.\d+\.\d+/.test(version.stdout.trim()), 'Prints a semver version');

    section('sync-exports - adds the .js alias', '🔗');
    const { dir, pkg } = createProject({});
    dirs.push(dir);
    const source = writeSource(dir, {
      '.': { types: './a.d.mts', require: './a.cjs', import: './a.mjs' },
      './libs/Thing': { types: './b.d.mts', require: './b.cjs', import: './b.mjs' },
    });

    const write = await run(['--source', source, '--package', pkg]);
    t.equal(write.code, 0, 'Exits with 0 when it writes the file');

    const written = JSON.parse(readFileSync(pkg, 'utf8'));
    t.ok(written.exports['./libs/Thing.js'], 'Adds the .js alias');
    t.ok(written.exports['./libs/Thing'], 'Keeps the original entry');
    t.ok(!written.exports['..js'], 'Never aliases the root');
    t.equal(
      written.exports['./libs/Thing.js'].import,
      './b.mjs',
      'Points the alias to the same target',
    );

    section('sync-exports - skips incomplete entries', '⏭️');
    const partial = createProject({});
    dirs.push(partial.dir);
    const partialSource = writeSource(partial.dir, {
      './no-require': { types: './c.d.mts', import: './c.mjs' },
      './css/*.css': './dist/*.css',
    });
    await run(['--source', partialSource, '--package', partial.pkg]);
    const partialPkg = JSON.parse(readFileSync(partial.pkg, 'utf8'));
    t.ok(!partialPkg.exports['./no-require.js'], 'Skips an entry without require');
    t.ok(!partialPkg.exports['./css/*.css.js'], 'Skips a wildcard entry');

    section('sync-exports - --check', '🔍');
    const stale = await run(['--source', source, '--package', pkg, '--check']);
    t.equal(stale.code, 0, 'Exits with 0 when the file is up to date');

    const fresh = createProject({});
    dirs.push(fresh.dir);
    const outdated = await run(['--source', source, '--package', fresh.pkg, '--check']);
    t.equal(outdated.code, 1, 'Exits with 1 when the file is out of date');

    section('sync-exports - --stdout', '🖨️');
    const printed = await run(['--source', source, '--stdout']);
    t.equal(printed.code, 0, 'Exits with 0 for --stdout');
    t.ok(printed.stdout.includes('./libs/Thing.js'), 'Prints the expanded map');

    section('sync-exports - missing source', '🚫');
    const missing = await run(['--source', join(dir, 'nope.json'), '--package', pkg]);
    t.equal(missing.code, 2, 'Exits with 2 when the source does not exist');
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testSyncExports;
