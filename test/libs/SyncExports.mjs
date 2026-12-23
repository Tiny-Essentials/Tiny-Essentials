/*
 * Covers `src/v1/bin/syncExports.mjs`, the `tiny-sync-exports` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` when `package.json` is up to date (or was updated), `1` when
 * `--check` finds a stale file and `2` when the command itself cannot run.
 */

import { execFile } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';

const BIN = resolve(import.meta.dirname, '../../dist/v1/bin/syncExports.mjs');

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
 * Creates a throwaway project with the given `exports` map.
 *
 * @param {Record<string, unknown>} exportsField - The `exports` field to write.
 * @returns {{ dir: string, pkg: string, source: string }} The project paths.
 */
const createProject = (exportsField) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-sync-exports-'));
  const pkg = join(dir, 'package.json');
  const source = join(dir, 'build', 'exports.json');

  mkdirSync(join(dir, 'build'), { recursive: true });
  writeFileSync(pkg, JSON.stringify({ name: 'fixture', exports: {} }, null, 2));
  writeFileSync(source, JSON.stringify(exportsField, null, 2));

  return { dir, pkg, source };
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
    const project = createProject({
      '.': { types: './a.d.mts', require: './a.cjs', import: './a.mjs' },
      './libs/Thing': { types: './b.d.mts', require: './b.cjs', import: './b.mjs' },
    });
    dirs.push(project.dir);

    const write = await run([project.dir]);
    t.equal(write.code, 0, 'Exits with 0 when it writes the file');

    const written = JSON.parse(readFileSync(project.pkg, 'utf8'));
    t.ok(written.exports['./libs/Thing.js'], 'Adds the .js alias');
    t.ok(written.exports['./libs/Thing'], 'Keeps the original entry');
    t.ok(!written.exports['..js'], 'Never aliases the root');
    t.equal(
      written.exports['./libs/Thing.js'].import,
      './b.mjs',
      'Points the alias to the same target',
    );

    section('sync-exports - compact entries', '📦');
    const compact = createProject({
      '.': { $module: './dist/index' },
      './tool': { $esm: './dist/tool' },
      './media': { $universal: './dist/{env}/index' },
      './extra': './extra.js',
      './media/Browser': { $variant: './dist/Browser/index' },
      './media/Node.js': './custom.cjs',
    });
    dirs.push(compact.dir);
    const compactPreview = await run([compact.dir, '--stdout']);
    t.equal(compactPreview.code, 0, 'Expands compact source entries');
    const compactMap = JSON.parse(compactPreview.stdout);
    const browser = {
      types: './dist/Browser/index.d.mts',
      require: './dist/Browser/index.cjs',
      import: './dist/Browser/index.mjs',
      default: './dist/Browser/index.mjs',
    };
    const node = {
      types: './dist/Node/index.d.mts',
      require: './dist/Node/index.cjs',
      import: './dist/Node/index.mjs',
      default: './dist/Node/index.mjs',
    };
    t.deepEqual(
      compactMap['.'],
      { types: './dist/index.d.mts', require: './dist/index.cjs', import: './dist/index.mjs' },
      'Dual root',
    );
    t.deepEqual(
      compactMap['./tool.mjs'],
      { types: './dist/tool.d.mts', import: './dist/tool.mjs' },
      'ESM alias',
    );
    t.equal(
      JSON.stringify(compactMap['./media']),
      JSON.stringify({ browser, node, ...browser }),
      'Condition order and fallback',
    );
    t.deepEqual(compactMap['./media.js'], compactMap['./media'], 'Universal alias');
    t.deepEqual(compactMap['./media/Node'], node, 'Generated Node path');
    t.deepEqual(compactMap['./media/Browser.js'], browser, 'Explicit Browser alias');
    t.equal(compactMap['./media/Node.js'], './custom.cjs', 'Keeps explicit alias');
    t.ok(
      Object.keys(compactMap).indexOf('./extra') <
        Object.keys(compactMap).indexOf('./media/Browser'),
      'Keeps explicit variant position',
    );
    t.equal((await run([compact.dir])).code, 0, 'Writes expanded entries');
    t.equal((await run([compact.dir, '--check'])).code, 0, 'Compact map stays synchronized');

    section('sync-exports - extension follows the conditions', '🧭');
    const extensions = createProject({
      './esm-only': { types: './e.d.mts', import: './e.mjs' },
      './cjs-only': { types: './c.d.mts', require: './c.cjs' },
      './both': { types: './b.d.mts', require: './b.cjs', import: './b.mjs' },
    });
    dirs.push(extensions.dir);
    await run([extensions.dir]);
    const extPkg = JSON.parse(readFileSync(extensions.pkg, 'utf8'));
    t.ok(extPkg.exports['./esm-only.mjs'], 'Uses .mjs when only import exists');
    t.ok(!extPkg.exports['./esm-only.js'], 'Does not use .js for an ESM only entry');
    t.ok(extPkg.exports['./cjs-only.cjs'], 'Uses .cjs when only require exists');
    t.ok(!extPkg.exports['./cjs-only.js'], 'Does not use .js for a CJS only entry');
    t.ok(extPkg.exports['./both.js'], 'Uses .js when both runtimes exist');

    section('sync-exports - skips incomplete entries', '⏭️');
    const partial = createProject({
      './no-runtime': { types: './t.d.mts' },
      './no-types': { require: './n.cjs', import: './n.mjs' },
      './css/*.css': './dist/*.css',
    });
    dirs.push(partial.dir);
    await run([partial.dir]);
    const partialPkg = JSON.parse(readFileSync(partial.pkg, 'utf8'));
    t.ok(!partialPkg.exports['./no-runtime.js'], 'Skips an entry without a runtime condition');
    t.ok(!partialPkg.exports['./no-types.js'], 'Skips an entry without types');
    t.ok(!partialPkg.exports['./css/*.css.js'], 'Skips a wildcard entry');

    section('sync-exports - --check', '🔍');
    const stale = await run([project.dir, '--check']);
    t.equal(stale.code, 0, 'Exits with 0 when the file is up to date');

    const fresh = createProject({});
    dirs.push(fresh.dir);
    const outdated = await run([fresh.dir, '--check']);
    t.equal(outdated.code, 1, 'Exits with 1 when the file is out of date');

    section('sync-exports - --stdout', '🖨️');
    const printed = await run([project.dir, '--stdout']);
    t.equal(printed.code, 0, 'Exits with 0 for --stdout');
    t.ok(printed.stdout.includes('./libs/Thing.js'), 'Prints the expanded map');

    section('sync-exports - current directory', '📁');
    const cwdProject = createProject({
      './from-cwd': { types: './d.d.mts', require: './d.cjs', import: './d.mjs' },
    });
    dirs.push(cwdProject.dir);
    const fromCwd = await run([], cwdProject.dir);
    t.equal(fromCwd.code, 0, 'Exits with 0 without a positional argument');
    const cwdPkg = JSON.parse(readFileSync(cwdProject.pkg, 'utf8'));
    t.ok(cwdPkg.exports['./from-cwd.js'], 'Uses the current directory by default');

    section('sync-exports - missing source', '🚫');
    const missing = createProject({});
    dirs.push(missing.dir);
    rmSync(missing.source);
    const failed = await run([missing.dir]);
    t.equal(failed.code, 2, 'Exits with 2 when the source does not exist');

    section('sync-exports - directory includes', '📂');
    const directory = createProject({ $include: './maps/' });
    dirs.push(directory.dir);
    const maps = join(directory.dir, 'build', 'maps');
    const nested = join(maps, 'middle');
    mkdirSync(nested, { recursive: true });
    mkdirSync(join(maps, 'empty'));
    writeFileSync(join(maps, 'z.json'), JSON.stringify({ './last': null }));
    writeFileSync(join(maps, 'notes.txt'), 'not a map');
    const child = join(nested, 'item.json');
    const target = { types: './item.d.mts', import: './item.mjs' };
    writeFileSync(child, JSON.stringify({ './item': target }));
    writeFileSync(join(maps, 'a.json'), JSON.stringify({ './first': './first.js' }));
    const directoryWrite = await run([directory.dir]);
    t.equal(directoryWrite.code, 0, 'Accepts a single directory and ignores non-JSON files');
    const snapshot = readFileSync(directory.pkg, 'utf8');
    const entries = JSON.parse(snapshot).exports;
    t.deepEqual(
      Object.keys(entries),
      ['./first', './item.mjs', './item', './last'],
      'Sorts each level before descending into directories',
    );
    t.deepEqual(entries['./item.mjs'], target, 'Generates aliases for nested maps');
    writeFileSync(
      directory.source,
      JSON.stringify({
        $include: ['./maps/a.json', './maps', './maps/middle'],
      }),
    );
    t.equal((await run([directory.dir, '--check'])).code, 0, 'Deduplicates overlapping includes');
    const added = join(nested, 'added.json');
    writeFileSync(added, JSON.stringify({ './new': null }));
    t.equal((await run([directory.dir, '--check'])).code, 1, 'Discovers new nested files');
    t.equal((await run([directory.dir, '--package', child])).code, 2, 'Protects discovered files');
    for (const [label, content] of [
      ['Invalid JSON', '{'],
      ['Duplicate export', JSON.stringify({ './last': './other.mjs' })],
      ['Directory cycle', JSON.stringify({ $include: '..' })],
    ]) {
      writeFileSync(added, content);
      const rejectedTree = await run([directory.dir]);
      t.equal(rejectedTree.code, 2, `${label} in a discovered map is rejected`);
      t.equal(readFileSync(directory.pkg, 'utf8'), snapshot, `${label} preserves the manifest`);
    }

    section('sync-exports - nested file tree', '🌳');
    const tree = createProject({
      $include: ['./example/file1.json', './example/file3.json'],
      './root': './root.mjs',
    });
    dirs.push(tree.dir);
    const folder = join(tree.dir, 'build', 'example');
    mkdirSync(folder);
    const file1 = join(folder, 'file1.json');
    const file2 = join(folder, 'file2.json');
    const file3 = join(folder, 'file3.json');
    const leaf = { types: './dist/b.d.mts', import: './dist/b.mjs' };
    writeFileSync(file1, JSON.stringify({ './a': './a.mjs', './b.mjs': null }));
    writeFileSync(file2, JSON.stringify({ './b': leaf }));
    writeFileSync(file3, JSON.stringify({ $include: './file2.json', './c': leaf }));
    const expected = {
      './a': './a.mjs',
      './b.mjs': null,
      './b': leaf,
      './c.mjs': leaf,
      './c': leaf,
      './root': './root.mjs',
    };
    const treePreview = await run([tree.dir, '--stdout']);
    t.equal(treePreview.code, 0, 'Resolves includes relative to each declaring file');
    t.deepEqual(
      JSON.parse(treePreview.stdout),
      expected,
      'Merges the tree before generating aliases',
    );
    const treeWrite = await run([tree.dir]);
    t.equal(treeWrite.code, 0, 'Writes a composed manifest');
    const composed = readFileSync(tree.pkg, 'utf8');
    t.deepEqual(JSON.parse(composed).exports, expected, 'Writes only export entries');
    writeFileSync(file3, JSON.stringify({ $include: ['file2.json', 'file1.json'], './c': leaf }));
    t.equal((await run([tree.dir, '--check'])).code, 0, 'Visits a shared dependency once');
    const leafText = readFileSync(file2, 'utf8');
    const overwrite = await run([tree.dir, '--package', file2]);
    t.equal(overwrite.code, 2, 'Rejects writing to a nested source');
    t.equal(readFileSync(file2, 'utf8'), leafText, 'Preserves the nested source');
    writeFileSync(file2, '{}');
    t.equal((await run([tree.dir, '--check'])).code, 1, 'Detects a change in a nested source');
    t.equal(readFileSync(tree.pkg, 'utf8'), composed, 'Tree check is read-only');

    for (const [label, contents, diagnostic] of [
      ['Cycle', { $include: '../exports.json' }, 'Circular'],
      ['Missing child', { $include: 'missing.json' }, 'missing.json'],
      ['Invalid include', { $include: [42] }, '$include'],
      ['Duplicate key', { './a': './different.mjs' }, './a'],
      ['Invalid child map', [], 'exports object'],
    ]) {
      writeFileSync(file2, JSON.stringify(contents));
      const rejected = await run([tree.dir]);
      t.equal(rejected.code, 2, `${label} stops expansion`);
      t.ok(rejected.stderr.includes(diagnostic), `${label} reports the cause`);
      t.equal(readFileSync(tree.pkg, 'utf8'), composed, `${label} leaves package.json intact`);
    }

    section('sync-exports - conditional patterns and explicit aliases', '🔗');
    const patterns = {
      './features/*': { types: './*.d.mts', import: './*.mjs' },
      './themes/*.css': { types: './*.d.ts', require: './*.cjs', import: './*.mjs' },
    };
    const wildcard = createProject(patterns);
    dirs.push(wildcard.dir);
    const preview = await run([wildcard.dir, '--stdout']);
    t.equal(preview.code, 0, 'Accepts conditional wildcard entries');
    t.deepEqual(JSON.parse(preview.stdout), patterns, 'Leaves conditional wildcard keys unchanged');

    const explicit = {
      './feature': { types: './feature.d.mts', import: './feature.mjs' },
      './feature.mjs': null,
      './legacy.cjs': { types: './legacy.d.cts', require: './legacy.cjs' },
    };
    const custom = createProject(explicit);
    dirs.push(custom.dir);
    const output = join(custom.dir, 'custom.json');
    writeFileSync(output, '{}');
    const original = readFileSync(custom.pkg, 'utf8');
    const saved = await run([
      custom.dir,
      '--source=build/exports.json',
      '--package',
      output,
      '--quiet',
    ]);
    t.equal(saved.code, 0, 'Accepts a relative source and absolute destination');
    t.equal(saved.stdout, '', 'Suppresses success output in quiet mode');
    t.deepEqual(
      JSON.parse(readFileSync(output, 'utf8')).exports,
      explicit,
      'Respects explicit exclusions and existing extensions',
    );
    t.equal(readFileSync(custom.pkg, 'utf8'), original, 'Leaves the default manifest untouched');

    section('sync-exports - invalid inputs must leave files intact', '🚫');
    const linked = createProject({ './entry': './entry.mjs' });
    dirs.push(linked.dir);
    const beforeLink = readFileSync(linked.source, 'utf8');
    linkSync(linked.source, join(linked.dir, 'linked.json'));
    const collision = await run([linked.dir, '--package', 'linked.json']);
    t.equal(collision.code, 2, 'Rejects a hard link to the source');
    t.equal(readFileSync(linked.source, 'utf8'), beforeLink, 'Preserves the linked source');

    for (const [label, args, sourceText, packageText] of [
      ['Missing environment token', [], '{"./x":{"$universal":"./x"}}'],
      ['Mixed directive', [], '{"./x":{"$module":"./x","types":"./x.d.ts"}}'],
      ['Invalid stem', [], '{"./x":{"$esm":true}}'],
      ['Malformed source JSON', [], '{'],
      ['Malformed manifest JSON', [], '{}', '{'],
      ['Empty package option', ['--package=']],
      ['Package option followed by --check', ['--package', '--check']],
      ['Array source', [], '[]'],
      ['Null manifest', [], '{}', 'null'],
      ['Numeric source', [], '42'],
      ['Array manifest', [], '{}', '[]'],
      ['Unknown check flag', ['--chek']],
      ['Extra directory', ['another-directory']],
      ['Source option consumes --check', ['--source', '--check']],
      ['Identical source and destination', ['--package=build/exports.json']],
    ]) {
      const fixture = createProject({ './item': './item.mjs' });
      dirs.push(fixture.dir);
      if (sourceText !== undefined) writeFileSync(fixture.source, sourceText);
      if (packageText !== undefined) writeFileSync(fixture.pkg, packageText);
      // An existing file exposes accidental consumption of a read-only flag as a path.
      writeFileSync(join(fixture.dir, '--check'), '{}');
      const beforePkg = readFileSync(fixture.pkg, 'utf8');
      const beforeSource = readFileSync(fixture.source, 'utf8');
      const result = await run([fixture.dir, ...args]);
      t.equal(result.code, 2, `${label} is rejected`);
      t.equal(readFileSync(fixture.pkg, 'utf8'), beforePkg, `${label} preserves the manifest`);
      t.equal(readFileSync(fixture.source, 'utf8'), beforeSource, `${label} preserves the source`);
    }
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testSyncExports;
