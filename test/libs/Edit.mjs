/*
 * Covers `src/v1/bin/edit.mjs`, the `tiny-edit` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` on success, `1` when the files differ and `2` when the command
 * itself cannot run.
 */

import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';

const BIN = resolve(import.meta.dirname, '../../src/v1/bin/edit.mjs');

/**
 * Runs the binary and resolves with the exit code and the captured output.
 *
 * @param {string[]} args - Arguments forwarded to the binary.
 * @param {string} [cwd] - Working directory of the child process.
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
const run = (args, cwd) =>
  new Promise((resolveRun) => {
    execFile(process.execPath, [BIN, ...args], { cwd }, (error, stdout, stderr) => {
      resolveRun({ code: error ? (error.code ?? 1) : 0, stdout, stderr });
    });
  });

/**
 * Creates a throwaway folder with the given files.
 *
 * @param {Record<string, string>} files - Relative path -> content.
 * @returns {string} The folder that holds the project.
 */
const createProject = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-edit-'));

  for (const [name, content] of Object.entries(files)) {
    const target = join(dir, name);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content);
  }

  return dir;
};

/**
 * Runs the `tiny-edit` test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testEdit = async () => {
  const t = new TestRunner('build/edit');
  const dirs = [];

  try {
    section('edit - help', '🖥️');
    const help = await run(['--help']);
    t.equal(help.code, 0, 'Exits with 0 for --help');
    t.ok(help.stdout.includes('tiny-edit'), 'Prints the usage line');
    t.ok(help.stdout.includes('replace-all'), 'Documents replace-all');
    t.ok(help.stdout.includes('Exit codes'), 'Documents the exit codes');

    const version = await run(['--version']);
    t.equal(version.code, 0, 'Exits with 0 for --version');
    t.ok(/^\d+\.\d+\.\d+/.test(version.stdout.trim()), 'Prints a semver version');

    section('edit - read only', '🔎');
    const project = createProject({ 'sample.txt': 'alpha\nbeta\ngamma\n' });
    dirs.push(project);

    const view = await run(['view', 'sample.txt'], project);
    t.equal(view.code, 0, 'view exits with 0');
    t.ok(view.stdout.includes('1 | alpha'), 'view prints the line numbers');

    const range = await run(['view', 'sample.txt', '--range', '2:3'], project);
    t.ok(!range.stdout.includes('alpha'), 'view honours --range');
    t.ok(range.stdout.includes('beta'), 'view keeps the requested lines');

    const info = await run(['info', 'sample.txt', '--json'], project);
    t.equal(JSON.parse(info.stdout).lines, 3, 'info counts the lines');

    const read = await run(['read', 'sample.txt'], project);
    t.equal(read.stdout, 'alpha\nbeta\ngamma\n', 'read prints the raw content');

    section('edit - single file', '✏️');
    const replaced = await run(
      ['replace', 'sample.txt', '--pattern', 'beta', '--replacement', 'BETA'],
      project,
    );
    t.equal(replaced.code, 0, 'replace exits with 0');
    t.equal(
      readFileSync(join(project, 'sample.txt'), 'utf8'),
      'alpha\nBETA\ngamma\n',
      'replace writes the new content',
    );

    const missing = await run(
      ['replace', 'sample.txt', '--pattern', 'does-not-exist', '--replacement', 'x'],
      project,
    );
    t.equal(missing.code, 2, 'replace fails when the pattern is missing');

    await run(['insert', 'sample.txt', '--line', '1', '--content', 'first', '--before'], project);
    t.ok(
      readFileSync(join(project, 'sample.txt'), 'utf8').startsWith('first\n'),
      'insert --before writes above the line',
    );

    await run(['delete', 'sample.txt', '--lines', '1'], project);
    t.ok(
      !readFileSync(join(project, 'sample.txt'), 'utf8').includes('first'),
      'delete removes the line',
    );

    const dry = await run(
      ['replace', 'sample.txt', '--pattern', 'alpha', '--replacement', 'x', '--dry-run'],
      project,
    );
    t.equal(dry.code, 0, 'dry run exits with 0');
    t.ok(
      readFileSync(join(project, 'sample.txt'), 'utf8').includes('alpha'),
      'dry run does not write',
    );

    section('edit - create and append', '➕');
    const created = await run(['create', 'new.txt', '--content', 'hello'], project);
    t.equal(created.code, 0, 'create exits with 0');
    t.equal(readFileSync(join(project, 'new.txt'), 'utf8'), 'hello', 'create writes the content');

    const again = await run(['create', 'new.txt', '--content', 'nope'], project);
    t.equal(again.code, 2, 'create refuses to overwrite without --force');

    const forced = await run(['create', 'new.txt', '--content', 'nope', '--force'], project);
    t.equal(forced.code, 0, 'create --force overwrites');

    await run(['append', 'new.txt', '--content', 'world'], project);
    t.equal(
      readFileSync(join(project, 'new.txt'), 'utf8'),
      'nope\nworld',
      'append adds a separator when the file has no trailing newline',
    );

    section('edit - diff', '🧾');
    const diff = await run(['diff', 'sample.txt', '--content', 'alpha\nBETA\ndelta\n'], project);
    t.equal(diff.code, 1, 'diff exits with 1 when the files differ');
    t.ok(diff.stdout.includes('---'), 'diff prints the unified header');

    const same = await run(['diff', 'sample.txt', '--content', 'alpha\nBETA\ngamma\n'], project);
    t.equal(same.code, 0, 'diff exits with 0 when the files are equal');

    section('edit - transform and apply', '🧩');
    const transform = await run(
      [
        'transform',
        'sample.txt',
        '--op',
        '{"op":"replace","pattern":"gamma","replacement":"GAMMA"}',
      ],
      project,
    );
    t.equal(transform.code, 0, 'transform exits with 0');
    t.ok(
      readFileSync(join(project, 'sample.txt'), 'utf8').includes('GAMMA'),
      'transform applies the operation',
    );

    writeFileSync(join(project, 'ops.json'), JSON.stringify([{ op: 'append', content: 'tail\n' }]));
    const apply = await run(['apply', 'sample.txt', '--ops', 'ops.json'], project);
    t.equal(apply.code, 0, 'apply exits with 0');
    t.ok(
      readFileSync(join(project, 'sample.txt'), 'utf8').endsWith('tail\n'),
      'apply runs the operations in order',
    );

    section('edit - multiple files', '🗂️');
    const multi = createProject({
      'src/a.js': 'const a = 1; // TODO\n',
      'src/b.js': 'const b = 2; // TODO\n',
    });
    dirs.push(multi);

    const search = await run(['search', 'src', '--pattern', 'TODO', '--json'], multi);
    t.equal(search.code, 0, 'search exits with 0 when it finds a match');
    t.equal(JSON.parse(search.stdout).matches.length, 2, 'search finds both files');

    const none = await run(['search', 'src', '--pattern', 'NOPE'], multi);
    t.equal(none.code, 1, 'search exits with 1 without a match');

    const replaceAll = await run(
      ['replace-all', 'src', '--pattern', 'TODO', '--replacement', 'DONE'],
      multi,
    );
    t.equal(replaceAll.code, 0, 'replace-all exits with 0');
    t.ok(
      readFileSync(join(multi, 'src/a.js'), 'utf8').includes('DONE'),
      'replace-all rewrites the first file',
    );
    t.ok(
      readFileSync(join(multi, 'src/b.js'), 'utf8').includes('DONE'),
      'replace-all rewrites the second file',
    );
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testEdit;
