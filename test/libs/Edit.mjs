/*
 * Covers `src/v1/bin/edit.mjs`, the `tiny-edit` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` on success, `1` when the files differ and `2` when the command
 * itself cannot run.
 */

import { execFile, spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
    t.ok(help.stdout.includes('bulk'), 'Documents bulk');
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

    const hash = await run(['hash', 'sample.txt'], project);
    t.equal(hash.code, 0, 'hash exits with 0');
    t.ok(/^[a-f0-9]{64}\s/.test(hash.stdout), 'hash prints a sha256 by default');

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

    const expect = await run(
      ['replace', 'sample.txt', '--pattern', 'alpha', '--replacement', 'x', '--expect', '5'],
      project,
    );
    t.equal(expect.code, 2, 'replace --expect fails when the count is wrong');

    const check = await run(
      ['replace', 'sample.txt', '--pattern', 'alpha', '--replacement', 'x', '--check'],
      project,
    );
    t.equal(check.code, 1, '--check exits with 1 when the file would change');
    t.ok(
      readFileSync(join(project, 'sample.txt'), 'utf8').includes('alpha'),
      '--check does not write',
    );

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

    await run(['prepend', 'new.txt', '--content', 'top'], project);
    t.equal(
      readFileSync(join(project, 'new.txt'), 'utf8'),
      'top\nnope\nworld',
      'prepend writes above the existing content',
    );

    const written = await run(['write', 'w.txt', '--content', 'body'], project);
    t.equal(written.code, 0, 'write exits with 0');
    t.equal(readFileSync(join(project, 'w.txt'), 'utf8'), 'body', 'write creates the file');

    const noClobber = await run(['write', 'w.txt', '--content', 'x', '--no-clobber'], project);
    t.equal(noClobber.code, 2, 'write --no-clobber refuses an existing file');

    section('edit - diff and patch', '🧾');
    const diff = await run(['diff', 'sample.txt', '--content', 'alpha\nBETA\ndelta\n'], project);
    t.equal(diff.code, 1, 'diff exits with 1 when the files differ');
    t.ok(diff.stdout.includes('---'), 'diff prints the unified header');

    const same = await run(['diff', 'sample.txt', '--content', 'alpha\nBETA\ngamma\n'], project);
    t.equal(same.code, 0, 'diff exits with 0 when the files are equal');

    writeFileSync(join(project, 'p.txt'), 'a\nb\nc\n');
    writeFileSync(
      join(project, 'change.diff'),
      '--- p.txt\n+++ p.txt\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n',
    );
    const patched = await run(['patch', 'p.txt', '--patch', 'change.diff'], project);
    t.equal(patched.code, 0, 'patch exits with 0');
    t.equal(readFileSync(join(project, 'p.txt'), 'utf8'), 'a\nB\nc\n', 'patch applies the hunk');

    section('edit - transform', '🧩');
    writeFileSync(join(project, 't.txt'), 'b\na\na\n');
    await run(['transform', 't.txt', '--op', 'sort'], project);
    t.equal(readFileSync(join(project, 't.txt'), 'utf8'), 'a\na\nb\n', 'transform sort');

    await run(['transform', 't.txt', '--op', 'unique'], project);
    t.equal(readFileSync(join(project, 't.txt'), 'utf8'), 'a\nb\n', 'transform unique');

    writeFileSync(join(project, 'j.json'), '{"b":1,"a":2}');
    await run(['transform', 'j.json', '--op', 'json'], project);
    t.ok(
      readFileSync(join(project, 'j.json'), 'utf8').includes('\n  "b": 1'),
      'transform json reindents',
    );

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
    t.equal(transform.code, 0, 'transform accepts a JSON operation');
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

    section('edit - spec compatibility', '📐️');
    writeFileSync(join(project, 'spec.txt'), 'one\ntwo\nthree\n');

    const readRange = await run(['read', 'spec.txt', '--lines', '2:3'], project);
    t.equal(readRange.stdout, 'two\nthree\n', 'read accepts --lines');

    writeFileSync(join(project, 'r1.txt'), 'aaa\n');
    await run(['replace', 'r1.txt', '--pattern', 'a', '--replace', 'b'], project);
    t.equal(readFileSync(join(project, 'r1.txt'), 'utf8'), 'bbb\n', 'replace accepts --replace');

    writeFileSync(join(project, 'r2.txt'), 'aaa\n');
    await run(['replace', 'r2.txt', '--pattern', 'a', '--replacement', 'b', '--first'], project);
    t.equal(readFileSync(join(project, 'r2.txt'), 'utf8'), 'baa\n', 'replace --first stops at one');

    writeFileSync(join(project, 'r3.txt'), 'abc\n');
    await run(['replace', 'r3.txt', '--pattern', 'a.c', '--replacement', 'X', '--regex'], project);
    t.equal(readFileSync(join(project, 'r3.txt'), 'utf8'), 'X\n', 'replace --regex works');

    writeFileSync(join(project, 'del.txt'), 'a\nb\nc\nd\n');
    await run(['delete', 'del.txt', '--lines', '1:2'], project);
    t.equal(readFileSync(join(project, 'del.txt'), 'utf8'), 'c\nd\n', 'delete accepts --lines a:b');

    writeFileSync(join(project, 'ind.json'), '{"a":1}');
    await run(['transform', 'ind.json', '--op', 'indent'], project);
    t.ok(
      readFileSync(join(project, 'ind.json'), 'utf8').includes('"a": 1'),
      'transform accepts indent',
    );

    const unknown = await run(['read', 'spec.txt', '--nao-existe'], project);
    t.equal(unknown.code, 2, 'an unknown flag is a usage error');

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

    const filesWithMatches = await run(
      ['search', 'src', '--pattern', 'TODO', '--files-with-matches'],
      multi,
    );
    t.equal(filesWithMatches.stdout.trim().split('\n').length, 2, 'search lists the files');

    const grep = await run(['grep', 'src', '--pattern', 'TODO'], multi);
    t.equal(grep.code, 0, 'grep is an alias of search');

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

    const checkAll = await run(
      ['replace-many', 'src', '--pattern', 'DONE', '--replacement', 'X', '--check'],
      multi,
    );
    t.equal(checkAll.code, 1, 'replace-many --check reports the pending change');

    section('edit - ignore file', '🙈');
    const ignored = createProject({
      '.gitignore': 'dist/\n*.log\n',
      'src/keep.js': 'needle\n',
      'dist/skip.js': 'needle\n',
      'debug.log': 'needle\n',
    });
    dirs.push(ignored);
    mkdirSync(join(ignored, '.git'), { recursive: true });

    const filtered = await run(
      ['search', '.', '--pattern', 'needle', '--files-with-matches'],
      ignored,
    );
    t.ok(filtered.stdout.includes('keep.js'), 'search keeps a tracked file');
    t.ok(!filtered.stdout.includes('skip.js'), 'search skips a .gitignore folder');
    t.ok(!filtered.stdout.includes('debug.log'), 'search skips a .gitignore glob');

    const unfiltered = await run(
      ['search', '.', '--pattern', 'needle', '--files-with-matches', '--no-ignore'],
      ignored,
    );
    t.ok(unfiltered.stdout.includes('skip.js'), '--no-ignore keeps the ignored folder');
    t.ok(unfiltered.stdout.includes('debug.log'), '--no-ignore keeps the ignored glob');

    writeFileSync(join(ignored, 'custom.ignore'), 'src/\n');
    const custom = await run(
      [
        'search',
        '.',
        '--pattern',
        'needle',
        '--files-with-matches',
        '--ignore-file',
        'custom.ignore',
      ],
      ignored,
    );
    t.ok(!custom.stdout.includes('keep.js'), '--ignore-file replaces the .gitignore');
    t.ok(custom.stdout.includes('skip.js'), '--ignore-file re-includes the rest');

    section('edit - validate', '✅');
    const validator = createProject({ 'ok.txt': 'good\n' });
    dirs.push(validator);

    // A validator that rejects any file containing BAD.
    const cmd = 'sh -c \'! grep -q BAD "$1"\' -- {file}';

    const accepted = await run(
      ['replace', 'ok.txt', '--pattern', 'good', '--replacement', 'fine', '--validate', cmd],
      validator,
    );
    t.equal(accepted.code, 0, 'a valid edit is accepted');
    t.equal(readFileSync(join(validator, 'ok.txt'), 'utf8'), 'fine\n', 'the edit is written');

    const rejected = await run(
      ['replace', 'ok.txt', '--pattern', 'fine', '--replacement', 'BAD', '--validate', cmd],
      validator,
    );
    t.equal(rejected.code, 2, 'a rejected edit exits with 2');
    t.equal(
      readFileSync(join(validator, 'ok.txt'), 'utf8'),
      'fine\n',
      'a rejected edit is rolled back',
    );

    const skipped = await run(
      [
        'replace',
        'ok.txt',
        '--pattern',
        'fine',
        '--replacement',
        'BAD',
        '--validate',
        cmd,
        '--no-validate',
      ],
      validator,
    );
    t.equal(skipped.code, 0, '--no-validate skips the validator');
    t.equal(readFileSync(join(validator, 'ok.txt'), 'utf8'), 'BAD\n', '--no-validate writes');

    // The file still contains BAD, so the validator configured in the JSON file
    // must reject the edit even though --validate was not passed.
    writeFileSync(join(validator, '.tiny-edit.json'), JSON.stringify({ validate: cmd }));
    const fromConfig = await run(
      ['replace', 'ok.txt', '--pattern', 'BAD', '--replacement', 'BAD!'],
      validator,
    );
    t.equal(fromConfig.code, 2, '.tiny-edit.json configures the validator');

    section('edit - history', '📚');
    const history = createProject({ 'app.js': 'alpha\nbeta\n' });
    dirs.push(history);

    const first = await run(
      [
        'replace',
        'app.js',
        '--pattern',
        'alpha',
        '--replacement',
        'ALPHA',
        '--history',
        '.hist',
        '--history-note',
        'rename alpha',
      ],
      history,
    );
    t.equal(first.code, 0, 'the edit succeeds with --history');

    const files = readdirSync(join(history, '.hist'));
    t.equal(files.length, 1, 'one JSON file is written per edit');
    t.ok(files[0].endsWith('.json'), 'the entry is a .json file');

    const entry = JSON.parse(readFileSync(join(history, '.hist', files[0]), 'utf8'));
    t.equal(entry.note, 'rename alpha', 'the note is stored');
    t.equal(entry.command, 'replace', 'the command is stored');
    t.equal(entry.relativePath, 'app.js', 'the relative path is stored');
    t.ok(entry.timestamp, 'the entry has a timestamp');
    t.ok(entry.diff.includes('-alpha'), 'the diff is stored');
    t.ok(entry.diff.includes('+ALPHA'), 'the diff has the new line');
    t.equal(entry.before, 'alpha\nbeta\n', 'the previous content is stored');
    t.equal(entry.after, 'ALPHA\nbeta\n', 'the new content is stored');
    t.equal(entry.stats.added, 1, 'the added line is counted');
    t.equal(entry.stats.removed, 1, 'the removed line is counted');

    await run(
      ['replace', 'app.js', '--pattern', 'beta', '--replacement', 'BETA', '--history', '.hist'],
      history,
    );
    t.equal(readdirSync(join(history, '.hist')).length, 2, 'a second edit appends');

    const listed = await run(['history', '--history', '.hist'], history);
    t.equal(listed.code, 0, 'history list exits with 0');
    t.ok(listed.stdout.includes('rename alpha'), 'history list shows the note');
    t.ok(
      listed.stdout.indexOf('BETA') < listed.stdout.indexOf('rename alpha'),
      'history list is newest first',
    );

    const shown = await run(['history', 'show', entry.id, '--history', '.hist'], history);
    t.ok(shown.stdout.includes('-alpha'), 'history show prints the diff');

    const asJson = await run(['history', '--history', '.hist', '--json'], history);
    t.equal(JSON.parse(asJson.stdout).length, 2, 'history --json prints every entry');

    const noHistory = createProject({ 'plain.js': 'x\n' });
    dirs.push(noHistory);
    await run(['replace', 'plain.js', '--pattern', 'x', '--replacement', 'y'], noHistory);
    t.ok(!existsSync(join(noHistory, '.tiny-edit-history')), 'the history is off by default');

    section('edit - history filters', '🔍');
    const histFilter = createProject({ 'one.js': 'a\n', 'two.js': 'b\n' });
    dirs.push(histFilter);

    await run(
      [
        'replace',
        'one.js',
        '--pattern',
        'a',
        '--replacement',
        'A',
        '--history',
        '.h',
        '--history-note',
        'first',
      ],
      histFilter,
    );
    await run(
      [
        'replace',
        'two.js',
        '--pattern',
        'b',
        '--replacement',
        'B',
        '--history',
        '.h',
        '--history-note',
        'second',
      ],
      histFilter,
    );

    const all = await run(['history', '--history', '.h', '--json'], histFilter);
    t.equal(JSON.parse(all.stdout).length, 2, 'two entries are stored');

    const byFile = await run(
      ['history', '--history', '.h', '--file', 'one.js', '--json'],
      histFilter,
    );
    t.equal(JSON.parse(byFile.stdout).length, 1, '--file filters by path');
    t.equal(JSON.parse(byFile.stdout)[0].relativePath, 'one.js', '--file keeps the right entry');

    const byGrep = await run(
      ['history', '--history', '.h', '--grep', 'second', '--json'],
      histFilter,
    );
    t.equal(JSON.parse(byGrep.stdout).length, 1, '--grep filters by note');

    const byCommand = await run(
      ['history', '--history', '.h', '--command', 'replace', '--json'],
      histFilter,
    );
    t.equal(JSON.parse(byCommand.stdout).length, 2, '--command keeps the matching command');

    const bySince = await run(
      ['history', '--history', '.h', '--since', '1h', '--json'],
      histFilter,
    );
    t.equal(JSON.parse(bySince.stdout).length, 2, '--since 1h keeps the recent entries');

    const byUntil = await run(
      ['history', '--history', '.h', '--until', '2000-01-01', '--json'],
      histFilter,
    );
    t.equal(JSON.parse(byUntil.stdout).length, 0, '--until in the past keeps nothing');

    const limited = await run(['history', '--history', '.h', '--limit', '1', '--json'], histFilter);
    t.equal(JSON.parse(limited.stdout).length, 1, '--limit caps the result');

    section('edit - content from a file', '📄');
    writeFileSync(join(histFilter, 'body.txt'), 'from a file\n');
    const fromFile = await run(['write', 'out.txt', '--content-from', 'body.txt'], histFilter);
    t.equal(fromFile.code, 0, '--content-from exits with 0');
    t.equal(
      readFileSync(join(histFilter, 'out.txt'), 'utf8'),
      'from a file\n',
      '--content-from reads the file',
    );

    const fromStdin = await new Promise((resolveRun) => {
      const child = spawn(process.execPath, [BIN, 'write', 'out2.txt', '--content-from', '-'], {
        cwd: histFilter,
      });
      child.stdin.end('from stdin\n');
      child.on('close', (code) => resolveRun(code));
    });
    t.equal(fromStdin, 0, '--content-from - exits with 0');
    t.equal(
      readFileSync(join(histFilter, 'out2.txt'), 'utf8'),
      'from stdin\n',
      '--content-from - reads stdin',
    );

    section('edit - sandbox', '🔒');
    const sandbox = createProject({ 'inside.txt': 'a\n' });
    const outside = createProject({ 'secret.txt': 'b\n' });
    dirs.push(sandbox, outside);
    mkdirSync(join(sandbox, '.git'), { recursive: true });

    const inRoot = await run(
      ['replace', 'inside.txt', '--pattern', 'a', '--replacement', 'A'],
      sandbox,
    );
    t.equal(inRoot.code, 0, 'a file inside the git root is allowed');

    const outsidePath = join(outside, 'secret.txt');
    const escaped = await run(
      ['replace', outsidePath, '--pattern', 'b', '--replacement', 'B'],
      sandbox,
    );
    t.equal(escaped.code, 2, 'a file outside the git root is refused');
    t.ok(escaped.stderr.includes('outside the sandbox'), 'the error explains the sandbox');
    t.equal(readFileSync(outsidePath, 'utf8'), 'b\n', 'the outside file is untouched');

    const bypass = await run(
      ['replace', outsidePath, '--pattern', 'b', '--replacement', 'B', '--no-sandbox'],
      sandbox,
    );
    t.equal(bypass.code, 0, '--no-sandbox allows the write');
    t.equal(readFileSync(outsidePath, 'utf8'), 'B\n', '--no-sandbox writes the file');

    const movedRoot = await run(
      ['replace', 'inside.txt', '--pattern', 'A', '--replacement', 'Z', '--root', outside],
      sandbox,
    );
    t.equal(movedRoot.code, 2, '--root moves the sandbox away from the file');

    const explicitRoot = await run(
      ['replace', 'inside.txt', '--pattern', 'A', '--replacement', 'Z', '--root', '.'],
      sandbox,
    );
    t.equal(explicitRoot.code, 0, '--root . allows the current folder');

    const removeOutside = await run(['remove', outsidePath], sandbox);
    t.equal(removeOutside.code, 2, 'remove is sandboxed too');
    t.ok(existsSync(outsidePath), 'the outside file was not removed');

    section('edit - sandbox rules', '\u{1F512}');
    const repo = createProject({ 'a.txt': 'a\n', 'secret.env': 's\n' });
    const sibling = createProject({ 'b.txt': 'b\n' });
    const plain = createProject({ 'c.txt': 'c\n' });
    dirs.push(repo, sibling, plain);
    mkdirSync(join(repo, '.git'), { recursive: true });

    const siblingFile = join(sibling, 'b.txt');

    const blocked = await run(
      ['replace', siblingFile, '--pattern', 'b', '--replacement', 'X'],
      repo,
    );
    t.equal(blocked.code, 2, 'outside the git root is refused');

    const allowed = await run(
      [
        'replace',
        siblingFile,
        '--pattern',
        'b',
        '--replacement',
        'X',
        '--allow',
        '**/tiny-edit-*/**',
      ],
      repo,
    );
    t.equal(allowed.code, 0, '--allow re-enables the path');

    const denied = await run(
      ['replace', 'secret.env', '--pattern', 's', '--replacement', 'S', '--deny', '**/*.env'],
      repo,
    );
    t.equal(denied.code, 2, '--deny blocks a path inside the root');
    t.equal(readFileSync(join(repo, 'secret.env'), 'utf8'), 's\n', 'the denied file is untouched');

    const denyWins = await run(
      [
        'replace',
        siblingFile,
        '--pattern',
        'X',
        '--replacement',
        'Y',
        '--allow',
        '**',
        '--deny',
        '**/tiny-edit-*/**',
      ],
      repo,
    );
    t.equal(denyWins.code, 2, '--deny wins over --allow');

    const outsideGit = await run(
      ['replace', 'c.txt', '--pattern', 'c', '--replacement', 'C'],
      plain,
    );
    t.equal(outsideGit.code, 0, 'outside a git repository the sandbox is off');

    const outsideGitSibling = await run(
      ['replace', siblingFile, '--pattern', 'X', '--replacement', 'Z'],
      plain,
    );
    t.equal(outsideGitSibling.code, 0, 'outside a git repository any path is allowed');

    section('edit - .tiny-edit.json', '⚙️');
    const configured = createProject({ 'a.txt': 'a\n', 'b.txt': 'b\n' });
    dirs.push(configured);
    mkdirSync(join(configured, '.git'), { recursive: true });

    writeFileSync(
      join(configured, '.tiny-edit.json'),
      JSON.stringify({
        validate: 'sh -c \'! grep -q BAD "$1"\' -- {file}',
        history: '.hist',
      }),
    );

    const fromConfigFile = await run(
      ['replace', 'a.txt', '--pattern', 'a', '--replacement', 'A'],
      configured,
    );
    t.equal(fromConfigFile.code, 0, 'the config validator accepts a good edit');
    t.ok(existsSync(join(configured, '.hist')), 'the config history folder is used');

    const rejectedByConfig = await run(
      ['replace', 'b.txt', '--pattern', 'b', '--replacement', 'BAD'],
      configured,
    );
    t.equal(rejectedByConfig.code, 2, 'the config validator rejects a bad edit');
    t.equal(readFileSync(join(configured, 'b.txt'), 'utf8'), 'b\n', 'the bad edit is rolled back');

    const overriddenByConfig = await run(
      ['replace', 'b.txt', '--pattern', 'b', '--replacement', 'BAD', '--no-validate'],
      configured,
    );
    t.equal(overriddenByConfig.code, 0, '--no-validate wins over the config');

    writeFileSync(join(configured, '.tiny-edit.json'), '{ not json');
    const brokenConfig = await run(
      ['replace', 'a.txt', '--pattern', 'A', '--replacement', 'Z'],
      configured,
    );
    t.equal(brokenConfig.code, 2, 'a malformed config is a hard error');

    section('edit - bulk and file ops', '📦');
    writeFileSync(
      join(multi, 'plan.json'),
      JSON.stringify([
        { file: 'one.txt', content: 'one\n' },
        { file: 'two.txt', content: 'two\n' },
      ]),
    );

    const bulk = await run(['bulk', 'plan.json'], multi);
    t.equal(bulk.code, 0, 'bulk exits with 0');
    t.equal(readFileSync(join(multi, 'one.txt'), 'utf8'), 'one\n', 'bulk writes the first file');
    t.equal(readFileSync(join(multi, 'two.txt'), 'utf8'), 'two\n', 'bulk writes the second file');

    await run(['copy', 'one.txt', 'nested/copy.txt'], multi);
    t.equal(
      readFileSync(join(multi, 'nested/copy.txt'), 'utf8'),
      'one\n',
      'copy creates the folders',
    );

    await run(['move', 'nested/copy.txt', 'nested/moved.txt'], multi);
    t.ok(
      readFileSync(join(multi, 'nested/moved.txt'), 'utf8') === 'one\n',
      'move renames the file',
    );

    const removed = await run(['rm', 'nested', '--recursive'], multi);
    t.equal(removed.code, 0, 'remove deletes the folder');
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testEdit;
