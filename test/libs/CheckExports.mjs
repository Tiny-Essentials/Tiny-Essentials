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

    section('check-exports - explicit inputs', '📂');
    const workspace = createProject({ './private': null }, ['sub/entry.mjs']);
    dirs.push(workspace);
    const manifest = join(workspace, 'sub', 'custom=package.json');
    writeFileSync(manifest, JSON.stringify({ exports: { import: './entry.mjs', default: null } }));
    const nested = await run([`--cwd=${workspace}`, '--package=sub/custom=package.json', '--json']);
    t.equal(nested.code, 0, 'Resolves conditional targets relative to the selected manifest');
    t.equal(JSON.parse(nested.stdout).packageJson, manifest, 'Preserves equals signs in paths');

    for (const option of ['--cwd', '--package']) {
      const empty = await run([workspace, `${option}=`]);
      t.equal(empty.code, 2, `Rejects empty ${option} instead of checking a fallback`);
    }
    const missingValue = await run([workspace, '--package', '--json']);
    t.equal(missingValue.code, 2, 'Requires a manifest argument before another flag');
    t.ok(
      missingValue.stderr.includes('Missing value for --package'),
      'Identifies the missing value',
    );

    for (const content of ['{', '[]']) {
      writeFileSync(manifest, content);
      const malformed = await run([workspace, '--package', manifest, '--quiet']);
      t.equal(malformed.code, 2, `Rejects invalid manifest ${content}`);
      t.ok(malformed.stderr.trim(), 'Reports the manifest error even in quiet mode');
    }

    section('check-exports - quiet validation errors', '🔇');
    const mixed = createProject({ './hidden': null, './bad': '../outside.mjs' });
    dirs.push(mixed);
    const quiet = await run([mixed, '--quiet']);
    t.equal(quiet.code, 1, 'Quiet mode preserves validation failures');
    t.equal(quiet.stdout, '', 'Suppresses ordinary output');
    t.ok(quiet.stderr.includes('../outside.mjs'), 'Prints the invalid target on stderr');

    const quietJson = await run([mixed, '--quiet', '--json']);
    t.equal(quietJson.code, 1, 'Keeps the validation status with both output flags');
    t.equal(quietJson.stderr, '', 'Avoids duplicating JSON errors on stderr');
    t.equal(JSON.parse(quietJson.stdout).ok, false, 'Preserves the JSON report in quiet mode');

    section('check-exports - wildcard file matching', '🔎');
    for (const [target, file, expected] of [
      ['./plugins/*/index.mjs', 'plugins/a/index.mjs', 0],
      ['./plugins/*/index.mjs', 'plugins/index.mjs', 1],
      ['./plugins/*.mjs', 'plugins/folder.mjs/entry.js', 1],
      ['./plugins/*.mjs', 'plugins/group/tool.mjs', 0],
      ['./plugins/*/*.mjs', 'plugins/a/b.mjs', 1],
      ['./plugins/*/*.mjs', 'plugins/a/a.mjs', 0],
    ]) {
      const dir = createProject({ './plugin/*': target }, [file]);
      dirs.push(dir);
      const pattern = await run([dir, '--json']);
      t.equal(pattern.code, expected, `${target} with ${file} should exit ${expected}`);
    }
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testCheckExports;
