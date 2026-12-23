import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { TestRunner, section } from './_helpers.mjs';
import checkExports from '../../dist/v1/bin/checkExports.mjs';
import syncExports from '../../dist/v1/bin/syncExports.mjs';
import checkSince, { events as checkEvents } from '../../dist/v1/bin/checkSince.mjs';
import removeSince, { events as removeEvents } from '../../dist/v1/bin/removeSince.mjs';
import edit, { attachments, comments, tasks } from '../../dist/v1/bin/edit/index.mjs';
import traceUsage from '../../dist/v1/bin/traceUsage/index.mjs';
import verifyHash from '../../dist/v1/bin/verifyHash.mjs';
import fork from '../../dist/v1/bin/fork.mjs';

export default async function runTests() {
  const t = new TestRunner('bin APIs');
  const cwd = mkdtempSync(join(tmpdir(), 'tiny-bin-api-'));
  try {
    section('package imports', '📦');
    const missingImports = spawnSync(
      process.execPath,
      [
        '--import',
        './test/registerWebTemplatesResolver.mjs',
        '--input-type=module',
        '-e',
        `
          import assert from 'node:assert/strict';
          for (const name of ['tiny-missing-test-package', new URL('./missing.mjs', import.meta.url)]) {
            await assert.rejects(import(name), { code: 'ERR_MODULE_NOT_FOUND' });
          }
        `,
      ],
      { cwd: new URL('../../', import.meta.url), timeout: 5000, encoding: 'utf8' },
    );
    t.equal(
      missingImports.status,
      0,
      'missing packages and file URLs fail without recursive lookup',
    );

    const imports = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
          import assert from 'node:assert/strict';
          import { readFileSync } from 'node:fs';
          const { entrypoints } = JSON.parse(readFileSync('dist/api.json', 'utf8'));
          const names = [
            'checkExports', 'syncExports', 'checkSince', 'removeSince',
            'edit', 'traceUsage', 'browse', 'verifyHash', 'fork', 'jsdoc',
          ];
          for (const name of names) {
            const path = 'tiny-essentials/bin/' + name;
            const api = await import(path);
            assert.ok(api.default);
            assert.equal(api.default, api[name === 'jsdoc' ? 'JsdocManager' : name]);
            assert.equal(api, await import(path + '.mjs'));
            const entry = entrypoints['./bin/' + name];
            assert.ok(entry.doc);
            const symbols = Object.keys(api).filter(key => key !== 'default');
            assert.deepEqual(entry.symbols.sort(), symbols.sort());
          }
          const { bin } = JSON.parse(readFileSync('package.json', 'utf8'));
          for (const script of Object.values(bin)) await import('./' + script);
          const { checkExports } = await import('tiny-essentials/bin/checkExports');
          assert.ok((await checkExports()).ok);
          assert.equal(process.exitCode, undefined);
        `,
      ],
      { encoding: 'utf8', cwd: new URL('../../', import.meta.url) },
    );
    t.equal(imports.status, 0, 'imports leave the process exit code alone');
    t.equal(imports.stdout, '', 'imports and API calls produce no terminal output');
    t.equal(imports.stderr, '', 'imports and API calls produce no diagnostics');

    const file = join(cwd, 'sample.mjs');
    const original = '/** Reads a value. */\nexport function read() { return 1; }\n';
    writeFileSync(file, original);
    const manifest = join(cwd, 'package.json');
    writeFileSync(
      manifest,
      JSON.stringify({ name: 'fixture', version: '1.0.0', exports: { '.': './missing.mjs' } }),
    );
    mkdirSync(join(cwd, 'build'));
    writeFileSync(
      join(cwd, 'build', 'exports.json'),
      JSON.stringify({ '.': { import: './sample.mjs' } }),
    );
    t.ok(syncExports({ cwd }).changed, 'detects stale exports');
    t.equal((await checkExports({ cwd })).ok, false, 'preview leaves broken manifest intact');
    t.ok(syncExports({ cwd, write: true }).written, 'updates manifest');
    t.ok((await checkExports({ cwd })).ok, 'validates written exports');
    t.equal(syncExports({ cwd }).changed, false, 'second pass is clean');

    section('release tags', '🔎');
    const checker = fileURLToPath(new URL('../../dist/v1/bin/checkSince.mjs', import.meta.url));
    const probe = (env) =>
      spawnSync(process.execPath, [checker, '--json'], { cwd, encoding: 'utf8', env });
    const outside = probe({ ...process.env, GIT_CEILING_DIRECTORIES: tmpdir(), LC_ALL: 'C' });
    t.equal(outside.status, 2, 'outside a repository exits with 2');
    t.match(outside.stderr, /not a git repository/i, 'preserves Git diagnostics');
    const bare = join(cwd, 'bare.git');
    execFileSync('git', ['init', '--bare', '--quiet', bare], { cwd });
    const noTree = probe({ ...process.env, GIT_DIR: bare });
    t.equal(noTree.status, 2, 'bare repository exits with 2');
    t.match(noTree.stderr, /Git working tree/, 'rejects a repository without a working tree');
    const emptyPath = join(cwd, 'empty');
    mkdirSync(emptyPath);
    const isolated = { ...process.env, PATH: emptyPath };
    const missingGit = probe(isolated);
    t.equal(missingGit.status, 2, 'missing Git exits with 2');
    t.equal(missingGit.stdout, '', 'failed probe emits no JSON');
    t.match(missingGit.stderr, /Git executable not found/, 'reports missing Git');
    if (process.platform !== 'win32') {
      writeFileSync(join(emptyPath, 'git'), '', { mode: 0o600 });
      const denied = probe(isolated);
      t.equal(denied.status, 2, 'blocked Git exits with 2');
      t.match(denied.stderr, /Permission denied.*EACCES/, 'reports execution permissions');
    }
    execFileSync('git', ['init', '--quiet'], { cwd });
    const options = { cwd, query: { name: 'read' } };
    for (const [run, channel, phase] of [
      [checkSince, checkEvents, 'resolve'],
      [removeSince, removeEvents, 'preview'],
    ]) {
      const callbacks = [];
      const updates = [];
      let start;
      const listener = (context, update) => {
        if (context === start) updates.push(update);
      };
      channel.once('start', (context) => {
        start = context;
      });
      channel.on('progress', listener);
      try {
        const report = run({ ...options, fix: true, onProgress: (item) => callbacks.push(item) });
        t.deepEqual(callbacks, report.progress, phase + ' callback matches report');
        t.deepEqual(updates, callbacks, phase + ' events share the invocation context');
        t.equal(updates[0].percentage, 0, phase + ' starts at zero');
        t.equal(updates.at(-1).phase, phase, 'reports ' + phase + ' phase');
        t.equal(updates.at(-1).percentage, 100, phase + ' completes');
      } finally {
        channel.off('progress', listener);
      }
    }
    t.equal(checkSince(options).missing.length, 1, 'reports undocumented declaration');
    t.equal(checkSince({ ...options, fix: true }).changes.length, 1, 'previews fix');
    t.equal(readFileSync(file, 'utf8'), original, 'fix preview leaves source intact');
    checkSince({ ...options, fix: true, write: true });
    t.ok(checkSince(options).ok, 'written tag satisfies checker');
    t.equal(removeSince({ cwd, query: { name: 'other' } }).total, 0, 'removal respects filters');
    t.equal(removeSince(options).total, 1, 'previews removal');
    t.ok(checkSince(options).ok, 'preview preserves tag');
    section('terminal output', '📣');
    const root = new URL('../../', import.meta.url);
    const { bin } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
    const commands = {
      'tiny-check-exports': [],
      'tiny-sync-exports': ['--check'],
      'tiny-check-since': [],
      'tiny-remove-since': ['--dry-run'],
      'tiny-jsdoc': ['sample.mjs', 'list'],
      'tiny-trace-usage': ['sample.mjs', '-f', 'read'],
      'tiny-edit': ['view', 'sample.mjs'],
      'tiny-verify-hash': ['build', 'build'],
      'tiny-essentials-fork': ['--out-dir=vendor-cli', 'v1/basics/objChecker'],
    };
    for (const [command, args] of Object.entries(commands)) {
      const script = fileURLToPath(new URL(bin[command], root));
      const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
      t.equal(result.status, 0, command + ' succeeds with redirected output');
      t.ok(result.stdout.trim().length > 0, command + ' prints its normal report');
      const env = { ...process.env, FORCE_COLOR: '1' };
      delete env.NO_COLOR;
      const run = (...flags) =>
        spawnSync(process.execPath, [script, ...args, ...flags], { cwd, encoding: 'utf8', env });
      const plain = run('--no-color');
      const styled = run();
      if (command === 'tiny-jsdoc') {
        const disabled = spawnSync(process.execPath, ['--no-warnings', script, ...args], {
          cwd,
          encoding: 'utf8',
          env: { ...env, NO_COLOR: '1' },
        });
        t.equal(disabled.status, 0, 'tiny-jsdoc succeeds with NO_COLOR');
        t.equal(disabled.stdout, plain.stdout, 'NO_COLOR disables ANSI in the JSDoc report');
        t.equal(disabled.stderr, plain.stderr, 'NO_COLOR disables ANSI in the beta banner');
      }
      t.equal(plain.status, 0, command + ' succeeds without color');
      t.equal(styled.status, 0, command + ' succeeds with color');
      const output = plain.stdout + plain.stderr;
      const ansi = styled.stdout + styled.stderr;
      t.equal(stripVTControlCharacters(output), output, command + ' disables ANSI');
      t.ok(stripVTControlCharacters(ansi) !== ansi, command + ' emits ANSI');
      if (command === 'tiny-essentials-fork') continue;
      const json = run(command === 'tiny-sync-exports' ? '--stdout' : '--json');
      t.equal(json.status, 0, command + ' succeeds in JSON mode');
      t.ok(JSON.parse(json.stdout), command + ' emits parseable JSON even with forced color');
    }

    t.equal(removeSince({ ...options, write: true }).total, 1, 'removes selected tag');
    t.equal(checkSince(options).missing.length, 1, 'removal visible on next scan');

    {
      section('Markdown release history', '📖');
      const page = join(cwd, 'Guide.md');
      const body =
        '\uFEFF---\r\nlayout: guide\r\n---\r\n# Guide\r\n\r\n```js\r\n' +
        readFileSync(file, 'utf8') +
        '\r\n```\r\n';
      writeFileSync(page, body);
      const docs = { cwd, query: { kind: ['markdown'] } };
      t.equal(checkSince(docs).missing[0].line, 4, 'locates title after front matter');
      t.equal(
        checkSince({ ...docs, fix: true }).changes[0].version,
        '1.0.0',
        'uses package before the first commit',
      );
      t.equal(readFileSync(page, 'utf8'), body, 'preview preserves Markdown');
      const git = (...args) => execFileSync('git', args, { cwd });
      git('add', 'Guide.md');
      git(
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.org',
        'commit',
        '-qm',
        'Introduce guide',
      );
      git('tag', 'v0.2.0');
      const plan = checkSince({ ...docs, fix: true, write: true });
      t.equal(plan.changes[0].version, '0.2.0', 'resolves first release of document');
      t.ok(
        readFileSync(page, 'utf8').includes('# Guide\r\n\r\n<!-- ' + '@since — v0.2.0 -->'),
        'places release after title',
      );
      t.ok(checkSince(docs).ok, 'document check is idempotent');
      t.equal(removeSince({ cwd, query: { name: 'Other' } }).total, 0, 'respects document name');
      t.equal(removeSince(docs).total, 1, 'previews header removal');
      t.equal(removeSince({ ...docs, write: true }).total, 1, 'removes header');
      t.equal(readFileSync(page, 'utf8'), body, 'restores original bytes');
      const markdownFormat = '**Desde [v{version}]**';
      const custom = { ...docs, markdownFormat };
      const remover = fileURLToPath(new URL('../../dist/v1/bin/removeSince.mjs', import.meta.url));
      const args = ['--markdown-format', markdownFormat, '--kind', 'markdown'];
      execFileSync(process.execPath, [checker, ...args, '--fix'], { cwd });
      t.ok(
        readFileSync(page, 'utf8').includes('**Desde [v0.2.0]**'),
        'CLI writes literal Markdown',
      );
      t.ok(checkSince(custom).ok, 'recognizes the custom format');
      t.equal(
        checkSince({ ...custom, fix: true }).changes.length,
        0,
        'custom format is idempotent',
      );
      t.equal(removeSince(docs).total, 0, 'default removal leaves custom lines intact');
      t.equal(removeSince(custom).total, 1, 'custom removal previews one line');
      execFileSync(process.execPath, [remover, ...args], { cwd });
      t.equal(readFileSync(page, 'utf8'), body, 'CLI removes the custom line only');
      for (const command of [checker, remover]) {
        for (const invalid of ['Missing', '{version} {version}', 'Since\n{version}']) {
          const run = spawnSync(process.execPath, [command, '--markdown-format', invalid], { cwd });
          t.equal(run.status, 2, 'rejects invalid Markdown format');
        }
      }
      const js = { ...options, extensions: ['mjs'], markdownFormat, write: true };
      checkSince({ ...js, fix: true });
      t.ok(readFileSync(file, 'utf8').includes('@since'), 'JavaScript still uses JSDoc');
      t.equal(removeSince(js).total, 1, 'custom Markdown option preserves JS removal');
      const untitled = join(cwd, 'notes.markdown');
      const sample = '```md\n# Example\n' + readFileSync(page, 'utf8') + '\n```';
      writeFileSync(untitled, sample);
      const notes = { cwd, extensions: ['markdown'], write: true };
      t.equal(
        checkSince({ ...notes, fix: true }).changes[0].symbol,
        'notes',
        'uses basename without title',
      );
      removeSince(notes);
      t.equal(readFileSync(untitled, 'utf8'), sample, 'preserves fenced example');
    }

    section('TinyFork CLI', '🍴');
    const forkScript = fileURLToPath(new URL(bin['tiny-essentials-fork'], root));
    const forkEnv = { ...process.env, FORCE_COLOR: '1' };
    // Node 20 warns on stderr even when NO_COLOR is an empty string.
    delete forkEnv.NO_COLOR;
    const runFork = (...args) =>
      spawnSync(process.execPath, [forkScript, ...args], {
        cwd,
        encoding: 'utf8',
        env: forkEnv,
      });
    const help = runFork('--help', 'basics/array');
    t.equal(help.status, 0, 'help succeeds');
    t.ok(help.stdout.includes('basics/array'), 'help shows real targets');
    for (const [arg, stream] of [
      ['--help', 'stdout'],
      ['--unknown', 'stderr'],
    ]) {
      const styled = runFork(arg)[stream];
      const plain = stripVTControlCharacters(styled);
      t.ok(styled !== plain, arg + ' uses ANSI styles');
      t.equal(runFork(arg, '--no-color')[stream], plain, arg + ' supports plain text');
    }
    for (const args of [
      [],
      ['--out-dir=', 'basics/array'],
      ['--unknown', 'basics/array'],
      ['basics/array/multiplyArrayBlocks,missing'],
      ['v0/basics/array'],
    ]) {
      t.equal(runFork(...args).status, 1, 'rejects invalid input ' + args.join(' '));
    }
    t.ok(!existsSync(join(cwd, 'vendor')), 'help and invalid inputs write nothing');
    const combined = runFork(
      '--out-dir=modules=test',
      'v1/basics/array/multiplyArrayBlocks',
      'libs/html/TinyHtml',
      'libs/array/TinyArrayComparator/generateHash',
    );
    t.equal(combined.status, 0, 'extracts multiple targets');
    t.ok(combined.stdout.includes('\x1b['), 'extraction report uses ANSI styles');
    const generated = (file) => import(pathToFileURL(join(cwd, 'modules=test', file)).href);
    const array = await generated('basics/array.mjs');
    t.deepEqual(
      Object.keys(array),
      ['diffArrayList', 'multiplyArrayBlocks'],
      'later imports expand an earlier selection',
    );
    await generated('libs/html/TinyHtml.mjs');
    const comparator = await generated('libs/array/TinyArrayComparator.mjs');
    t.ok(comparator.generateHash([1]), 'detached static method runs');

    section('TinyFork dependencies', '📦');
    const executable = 'dist/v1/bin/TinyFork.mjs';
    const cli = join(cwd, executable);
    for (const dir of ['src', 'dist']) {
      mkdirSync(join(cwd, dir, 'v1/bin'), { recursive: true });
      writeFileSync(
        join(cwd, dir, 'v1/bin/BinEvents.mjs'),
        readFileSync(new URL('dist/v1/bin/BinEvents.mjs', root)),
      );
    }
    mkdirSync(join(cwd, 'dist/v1/bin/shared'), { recursive: true });
    mkdirSync(join(cwd, 'dist/v1/basics'), { recursive: true });
    for (const file of [
      executable,
      'dist/v1/bin/shared/style.mjs',
      'dist/v1/bin/shared/isMain.mjs',
      'dist/v1/basics/objChecker.mjs',
    ]) {
      writeFileSync(join(cwd, file), readFileSync(new URL(file, root)));
    }
    for (const [mode, dir] of [
      ['development', 'src'],
      ['production', 'dist'],
    ]) {
      const probe = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
        import { events } from './${executable}';
        import { binEvents } from './${dir}/v1/bin/BinEvents.mjs';
        if (events !== binEvents.fork) process.exitCode = 1;
      `,
        ],
        { cwd, env: { ...process.env, NODE_ENV: mode }, encoding: 'utf8' },
      );
      t.equal(probe.status, 0, mode + ' loads the ' + dir + ' emitter');
    }
    writeFileSync(join(cwd, 'dist/v1/sample.mjs'), original);
    const parser = join(cwd, 'node_modules/@babel/parser');
    mkdirSync(parser, { recursive: true });
    writeFileSync(join(parser, 'index.js'), 'exports.parse = () => {};');
    const missing = spawnSync(process.execPath, [cli, 'v1/sample'], { cwd, encoding: 'utf8' });
    t.equal(missing.status, 1, 'missing dependencies fail extraction');
    t.ok(
      missing.stderr.trim().endsWith('npm install @babel/traverse @babel/generator @babel/types'),
      'suggests installing only missing Babel packages',
    );

    section('source and files', '📄');
    const trace = traceUsage(['sample.mjs'], { cwd, functions: ['read'] });
    t.equal(trace.files[0].declarations[0].name, 'read', 'traces named entry');
    const reference = join(cwd, 'reference');
    const target = join(cwd, 'target');
    mkdirSync(reference);
    mkdirSync(target);
    const copy = join(target, 'sample.mjs');
    writeFileSync(join(reference, 'sample.mjs'), original);
    writeFileSync(copy, original);
    const ops = [{ op: 'replace', pattern: 'return 1', replacement: 'return 2', literal: true }];
    t.ok(edit(copy, ops).source.includes('return 2'), 'previews replacement');
    t.equal((await verifyHash(reference, target)).summary.identical, 1, 'preview preserves hash');
    t.ok(edit(copy, ops, { write: true }).written, 'writes edits');
    t.equal(
      (await verifyHash(reference, target, { diff: false })).summary.different,
      1,
      'detects change',
    );

    section('tiny-edit comments and tasks', '📝');
    const dir = join(cwd, 'records');
    const optionsForRecords = { dir, author: 'Ana', write: true };
    const notes = comments(optionsForRecords);
    const lists = tasks(optionsForRecords);
    comments({ dir }).add('Preview');
    tasks({ dir }).create('Preview');
    t.ok(!existsSync(dir), 'previews create no files');
    const note = notes.add('Review');
    t.equal(notes.edit(note.id, 'Reviewed').author, 'Ana', 'editing preserves attribution');
    comments({ dir }).delete(note.id);
    t.equal(notes.show(note.id).text, 'Reviewed', 'preview preserves comment');
    const list = lists.create('Release', 'QA');
    t.equal(lists.list().length, 1, 'list ignores comments in the same directory');
    const item = lists.add(list.id, 'Build').items[0];
    t.ok(tasks({ dir }).done(list.id, item.id).items[0].done, 'preview returns updated item');
    t.ok(!lists.show(list.id).items[0].done, 'preview leaves saved item unchecked');
    const files = attachments({ ...optionsForRecords, tasks: dir });
    const sample = join(cwd, 'attachment.txt');
    writeFileSync(sample, 'example');
    attachments({ dir }).add(sample);
    t.equal(files.list().length, 0, 'preview does not save attachments');
    const attached = files.add(sample);
    files.link(attached.id, { task: list.id });
    t.equal(
      files.list({ task: list.id })[0].name,
      'attachment.txt',
      'attach independent file to list',
    );
    files.delete(attached.id);
    const taskOutput = execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL('dist/v1/bin/edit.mjs', root)),
        'tasks',
        'done',
        list.id,
        item.id,
        '--tasks',
        dir,
        '--quiet',
        '--json',
      ],
      { cwd, encoding: 'utf8' },
    );
    t.ok(JSON.parse(taskOutput).record.items[0].done, 'CLI reads lists created by the API');
    t.ok(lists.edit(list.id, item.id, 'Rebuild').items[0].done, 'API sees CLI changes');
    t.ok(!lists.undone(list.id, item.id).items[0].done, 'API reopens item');
    t.equal(lists.remove(list.id, item.id).items.length, 0, 'API removes item');
    lists.delete(list.id);
    t.equal(lists.list().length, 0, 'API deletes list');
    t.equal(notes.list().length, 1, 'list deletion preserves comments');
    notes.delete(note.id);
    t.equal(notes.list().length, 0, 'API deletes comment');

    const outDir = join(cwd, 'vendor');
    const targets = ['v1/basics/objChecker'];
    const preview = await fork(targets, { outDir });
    t.ok(preview.files.length > 0 && !existsSync(outDir), 'fork preview generates code in memory');
    const saved = await fork(targets, { outDir, write: true });
    t.equal(
      readFileSync(join(outDir, saved.files[0].path), 'utf8'),
      preview.files[0].code,
      'fork saves generated code',
    );
    t.ok(existsSync(join(outDir, 'LICENSE')), 'fork includes license');
    t.ok(
      !existsSync(join(outDir, 'Unicode-LICENSE.txt')),
      'unrelated modules omit Unicode license',
    );
    const emojiDir = join(cwd, 'emoji');
    const emojiPreview = await fork(['regexp/Emoji'], { outDir: emojiDir });
    t.deepEqual(
      emojiPreview.licenses,
      ['LICENSE', 'Unicode-LICENSE.txt'],
      'preview lists both licenses',
    );
    t.ok(!existsSync(emojiDir), 'preview writes no licenses');
    const emojiRun = runFork('--out-dir=emoji', 'v1/regexp/Emoji/extractEmojis');
    t.equal(emojiRun.status, 0, 'extracts a single emoji export');
    t.ok(emojiRun.stdout.includes('Unicode-LICENSE.txt'), 'CLI reports Unicode license');
    for (const name of emojiPreview.licenses) {
      const original = name === 'LICENSE' ? name : 'src/v1/regexp/_/' + name;
      t.equal(
        readFileSync(join(emojiDir, name), 'utf8'),
        readFileSync(new URL(original, root), 'utf8'),
        'copies ' + name,
      );
    }
    const emoji = await import(pathToFileURL(join(emojiDir, 'regexp/Emoji.mjs')).href);
    t.deepEqual(emoji.extractEmojis('Hi 👩🏽‍💻'), ['👩🏽‍💻'], 'forked emoji data works');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
  return t.summary();
}
