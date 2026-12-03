/*
 * Covers `src/v1/bin/checkExports.mjs`, the `tiny-check-exports` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` when every export exists, `1` when one is missing and `2` when
 * the command itself cannot run.
 */

import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';

const BIN = resolve(import.meta.dirname, '../../dist/v1/bin/checkExports.mjs');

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
 * @param {string[]} [files] - Files that must exist next to the package.json.
 * @returns {string} The folder that holds the project.
 */
const createProject = (exportsField, files = []) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-check-exports-'));
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'fixture', exports: exportsField }, null, 2),
  );
  for (const file of files) {
    const target = join(dir, file);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, 'export default 1;\n');
  }
  return dir;
};

/**
 * Runs the `tiny-check-exports` test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testCheckExports = async () => {
  const t = new TestRunner('build/checkExports');
  const dirs = [];

  try {
    section('check-exports - help', '🖥️');
    const help = await run(['--help']);
    t.equal(help.code, 0, 'Exits with 0 for --help');
    t.ok(help.stdout.includes('tiny-check-exports'), 'Prints the usage line');
    t.ok(help.stdout.includes('--cwd'), 'Documents --cwd');

    const version = await run(['--version']);
    t.equal(version.code, 0, 'Exits with 0 for --version');
    t.ok(/^\d+\.\d+\.\d+/.test(version.stdout.trim()), 'Prints a semver version');

    section('check-exports - valid project', '✅');
    const valid = createProject({ '.': './index.mjs' }, ['index.mjs']);
    dirs.push(valid);
    const ok = await run([valid]);
    t.equal(ok.code, 0, 'Exits with 0 when every export exists');

    section('check-exports - missing target', '❌');
    const broken = createProject({ '.': './missing.mjs' });
    dirs.push(broken);
    const missing = await run([broken, '--no-color']);
    t.equal(missing.code, 1, 'Exits with 1 when a target is missing');
    t.ok(missing.stdout.includes('missing.mjs'), 'Names the missing target');

    section('check-exports - json', '🧾');
    const json = await run(['--cwd', broken, '--json']);
    t.equal(json.code, 1, 'Keeps the exit code in --json mode');
    const report = JSON.parse(json.stdout);
    t.equal(report.ok, false, 'Reports the failure');
    t.equal(report.project, 'fixture', 'Reads the project name');
    t.ok(Array.isArray(report.results) && report.results.length > 0, 'Lists the results');

    section('check-exports - invalid folder', '🚫');
    const notFound = await run([join(tmpdir(), 'tiny-check-exports-does-not-exist')]);
    t.equal(notFound.code, 2, 'Exits with 2 when the folder does not exist');
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testCheckExports;
