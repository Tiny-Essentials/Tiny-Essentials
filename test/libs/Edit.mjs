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
  statSync,
  symlinkSync,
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
    t.ok(/^\d+\.\d+\.\d+-beta$/.test(version.stdout.trim()), 'Prints a beta version');
    t.ok(help.stdout.includes(version.stdout.trim()), 'Help includes the beta version');

    section('edit - read only', '🔎');
    const project = createProject({ 'sample.txt': 'alpha\nbeta\ngamma\n' });
    dirs.push(project);

    const view = await run(['view', 'sample.txt'], project);
    t.equal(view.code, 0, 'view exits with 0');
    t.ok(view.stdout.includes('1 | alpha'), 'view prints the line numbers');

    const range = await run(['view', 'sample.txt', '--range', '2:3'], project);
    t.ok(!range.stdout.includes('alpha'), 'view honours --range');
    t.ok(range.stdout.includes('beta'), 'view keeps the requested lines');

    const stats = statSync(join(project, 'sample.txt'));
    const info = await run(['info', 'sample.txt', '--json'], project);
    t.ok(info.stderr.includes(version.stdout.trim()), 'Beta notice goes to stderr');
    const quiet = await run(['info', 'sample.txt', '--quiet'], project);
    t.equal(quiet.stderr, '', '--quiet suppresses the beta notice');
    t.equal(JSON.parse(info.stdout).lines, 3, 'info counts the lines');

    const metadata = JSON.parse(info.stdout);
    t.equal(metadata.uid, stats.uid, 'info reports owner ID');
    t.equal(metadata.gid, stats.gid, 'info reports group ID');
    t.equal(
      metadata.mode,
      (stats.mode & 0o7777).toString(8).padStart(4, '0'),
      'info reports octal permissions',
    );
    t.ok(
      quiet.stdout.includes(metadata.permissions) && metadata.permissions.length === 9,
      'info shows symbolic permissions',
    );
    for (const [key, date] of Object.entries({
      created: stats.birthtime,
      accessed: stats.atime,
      modified: stats.mtime,
      changed: stats.ctime,
    })) {
      t.equal(metadata[key], date.toISOString(), 'info reports ' + key);
    }

    const formatted = createProject({
      '.tiny-edit.json': '{"prettier":true}',
      '.prettierrc': '{"semi":false}',
      'a file.js': 'original',
      'plan.json': JSON.stringify([
        { file: 'a file.js', content: 'const a=2' },
        { file: 'b.js', content: 'const =' },
      ]),
    });
    dirs.push(formatted);
    symlinkSync(
      resolve(import.meta.dirname, '../../node_modules'),
      join(formatted, 'node_modules'),
      'junction',
    );
    const write = ['write', 'a file.js', '--content', 'const a=1'];
    const target = join(formatted, 'a file.js');
    const preview = await run([...write, '--dry-run', '--diff'], formatted);
    t.ok(preview.stdout.includes('const a = 1'), 'preview includes Prettier output');
    t.equal(readFileSync(target, 'utf8'), 'original', 'preview preserves disk');
    t.equal((await run(write, formatted)).code, 0, 'configured Prettier succeeds');
    t.equal(readFileSync(target, 'utf8'), 'const a = 1\n', 'uses project style');
    t.equal(
      (await run(['bulk', 'plan.json'], formatted)).code,
      2,
      'Prettier rejects invalid syntax',
    );
    t.equal(
      readFileSync(target, 'utf8'),
      'const a = 1\n',
      'failed bulk formatting preserves previous files',
    );
    await run([...write, '--no-prettier'], formatted);
    t.equal(readFileSync(target, 'utf8'), 'const a=1', 'formatting can be skipped');
    await run(['write', 'plain.txt', '--content', 'keep'], formatted);
    t.equal(
      readFileSync(join(formatted, 'plain.txt'), 'utf8'),
      'keep',
      'unknown formats keep the text',
    );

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

    section('edit - comments and task lists', '📝');
    const workspace = createProject({
      '.tiny-edit.json': JSON.stringify({
        comments: 'notes',
        tasks: 'lists',
        attachments: 'files',
      }),
    });
    dirs.push(workspace);
    const collection = async (...args) => {
      const result = await run([...args, '--json'], workspace);
      t.equal(result.code, 0, args.join(' ') + result.stderr);
      return JSON.parse(result.stdout);
    };
    await collection('comments', 'add', 'Preview', '--dry-run');
    t.equal(existsSync(join(workspace, 'notes')), false, 'preview creates no directory');
    const note = (await collection('comments', 'add', 'Review', '--author', 'Ana')).record;
    t.equal((await collection('comments'))[0].author, 'Ana', 'comment has an author');
    await collection('comments', 'edit', note.id, 'Reviewed');
    t.equal((await collection('comments', 'show', note.id)).text, 'Reviewed', 'updated comment');
    const source = join(workspace, 'sample.bin');
    writeFileSync(source, Buffer.from([0, 255, 127]));
    await collection('attachments', 'add', 'sample.bin', '--dry-run');
    t.ok(!existsSync(join(workspace, 'files')), 'attachment preview creates no folder');
    const file = (await collection('attachments', 'add', 'sample.bin', '--comment', note.id))
      .record;
    t.equal(
      (await collection('attachments', 'list', '--comment', note.id))[0].id,
      file.id,
      'comment attachment',
    );
    t.equal(
      (await collection('attachments', '--attachments', 'other')).length,
      0,
      'directory override',
    );
    writeFileSync(source, 'changed');
    await collection('comments', 'delete', note.id);
    await collection('attachments', 'export', file.id, 'copy.bin');
    t.equal(
      readFileSync(join(workspace, 'copy.bin')).toString('hex'),
      '00ff7f',
      'independent binary copy',
    );
    t.equal(
      (await run(['attachments', 'export', file.id, 'sample.bin'], workspace)).code,
      2,
      'reject overwrite',
    );
    t.equal(
      (await run(['attachments', 'link', file.id, '--comment', note.id], workspace)).code,
      2,
      'reject missing parent',
    );
    t.equal((await collection('comments')).length, 0, 'comment removed');

    const list = (
      await collection(
        'tasks',
        'create',
        '--title',
        'Release',
        '--description',
        'QA',
        '--author',
        'Ana',
      )
    ).record;
    t.equal(list.author, 'Ana', 'list author');
    t.equal(list.description, 'QA', 'list description');
    t.equal(new Date(list.createdAt).toISOString(), list.createdAt, 'ISO creation date');
    await collection('tasks', 'create', '--title', 'Other');
    t.equal(readdirSync(join(workspace, 'lists')).length, 2, 'one file per list');
    t.equal(
      (await collection('tasks', '--tasks', 'elsewhere')).length,
      0,
      'flag overrides configuration',
    );
    const item = (await collection('tasks', 'add', list.id, 'Build')).record.items[0];
    await collection('attachments', 'link', file.id, '--task', list.id, '--item', item.id);
    t.equal(
      (await collection('attachments', 'list', '--task', list.id))[0].target.item,
      item.id,
      'list includes item attachment',
    );
    await collection('attachments', 'unlink', file.id);
    t.equal((await collection('attachments', 'list', '--task', list.id)).length, 0, 'detached');
    await collection('attachments', 'delete', file.id, '--dry-run');
    t.equal(
      (await collection('attachments', 'show', file.id)).size,
      3,
      'delete preview preserves file',
    );
    await collection('attachments', 'delete', file.id);
    t.equal(readdirSync(join(workspace, 'files')).length, 0, 'removed metadata and payload');
    await collection('tasks', 'add', list.id, 'Publish');
    await collection('tasks', 'done', list.id, item.id);
    await collection('tasks', 'edit', list.id, item.id, 'Rebuild');
    const updated = (await collection('tasks', 'show', list.id)).items[0];
    t.equal(updated.text, 'Rebuild', 'edited item');
    t.equal(updated.done, true, 'editing preserves completion');
    t.equal(
      (await collection('tasks', 'undone', list.id, item.id)).record.items[0].done,
      false,
      'reopen item',
    );
    await collection('tasks', 'remove', list.id, item.id);
    t.equal(
      (await collection('tasks', 'show', list.id)).items[0].text,
      'Publish',
      'other item retained',
    );
    t.equal(
      (await run(['tasks', 'delete', list.id, item.id], workspace)).code,
      2,
      'reject ambiguous deletion',
    );
    t.equal((await run(['tasks', 'delete', '../other'], workspace)).code, 2, 'reject path as ID');
    await collection('tasks', 'delete', list.id, '--dry-run');
    t.equal((await collection('tasks')).length, 2, 'preview preserves both lists');
    await collection('tasks', 'delete', list.id);
    t.equal((await collection('tasks'))[0].title, 'Other', 'other list retained');
    t.equal(readdirSync(join(workspace, 'lists')).length, 1, 'deleted file removed');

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

    section('edit - regressions', 'BUG');
    const regressions = createProject({ 'a.txt': 'alpha\nbeta\ngamma\n' });
    dirs.push(regressions);

    // D1: `--matching` is a documented option of `delete`.
    const matching = await run(['delete', 'a.txt', '--matching', 'beta'], regressions);
    t.equal(matching.code, 0, 'delete accepts --matching');
    t.equal(
      readFileSync(join(regressions, 'a.txt'), 'utf8'),
      'alpha\ngamma\n',
      'delete --matching removes the line',
    );

    // D2: `--backup=<suffix>` keeps the custom suffix.
    writeFileSync(join(regressions, 'b.txt'), 'x\n');
    await run(
      ['replace', 'b.txt', '--pattern', 'x', '--replacement', 'y', '--backup=.orig'],
      regressions,
    );
    t.ok(existsSync(join(regressions, 'b.txt.orig')), '--backup=<suffix> writes the backup');
    t.equal(
      readFileSync(join(regressions, 'b.txt.orig'), 'utf8'),
      'x\n',
      '--backup=<suffix> keeps the previous content',
    );

    // D3: `write` creates the missing folders.
    const nested = await run(['write', 'deep/dir/x.txt', '--content', 'hi'], regressions);
    t.equal(nested.code, 0, 'write creates the missing folders');
    t.equal(
      readFileSync(join(regressions, 'deep/dir/x.txt'), 'utf8'),
      'hi',
      'write writes the file',
    );

    // D4: a dry run never writes the history.
    writeFileSync(join(regressions, 'c.txt'), 'q\n');
    await run(
      [
        'replace',
        'c.txt',
        '--pattern',
        'q',
        '--replacement',
        'r',
        '--dry-run',
        '--history',
        '.dry',
      ],
      regressions,
    );
    t.ok(!existsSync(join(regressions, '.dry')), '--dry-run does not write the history');

    // D5: `--json` stays parseable when `--diff` is also passed.
    const jsonDiff = await run(
      ['replace', 'c.txt', '--pattern', 'q', '--replacement', 'r', '--diff', '--json'],
      regressions,
    );
    t.equal(jsonDiff.code, 0, '--diff --json exits with 0');
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(jsonDiff.stdout);
    } catch {
      parsedJson = null;
    }
    t.ok(parsedJson !== null, '--diff --json prints only JSON');

    // D6: `write` creates an empty file instead of reporting no change.
    const empty = await run(['write', 'empty.txt', '--content', ''], regressions);
    t.equal(empty.code, 0, 'write with empty content exits with 0');
    t.ok(existsSync(join(regressions, 'empty.txt')), 'write creates an empty file');

    // D8: `copy` keeps the bytes of a binary file.
    const binary = Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x80, 0x0a, 0x00]);
    writeFileSync(join(regressions, 'bin.dat'), binary);
    await run(['copy', 'bin.dat', 'bin2.dat'], regressions);
    t.ok(
      readFileSync(join(regressions, 'bin2.dat')).equals(binary),
      'copy keeps a binary file intact',
    );

    // D9: `insert` accepts the first line of an empty file and rejects line 0.
    writeFileSync(join(regressions, 'e.txt'), '');
    const intoEmpty = await run(['insert', 'e.txt', '--line', '1', '--content', 'hi'], regressions);
    t.equal(intoEmpty.code, 0, 'insert works on an empty file');
    t.equal(readFileSync(join(regressions, 'e.txt'), 'utf8'), 'hi', 'insert writes the content');
    const lineZero = await run(['insert', 'e.txt', '--line', '0', '--content', 'x'], regressions);
    t.equal(lineZero.code, 2, 'insert rejects line 0');

    // D10: a file without a trailing newline keeps it that way.
    writeFileSync(join(regressions, 'n.txt'), 'a\nb');
    await run(['delete', 'n.txt', '--lines', '1'], regressions);
    t.equal(
      readFileSync(join(regressions, 'n.txt'), 'utf8'),
      'b',
      'delete keeps the missing trailing newline',
    );

    // D11: `$1` expands to the group and `$2` stays literal when it is missing.
    writeFileSync(join(regressions, 'g.txt'), 'foo(1)\n');
    await run(
      ['replace', 'g.txt', '--pattern', 'foo\\((\\d+)\\)', '--replacement', 'x$1y'],
      regressions,
    );
    t.equal(readFileSync(join(regressions, 'g.txt'), 'utf8'), 'x1y\n', '$1 expands to the group');

    // D12: the history listing shows the added/removed counts.
    writeFileSync(join(regressions, 'h.js'), 'a\nb\n');
    await run(
      ['replace', 'h.js', '--pattern', 'a', '--replacement', 'A', '--history', '.h'],
      regressions,
    );
    const listedRegression = await run(['history', '--history', '.h'], regressions);
    t.ok(listedRegression.stdout.includes('+1 -1'), 'history list shows the added/removed counts');

    section('edit - range and json regressions', '🧪');
    const ranges = createProject({ 'r.txt': '1\n2\n3\n4\n5\n' });
    dirs.push(ranges);

    // E1: `10:` is open ended, `:2` starts at the first line.
    const openEnded = await run(['read', 'r.txt', '--range', '3:'], ranges);
    t.equal(openEnded.stdout, '3\n4\n5\n', 'read --range 3: is open ended');

    const openStart = await run(['read', 'r.txt', '--range', ':2'], ranges);
    t.equal(openStart.stdout, '1\n2\n', 'read --range :2 starts at the first line');

    const single = await run(['read', 'r.txt', '--range', '2'], ranges);
    t.equal(single.stdout, '2\n', 'read --range 2 is a single line');

    const viewOpen = await run(['view', 'r.txt', '--range', '4:'], ranges);
    t.ok(viewOpen.stdout.includes('5 | 5'), 'view --range 4: reaches the last line');

    // E2: `create --check` never writes and exits with 1.
    const createCheck = await run(['create', 'never.txt', '--content', 'x', '--check'], ranges);
    t.equal(createCheck.code, 1, 'create --check exits with 1');
    t.ok(!existsSync(join(ranges, 'never.txt')), 'create --check does not write');

    // E3: `replace-all --json` prints only JSON.
    writeFileSync(join(ranges, 'j.js'), 'foo\n');
    const replaceAllJson = await run(
      ['replace-all', '.', '--pattern', 'foo', '--replacement', 'bar', '--json'],
      ranges,
    );
    t.equal(JSON.parse(replaceAllJson.stdout).replacements, 1, 'replace-all --json is parseable');

    // E4: `replace-all --backup=<suffix>` keeps the custom suffix.
    writeFileSync(join(ranges, 'b.js'), 'foo\n');
    await run(
      ['replace-all', '.', '--pattern', 'foo', '--replacement', 'bar', '--backup=.orig'],
      ranges,
    );
    t.ok(existsSync(join(ranges, 'b.js.orig')), 'replace-all --backup=<suffix> writes the backup');

    // E5: `search --context` prints the lines after the match too.
    writeFileSync(join(ranges, 'ctx.txt'), 'A\nNEEDLE\nB\nC\n');
    const context = await run(
      ['search', 'ctx.txt', '--pattern', 'NEEDLE', '--context', '1'],
      ranges,
    );
    t.ok(/-1- A\r?$/m.test(context.stdout), 'search --context prints the line before');
    t.ok(/-3- B\r?$/m.test(context.stdout), 'search --context prints the line after');
    t.ok(!/-4- C\r?$/m.test(context.stdout), 'search --context stops after the window');

    // E6: a change that only touches the trailing newline is still a diff.
    writeFileSync(join(ranges, 'nl-a.txt'), 'a\n');
    writeFileSync(join(ranges, 'nl-b.txt'), 'a');
    const newlineDiff = await run(['diff', 'nl-a.txt', 'nl-b.txt'], ranges);
    t.equal(newlineDiff.code, 1, 'diff detects a trailing newline change');
    t.ok(
      newlineDiff.stdout.includes('No newline at end of file'),
      'diff marks the missing newline',
    );

    // E7: `--count` must be a positive integer.
    writeFileSync(join(ranges, 'c.txt'), 'aaa\n');
    const badCount = await run(
      ['replace', 'c.txt', '--pattern', 'a', '--replacement', 'b', '--count', '0'],
      ranges,
    );
    t.equal(badCount.code, 2, 'replace --count 0 is a usage error');

    // E8: `copy`, `move` and `remove` keep `--json` parseable.
    writeFileSync(join(ranges, 'src.txt'), 'x\n');
    const copyJson = await run(['copy', 'src.txt', 'dst.txt', '--json'], ranges);
    t.equal(JSON.parse(copyJson.stdout).copied, true, 'copy --json is parseable');
    const moveJson = await run(['move', 'dst.txt', 'dst2.txt', '--json'], ranges);
    t.equal(JSON.parse(moveJson.stdout).moved, true, 'move --json is parseable');
    const removeJson = await run(['remove', 'dst2.txt', '--json'], ranges);
    t.equal(JSON.parse(removeJson.stdout).removed, true, 'remove --json is parseable');

    // E9: `history show` without an id is a usage error.
    const noId = await run(['history', 'show', '--history', '.missing'], ranges);
    t.equal(noId.code, 2, 'history show without an id fails');

    // E10: the config is read from the folder of the edited file.
    const nestedConfig = createProject({ 'pkg/a.txt': 'q\n' });
    dirs.push(nestedConfig);
    writeFileSync(
      join(nestedConfig, 'pkg', '.tiny-edit.json'),
      JSON.stringify({ history: '.hist' }),
    );
    await run(['replace', 'pkg/a.txt', '--pattern', 'q', '--replacement', 'Q'], nestedConfig);
    t.ok(existsSync(join(nestedConfig, '.hist')), 'the config next to the edited file is used');

    section('edit - newline and eol regressions', '\u{1F9F5}');
    const eol = createProject({ 'a.txt': 'a\nb' });
    dirs.push(eol);

    // F1: `--ensure-newline` must use the EOL requested by `--eol`.
    await run(
      [
        'replace',
        'a.txt',
        '--pattern',
        'a',
        '--replacement',
        'A',
        '--eol',
        'crlf',
        '--ensure-newline',
      ],
      eol,
    );
    t.equal(
      readFileSync(join(eol, 'a.txt'), 'utf8'),
      'A\r\nb\r\n',
      '--eol crlf --ensure-newline ends with CRLF, not a lone LF',
    );

    // F2: `transform sort` keeps a file without a trailing newline that way.
    writeFileSync(join(eol, 'sort.txt'), 'b\na');
    await run(['transform', 'sort.txt', '--op', 'sort'], eol);
    t.equal(
      readFileSync(join(eol, 'sort.txt'), 'utf8'),
      'a\nb',
      'transform sort keeps the missing trailing newline',
    );

    // F3: `transform unique` keeps a file without a trailing newline that way.
    writeFileSync(join(eol, 'unique.txt'), 'b\na\nb');
    await run(['transform', 'unique.txt', '--op', 'unique'], eol);
    t.equal(
      readFileSync(join(eol, 'unique.txt'), 'utf8'),
      'b\na',
      'transform unique keeps the missing trailing newline',
    );

    // F4: `transform sort` still adds the newline when the file had one.
    writeFileSync(join(eol, 'sort2.txt'), 'b\na\n');
    await run(['transform', 'sort2.txt', '--op', 'sort'], eol);
    t.equal(
      readFileSync(join(eol, 'sort2.txt'), 'utf8'),
      'a\nb\n',
      'transform sort keeps the trailing newline',
    );

    // F5: `search --context` never prints the same line twice.
    writeFileSync(join(eol, 'ctx.txt'), 'A\nN1\nB\nN2\nC\n');
    const overlap = await run(['search', 'ctx.txt', '--pattern', 'N[12]', '--context', '1'], eol);
    t.equal(
      overlap.stdout.split('\n').filter((line) => line.includes('-3- B')).length,
      1,
      'search --context prints a shared context line once',
    );

    // F6: `view --range` past the end of the file prints nothing at all.
    writeFileSync(join(eol, 'short.txt'), 'a\nb\n');
    const pastEnd = await run(['view', 'short.txt', '--range', '5:10'], eol);
    t.equal(pastEnd.code, 0, 'view --range past the end exits with 0');
    t.equal(pastEnd.stdout, '', 'view --range past the end prints no blank line');

    // F7: `copy` and `move` report a missing source without a stack trace.
    const copyMissing = await run(['copy', 'nope.txt', 'x.txt'], eol);
    t.equal(copyMissing.code, 2, 'copy of a missing source fails');
    t.ok(copyMissing.stderr.includes('File not found'), 'copy explains the missing source');
    const moveMissing = await run(['move', 'nope.txt', 'x.txt'], eol);
    t.equal(moveMissing.code, 2, 'move of a missing source fails');
    t.ok(moveMissing.stderr.includes('File not found'), 'move explains the missing source');

    section('edit - audit regressions', '🔎');
    const audit = createProject({ 'a.txt': 'a\nb\nc\n' });
    dirs.push(audit);

    // G1: `hash` with no path must not walk (and hash) the whole tree.
    const hashNoArgs = await run(['hash'], audit);
    t.equal(hashNoArgs.code, 2, 'hash with no file is a usage error');
    t.equal(hashNoArgs.stdout, '', 'hash with no file prints nothing');

    // G2: `delete` must reject a line that does not exist instead of a no-op.
    const deleteOutOfRange = await run(['delete', 'a.txt', '--lines', '99'], audit);
    t.equal(deleteOutOfRange.code, 2, 'delete --lines out of range is a usage error');
    t.equal(
      readFileSync(join(audit, 'a.txt'), 'utf8'),
      'a\nb\nc\n',
      'delete --lines out of range does not touch the file',
    );

    const deleteRangeOutOfRange = await run(['delete', 'a.txt', '--range', '50:60'], audit);
    t.equal(deleteRangeOutOfRange.code, 2, 'delete --range out of range is a usage error');

    // G3: `bulk --check` must never write and must exit with 1.
    writeFileSync(join(audit, 'bulk.txt'), 'foo\n');
    writeFileSync(
      join(audit, 'plan.json'),
      JSON.stringify([{ file: 'bulk.txt', content: 'bar\n' }]),
    );
    const bulkCheck = await run(['bulk', 'plan.json', '--check'], audit);
    t.equal(bulkCheck.code, 1, 'bulk --check exits with 1 when a file would change');
    t.equal(readFileSync(join(audit, 'bulk.txt'), 'utf8'), 'foo\n', 'bulk --check does not write');

    // G4: `replace-all` honours --eol like every other write.
    writeFileSync(join(audit, 'eol.txt'), 'foo\nbar\n');
    await run(
      ['replace-all', '.', '--pattern', 'foo', '--replacement', 'x', '--eol', 'crlf'],
      audit,
    );
    t.equal(
      readFileSync(join(audit, 'eol.txt'), 'utf8'),
      'x\r\nbar\r\n',
      'replace-all honours --eol crlf',
    );

    // G5: the documented `..` and `+` range separators are accepted.
    const dotRange = await run(['read', 'a.txt', '--range', '1..2'], audit);
    t.equal(dotRange.stdout, 'a\nb\n', 'read --range 1..2 uses the .. separator');
    const plusRange = await run(['read', 'a.txt', '--range', '1+2'], audit);
    t.equal(plusRange.stdout, 'a\nb\n', 'read --range 1+2 uses the + separator');

    section('edit - diff hunk headers', '🧵');
    const hunks = createProject({});
    dirs.push(hunks);

    // H1: a pure insertion must not emit `@@ -0,0 +N @@` for the old side; the
    // old start is the line *before* the insertion point, so `patch` and
    // `git apply` accept the header. A regression here used to print `-0,0`
    // for every insertion, which no other tool could apply.
    writeFileSync(join(hunks, 'base.txt'), 'a\nc\n');
    writeFileSync(join(hunks, 'next.txt'), 'a\nb\nc\n');
    const insertDiff = await run(['diff', 'base.txt', 'next.txt', '--context', '0'], hunks);
    t.equal(insertDiff.code, 1, 'diff of a pure insertion exits with 1');
    t.ok(
      insertDiff.stdout.includes('@@ -1,0 +2,1 @@'),
      'a pure insertion points the old side at the line before it',
    );
    t.ok(
      !insertDiff.stdout.includes('@@ -0,0'),
      'a pure insertion never emits the invalid -0,0 header',
    );

    // H2: the header of a pure deletion is symmetric.
    const deleteDiff = await run(['diff', 'next.txt', 'base.txt', '--context', '0'], hunks);
    t.ok(
      deleteDiff.stdout.includes('@@ -2,1 +1,0 @@'),
      'a pure deletion points the new side at the line before it',
    );

    // H3: a pure insertion round-trips through `patch`.
    writeFileSync(join(hunks, 'round.diff'), insertDiff.stdout);
    writeFileSync(join(hunks, 'apply.txt'), 'a\nc\n');
    const applied = await run(['patch', 'apply.txt', '--patch', 'round.diff'], hunks);
    t.equal(applied.code, 0, 'the pure-insertion diff applies');
    t.equal(
      readFileSync(join(hunks, 'apply.txt'), 'utf8'),
      'a\nb\nc\n',
      'the pure-insertion diff inserts the line in the right place',
    );

    // H4: a pure deletion round-trips through `patch`.
    writeFileSync(join(hunks, 'del.diff'), deleteDiff.stdout);
    writeFileSync(join(hunks, 'del.txt'), 'a\nb\nc\n');
    const deleted = await run(['patch', 'del.txt', '--patch', 'del.diff'], hunks);
    t.equal(deleted.code, 0, 'the pure-deletion diff applies');
    t.equal(
      readFileSync(join(hunks, 'del.txt'), 'utf8'),
      'a\nc\n',
      'the pure-deletion diff removes the line',
    );

    section('edit - audit round two', '\u{1F50E}');
    const audit2 = createProject({
      'a.txt': 'foo\n',
      'b.txt': 'foo\n',
      'c.txt': 'foo\n',
    });
    dirs.push(audit2);

    // I1: `replace-all --find <p> --replacement <r> <files...>` must only touch
    // the files it was given. The positional form used to be detected from the
    // file list, so the files were consumed as pattern/replacement and the whole
    // working tree was rewritten.
    const scoped = await run(
      ['replace-all', '--find', 'foo', '--replacement', 'bar', 'a.txt', 'b.txt'],
      audit2,
    );
    t.equal(scoped.code, 0, 'replace-all --find <files> exits with 0');
    t.equal(
      readFileSync(join(audit2, 'a.txt'), 'utf8'),
      'bar\n',
      'replace-all --find rewrites a.txt',
    );
    t.equal(
      readFileSync(join(audit2, 'b.txt'), 'utf8'),
      'bar\n',
      'replace-all --find rewrites b.txt',
    );
    t.equal(
      readFileSync(join(audit2, 'c.txt'), 'utf8'),
      'foo\n',
      'replace-all --find leaves an unlisted file alone',
    );

    // I2: the positional form still works.
    writeFileSync(join(audit2, 'd.txt'), 'foo\n');
    await run(['replace-all', 'foo', 'baz', 'd.txt'], audit2);
    t.equal(
      readFileSync(join(audit2, 'd.txt'), 'utf8'),
      'baz\n',
      'replace-all keeps the positional <pattern> <replacement> <file> form',
    );

    // I3: a hunk that deletes a line starting with `--` must apply. The parser
    // used to mistake it for a `---` file header and drop it.
    writeFileSync(join(audit2, 'sql.txt'), 'SELECT 1;\n-- comment\nSELECT 2;\n');
    writeFileSync(
      join(audit2, 'sql.diff'),
      '--- sql.txt\n+++ sql.txt\n@@ -1,3 +1,3 @@\n SELECT 1;\n--- comment\n+-- updated\n SELECT 2;\n',
    );
    const sqlPatch = await run(['patch', 'sql.txt', '--patch', 'sql.diff'], audit2);
    t.equal(sqlPatch.code, 0, 'patch applies a hunk that removes a line starting with --');
    t.equal(
      readFileSync(join(audit2, 'sql.txt'), 'utf8'),
      'SELECT 1;\n-- updated\nSELECT 2;\n',
      'patch keeps the surrounding lines when the removed line starts with --',
    );

    // I4: the same for a line starting with `++`.
    writeFileSync(join(audit2, 'plus.txt'), 'a\n++x\nb\n');
    writeFileSync(
      join(audit2, 'plus.diff'),
      '--- plus.txt\n+++ plus.txt\n@@ -1,3 +1,3 @@\n a\n-++x\n+++y\n b\n',
    );
    const plusPatch = await run(['patch', 'plus.txt', '--patch', 'plus.diff'], audit2);
    t.equal(plusPatch.code, 0, 'patch applies a hunk that removes a line starting with ++');
    t.equal(
      readFileSync(join(audit2, 'plus.txt'), 'utf8'),
      'a\n++y\nb\n',
      'patch keeps the surrounding lines when the removed line starts with ++',
    );

    // I5: an invalid --context is a usage error, not a garbage diff.
    const badContext = await run(
      ['diff', 'a.txt', '--content', 'bar\n', '--context', 'abc'],
      audit2,
    );
    t.equal(badContext.code, 2, 'diff --context <non-numeric> is a usage error');
    const badSearchContext = await run(
      ['search', 'a.txt', '--pattern', 'bar', '--context', 'abc'],
      audit2,
    );
    t.equal(badSearchContext.code, 2, 'search --context <non-numeric> is a usage error');

    // I6: `--expect 0` means "must not match".
    writeFileSync(join(audit2, 'expect.txt'), 'abc\n');
    const expectZero = await run(
      ['replace', 'expect.txt', '--pattern', 'zzz', '--replacement', 'x', '--expect', '0'],
      audit2,
    );
    t.equal(expectZero.code, 0, 'replace --expect 0 succeeds when the pattern is absent');
    t.equal(
      readFileSync(join(audit2, 'expect.txt'), 'utf8'),
      'abc\n',
      'replace --expect 0 leaves the file untouched',
    );
    const expectZeroMatch = await run(
      ['replace', 'expect.txt', '--pattern', 'a', '--replacement', 'x', '--expect', '0'],
      audit2,
    );
    t.equal(expectZeroMatch.code, 2, 'replace --expect 0 still fails when the pattern matches');

    section('edit - analysis new cases', '🔬');
    const edge = createProject({});
    dirs.push(edge);

    // J1: `--literal` must not parse `/.../` as regex flags or crash on path segments.
    writeFileSync(join(edge, 'urls.txt'), 'GET /api/users\n');
    const literalPath = await run(
      ['replace', 'urls.txt', '--pattern', '/api/users', '--replacement', '/v2/users', '--literal'],
      edge,
    );
    t.equal(literalPath.code, 0, 'replace --literal accepts slash-delimited paths');
    t.equal(
      readFileSync(join(edge, 'urls.txt'), 'utf8'),
      'GET /v2/users\n',
      'replace --literal replaces a slash-delimited path',
    );

    writeFileSync(join(edge, 'case.txt'), 'GET /API/IS\n');
    const literalFlags = await run(
      ['replace', 'case.txt', '--pattern', '/api/is', '--replacement', 'X', '--literal'],
      edge,
    );
    t.equal(
      literalFlags.code,
      2,
      'replace --literal stays case-sensitive when pattern ends with /is',
    );
    t.equal(
      readFileSync(join(edge, 'case.txt'), 'utf8'),
      'GET /API/IS\n',
      'replace --literal does not leak /is into RegExp flags',
    );

    // J2: Values starting with `-` must be accepted by value-taking flags.
    writeFileSync(join(edge, 'neg.txt'), 'x = 1\n');
    const dashVal = await run(
      ['replace', 'neg.txt', '--pattern', '1', '--replacement', '-1'],
      edge,
    );
    t.equal(dashVal.code, 0, 'replace accepts a replacement starting with -');
    t.equal(
      readFileSync(join(edge, 'neg.txt'), 'utf8'),
      'x = -1\n',
      'replace writes the negative replacement value',
    );

    // J3: `unescape` must preserve escaped backslashes like `\\n`.
    writeFileSync(join(edge, 'esc.txt'), 'X\n');
    await run(['replace', 'esc.txt', '--pattern', 'X', '--replacement', '\\\\n'], edge);
    t.equal(
      readFileSync(join(edge, 'esc.txt'), 'utf8'),
      '\\n\n',
      'replace keeps \\\\n as literal \\n instead of \\<newline>',
    );

    // J4: `--expect` must reject non-integer and empty values as usage errors.
    writeFileSync(join(edge, 'ex.txt'), 'abc\n');
    const badExpect = await run(
      ['replace', 'ex.txt', '--pattern', 'a', '--replacement', 'b', '--expect', 'abc'],
      edge,
    );
    t.equal(badExpect.code, 2, 'replace --expect <non-numeric> fails');
    t.ok(!badExpect.stderr.includes('NaN'), 'replace --expect <non-numeric> does not print NaN');
    const emptyExpect = await run(
      ['replace', 'ex.txt', '--pattern', 'z', '--replacement', 'b', '--expect='],
      edge,
    );
    t.equal(emptyExpect.code, 2, 'replace --expect= (empty) is rejected as a usage error');

    // J5: `replace-all` must enforce sandbox, --deny, --validate, --history and --glob.
    const raRepo = createProject({
      'secret.env': 'TOKEN=old\n',
      'a.js': 'foo\n',
      'b.txt': 'foo\n',
    });
    const raOutside = createProject({ 'ext.txt': 'old\n' });
    dirs.push(raRepo, raOutside);
    mkdirSync(join(raRepo, '.git'), { recursive: true });

    const raEscaped = await run(
      ['replace-all', join(raOutside, 'ext.txt'), '--pattern', 'old', '--replacement', 'new'],
      raRepo,
    );
    t.equal(raEscaped.code, 2, 'replace-all refuses paths outside the git root');
    t.equal(
      readFileSync(join(raOutside, 'ext.txt'), 'utf8'),
      'old\n',
      'replace-all leaves the outside file untouched',
    );

    const raDenied = await run(
      [
        'replace-all',
        'secret.env',
        '--pattern',
        'old',
        '--replacement',
        'new',
        '--deny',
        '**/*.env',
      ],
      raRepo,
    );
    t.equal(raDenied.code, 2, 'replace-all honours --deny');
    t.equal(
      readFileSync(join(raRepo, 'secret.env'), 'utf8'),
      'TOKEN=old\n',
      'replace-all does not rewrite a denied file',
    );

    const raValidated = await run(
      [
        'replace-all',
        'a.js',
        '--pattern',
        'foo',
        '--replacement',
        'BAD',
        '--validate',
        'sh -c "false"',
        '--history',
        '.hist',
      ],
      raRepo,
    );
    t.equal(raValidated.code, 2, 'replace-all runs --validate and rejects failed edits');
    t.equal(
      readFileSync(join(raRepo, 'a.js'), 'utf8'),
      'foo\n',
      'replace-all rolls back on failure',
    );
    t.ok(!existsSync(join(raRepo, '.hist')), 'replace-all does not record failed edits in history');

    await run(
      ['replace-all', '--glob', '*.js', '--pattern', 'foo', '--replacement', 'bar'],
      raRepo,
    );
    t.equal(
      readFileSync(join(raRepo, 'b.txt'), 'utf8'),
      'foo\n',
      'replace-all --glob *.js leaves non-matching .txt files untouched',
    );

    // J6: `create` must honour --validate, --history, --backup and --dry-run --quiet.
    const createDir = createProject({ 'exist.txt': 'orig\n' });
    dirs.push(createDir);
    const createVal = await run(
      [
        'create',
        'exist.txt',
        '--content',
        'BAD',
        '--force',
        '--validate',
        'sh -c "false"',
        '--history',
        '.hist',
        '--backup',
      ],
      createDir,
    );
    t.equal(createVal.code, 2, 'create --force runs --validate and rejects invalid writes');
    t.equal(
      readFileSync(join(createDir, 'exist.txt'), 'utf8'),
      'orig\n',
      'create --force rolls back when --validate fails',
    );
    t.ok(!existsSync(join(createDir, '.hist')), 'create does not record rolled back history');

    const createDryQuiet = await run(
      ['create', 'dryq.txt', '--content', 'hi', '--dry-run', '--quiet'],
      createDir,
    );
    t.equal(createDryQuiet.stdout, '', 'create --dry-run --quiet prints nothing to stdout');

    // J7: `bulk` must support empty files, --validate, --history, --eol and sequential edits to the same file.
    const bulkDir = createProject({ 'b1.txt': 'a\n', 'dup.txt': 'a\nb\n' });
    dirs.push(bulkDir);
    writeFileSync(
      join(bulkDir, 'empty-plan.json'),
      JSON.stringify([{ file: 'empty-bulk.txt', content: '' }]),
    );
    const bulkEmpty = await run(['bulk', 'empty-plan.json'], bulkDir);
    t.equal(bulkEmpty.code, 0, 'bulk with empty content exits with 0');
    t.ok(existsSync(join(bulkDir, 'empty-bulk.txt')), 'bulk creates an empty file');

    writeFileSync(
      join(bulkDir, 'val-plan.json'),
      JSON.stringify([{ file: 'b1.txt', content: 'BAD\n' }]),
    );
    const bulkVal = await run(
      ['bulk', 'val-plan.json', '--validate', 'sh -c "false"', '--history', '.hist'],
      bulkDir,
    );
    t.equal(bulkVal.code, 2, 'bulk runs --validate and fails when rejected');
    t.equal(
      readFileSync(join(bulkDir, 'b1.txt'), 'utf8'),
      'a\n',
      'bulk rolls back on validation failure',
    );
    t.ok(!existsSync(join(bulkDir, '.hist')), 'bulk skips history on rolled back edits');

    writeFileSync(
      join(bulkDir, 'dup-plan.json'),
      JSON.stringify([
        { file: 'dup.txt', edits: [{ op: 'replace', pattern: 'a', replacement: 'A' }] },
        { file: 'dup.txt', edits: [{ op: 'replace', pattern: 'b', replacement: 'B' }] },
      ]),
    );
    await run(['bulk', 'dup-plan.json'], bulkDir);
    t.equal(
      readFileSync(join(bulkDir, 'dup.txt'), 'utf8'),
      'A\nB\n',
      'bulk chains sequential entries targeting the same file',
    );

    // J8: `delete --lines` must support the documented `a-b` range separator.
    writeFileSync(join(edge, 'del-dash.txt'), '1\n2\n3\n');
    const delDash = await run(['delete', 'del-dash.txt', '--lines', '1-2'], edge);
    t.equal(delDash.code, 0, 'delete --lines 1-2 exits with 0');
    t.equal(
      readFileSync(join(edge, 'del-dash.txt'), 'utf8'),
      '3\n',
      'delete --lines 1-2 removes lines 1 through 2',
    );

    // J9: `patch` must accept CRLF diff files and trailing-newline markers, and `diff` must distinguish LF vs CRLF cleanly.
    writeFileSync(join(edge, 'p-crlf.txt'), 'a\nb\nc\n');
    writeFileSync(
      join(edge, 'crlf.diff'),
      '--- p-crlf.txt\r\n+++ p-crlf.txt\r\n@@ -1,3 +1,3 @@\r\n a\r\n-b\r\n+B\r\n c\r\n',
    );
    const patchCrlf = await run(['patch', 'p-crlf.txt', '--patch', 'crlf.diff'], edge);
    t.equal(patchCrlf.code, 0, 'patch applies a CRLF diff file');
    t.equal(
      readFileSync(join(edge, 'p-crlf.txt'), 'utf8'),
      'a\nB\nc\n',
      'patch updates the file from a CRLF diff',
    );

    writeFileSync(join(edge, 'nl1.txt'), 'a\nb');
    writeFileSync(join(edge, 'nl2.txt'), 'a\nb\n');
    const nlDiff = await run(['diff', 'nl1.txt', 'nl2.txt'], edge);
    writeFileSync(join(edge, 'nl.diff'), nlDiff.stdout);
    await run(['patch', 'nl1.txt', '--patch', 'nl.diff'], edge);
    t.equal(
      readFileSync(join(edge, 'nl1.txt'), 'utf8'),
      'a\nb\n',
      'patch applies a trailing-newline addition',
    );

    writeFileSync(join(edge, 'lf.txt'), 'a\nb\n');
    writeFileSync(join(edge, 'crlf.txt'), 'a\r\nb\r\n');
    const eolDiff = await run(['diff', 'lf.txt', 'crlf.txt'], edge);
    t.equal(eolDiff.code, 1, 'diff detects LF vs CRLF');
    t.ok(
      !eolDiff.stdout.includes('-b\n+b'),
      'diff does not emit an identical -b/+b hunk when only line endings differ',
    );

    // J10: `transform` must preserve CRLF in trim-lines/trim-blank-lines and preserve trailing spaces in ensure-newline/strip-newline.
    writeFileSync(join(edge, 'tl.txt'), ' a \r\n b \r\n');
    await run(['transform', 'tl.txt', '--op', 'trim-lines'], edge);
    t.equal(
      readFileSync(join(edge, 'tl.txt'), 'utf8'),
      'a\r\nb\r\n',
      'transform trim-lines preserves CRLF line endings',
    );

    writeFileSync(join(edge, 'tbl.txt'), 'a\r\nb\r\n\r\n');
    await run(['transform', 'tbl.txt', '--op', 'trim-blank-lines'], edge);
    t.equal(
      readFileSync(join(edge, 'tbl.txt'), 'utf8'),
      'a\r\nb\r\n',
      'transform trim-blank-lines preserves CRLF line endings',
    );

    writeFileSync(join(edge, 'en.txt'), 'hello   ');
    await run(['transform', 'en.txt', '--op', 'ensure-newline'], edge);
    t.equal(
      readFileSync(join(edge, 'en.txt'), 'utf8'),
      'hello   \n',
      'transform ensure-newline preserves trailing spaces on the line',
    );

    writeFileSync(join(edge, 'sn.txt'), 'hello   \n');
    await run(['transform', 'sn.txt', '--op', 'strip-newline'], edge);
    t.equal(
      readFileSync(join(edge, 'sn.txt'), 'utf8'),
      'hello   ',
      'transform strip-newline preserves trailing spaces on the line',
    );

    // J11: `apply` operations must guard missing `content` on `prepend` and missing `pattern` on `replace`.
    writeFileSync(join(edge, 'op-prep.txt'), 'body\n');
    writeFileSync(join(edge, 'op-prep.json'), JSON.stringify([{ op: 'prepend' }]));
    await run(['apply', 'op-prep.txt', '--ops', 'op-prep.json'], edge);
    t.equal(
      readFileSync(join(edge, 'op-prep.txt'), 'utf8'),
      'body\n',
      'apply prepend without content does not insert literal undefined',
    );

    writeFileSync(join(edge, 'op-rep.txt'), 'hello\n');
    writeFileSync(join(edge, 'op-rep.json'), JSON.stringify([{ op: 'replace', replacement: 'X' }]));
    const missingPatternOp = await run(['apply', 'op-rep.txt', '--ops', 'op-rep.json'], edge);
    t.equal(missingPatternOp.code, 2, 'apply replace without pattern fails with exit 2');
    t.equal(
      readFileSync(join(edge, 'op-rep.txt'), 'utf8'),
      'hello\n',
      'apply replace without pattern leaves the file untouched',
    );

    // J12: `append` and `prepend` must respect CRLF and `--encoding`.
    writeFileSync(join(edge, 'crlf-app.txt'), 'a\r\nb');
    await run(['append', 'crlf-app.txt', '--content', 'c'], edge);
    t.equal(
      readFileSync(join(edge, 'crlf-app.txt'), 'utf8'),
      'a\r\nb\r\nc',
      'append uses CRLF separator on CRLF files',
    );

    writeFileSync(join(edge, 'crlf-pre.txt'), 'a\r\nb\r\n');
    await run(['prepend', 'crlf-pre.txt', '--content', 'top'], edge);
    t.equal(
      readFileSync(join(edge, 'crlf-pre.txt'), 'utf8'),
      'top\r\na\r\nb\r\n',
      'prepend uses CRLF separator on CRLF files',
    );

    writeFileSync(join(edge, 'latin.txt'), Buffer.from('caf\xe9\n', 'latin1'));
    await run(['append', 'latin.txt', '--content', 'ok\n', '--encoding', 'latin1'], edge);
    t.equal(
      readFileSync(join(edge, 'latin.txt')).toString('latin1'),
      'caf\xe9\nok\n',
      'append reads the existing file using --encoding',
    );

    // J13: `remove` with multiple files and `--json` must emit valid JSON, and must remove broken symlinks.
    writeFileSync(join(edge, 'r1.txt'), '1');
    writeFileSync(join(edge, 'r2.txt'), '2');
    const rmMultiJson = await run(['remove', 'r1.txt', 'r2.txt', '--json'], edge);
    let rmParsed = null;
    try {
      rmParsed = JSON.parse(rmMultiJson.stdout);
    } catch {
      rmParsed = null;
    }
    t.ok(rmParsed !== null, 'remove <multiple> --json emits valid JSON');

    symlinkSync(join(edge, 'does-not-exist'), join(edge, 'broken-link'));
    const rmBroken = await run(['remove', 'broken-link'], edge);
    t.equal(rmBroken.code, 0, 'remove deletes a broken symlink');

    // J14: Sandbox CLI `--root` must resolve relative to cwd even when `.tiny-edit.json` sets `sandbox.root`,
    // and `copy` must check `.tiny-edit.json` next to the destination.
    const mono = createProject({
      'pkgA/.tiny-edit.json': JSON.stringify({ sandbox: { root: '.' } }),
      'pkgA/a.txt': 'old\n',
      'pkg/.tiny-edit.json': JSON.stringify({ sandbox: { deny: ['**/*.secret'] } }),
      'src.txt': 'secret\n',
    });
    dirs.push(mono);
    mkdirSync(join(mono, '.git'), { recursive: true });

    const cliRoot = await run(
      ['replace', 'pkgA/a.txt', '--pattern', 'old', '--replacement', 'new', '--root', 'pkgA'],
      mono,
    );
    t.equal(cliRoot.code, 0, 'CLI --root resolves relative to cwd despite config sandbox.root');

    const copyDenied = await run(['copy', 'src.txt', 'pkg/out.secret'], mono);
    t.equal(copyDenied.code, 2, 'copy enforces .tiny-edit.json sandbox rules at destination');
    t.ok(!existsSync(join(mono, 'pkg/out.secret')), 'copy does not write to denied destination');

    // J15: Validation rollback on a newly created file must remove the file instead of leaving it empty.
    const writeNewVal = await run(
      ['write', 'brand-new.txt', '--content', 'BAD', '--validate', 'sh -c "false"'],
      edge,
    );
    t.equal(writeNewVal.code, 2, 'write rejects new file when --validate fails');
    t.ok(!existsSync(join(edge, 'brand-new.txt')), 'write removes newly created file on rollback');

    // J16: `search` must honour `--find` and `<dir> <glob>` filters.
    const searchDir = createProject({ 'sub/x.js': 'NEEDLE\n', 's.txt': 'FINDME\n' });
    dirs.push(searchDir);

    const searchSubGlob = await run(['search', 'sub', '*.js', '--pattern', 'NEEDLE'], searchDir);
    t.equal(searchSubGlob.code, 0, 'search <dir> <glob> matches files inside <dir>');

    const searchFind = await run(['search', 's.txt', '--find', 'FINDME'], searchDir);
    t.equal(searchFind.code, 0, 'search accepts --find as an alias for --pattern');

    // J17: `history` must honour `.tiny-edit.json` `history` directory and reject invalid `--limit`.
    const histCfg = createProject({
      '.tiny-edit.json': JSON.stringify({ history: '.my-hist' }),
      'f.txt': 'a\n',
    });
    dirs.push(histCfg);
    await run(['replace', 'f.txt', '--pattern', 'a', '--replacement', 'b'], histCfg);
    const histReadCfg = await run(['history', '--json'], histCfg);
    t.equal(
      JSON.parse(histReadCfg.stdout).length,
      1,
      'history reads the directory configured in .tiny-edit.json',
    );
    const histBadLimit = await run(['history', '--limit', 'abc'], histCfg);
    t.equal(histBadLimit.code, 2, 'history --limit <non-numeric> is a usage error');

    // J18: `insert` and `replace-block` with `--content-from` ending in `\n` must not insert an extra blank line.
    writeFileSync(join(edge, 'ins-file.txt'), 'a\nc\n');
    writeFileSync(join(edge, 'snip.txt'), 'b\n');
    await run(['insert', 'ins-file.txt', '--line', '1', '--content-from', 'snip.txt'], edge);
    t.equal(
      readFileSync(join(edge, 'ins-file.txt'), 'utf8'),
      'a\nb\nc\n',
      'insert --content-from with trailing newline does not add an extra blank line',
    );

    writeFileSync(join(edge, 'rb-file.txt'), 'a\nold\nc\n');
    await run(
      ['replace-block', 'rb-file.txt', '--range', '2:2', '--content-from', 'snip.txt'],
      edge,
    );
    t.equal(
      readFileSync(join(edge, 'rb-file.txt'), 'utf8'),
      'a\nb\nc\n',
      'replace-block --content-from with trailing newline does not add an extra blank line',
    );
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testEdit;
