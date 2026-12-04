/*
 * Covers `src/v1/bin/traceUsage.mjs`, the `tiny-trace-usage` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` when the trace finishes, `1` when a requested function does not
 * exist and `2` when the command itself cannot run.
 */

import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';

const BIN = resolve(import.meta.dirname, '../../dist/v1/bin/traceUsage.mjs');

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
 * Creates a throwaway project with the given files.
 *
 * @param {Record<string, string>} files - Relative path -> content.
 * @returns {string} The folder that holds the project.
 */
const createProject = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-trace-usage-'));

  for (const [name, content] of Object.entries(files)) {
    const target = join(dir, name);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content);
  }

  return dir;
};

/**
 * Runs the `tiny-trace-usage` test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testTraceUsage = async () => {
  const t = new TestRunner('build/traceUsage');
  const dirs = [];

  try {
    section('trace-usage - help', '🖥️');
    const help = await run(['--help']);
    t.equal(help.code, 0, 'Exits with 0 for --help');
    t.ok(help.stdout.includes('tiny-trace-usage'), 'Prints the usage line');
    t.ok(help.stdout.includes('--function'), 'Documents --function');

    const version = await run(['--version']);
    t.equal(version.code, 0, 'Exits with 0 for --version');
    t.ok(/^\d+\.\d+\.\d+(-beta)?/.test(version.stdout.trim()), 'Prints a semver version');

    section('trace-usage - graph', '🔎');
    const project = createProject({
      'a.mjs': [
        "import { helper } from './b.mjs';",
        "import chalk from 'chalk';",
        "import { readFileSync } from 'node:fs';",
        '',
        'export function example1() {',
        '  return helper() + chalk + readFileSync;',
        '}',
        '',
        'export function example2() {',
        '  return 1;',
        '}',
        '',
      ].join('\n'),
      'b.mjs': [
        "import { deep } from './c.mjs';",
        '',
        'export function helper() {',
        '  return deep();',
        '}',
        '',
      ].join('\n'),
      'c.mjs': ['export function deep() {', '  return 1;', '}', ''].join('\n'),
    });
    dirs.push(project);

    const all = await run([join(project, 'a.mjs'), '--no-color']);
    t.equal(all.code, 0, 'Exits with 0 for a valid trace');
    t.ok(all.stdout.includes('a.mjs'), 'Reports the entry file');
    t.ok(all.stdout.includes('b.mjs'), 'Follows a relative import');
    t.ok(all.stdout.includes('c.mjs'), 'Follows a transitive import');
    t.ok(all.stdout.includes('@node_modules/chalk'), 'Marks an external module');
    t.ok(all.stdout.includes('@node:fs'), 'Marks a Node builtin');
    t.ok(all.stdout.includes('internal files: 3'), 'Counts the internal files');

    const single = await run([join(project, 'a.mjs'), '--function', 'example1', '--no-color']);
    t.equal(single.code, 0, 'Exits with 0 when the function exists');
    t.ok(single.stdout.includes('example1'), 'Reports the requested function');
    t.ok(!single.stdout.includes('example2'), 'Skips the other functions');

    const json = await run([join(project, 'a.mjs'), '--json']);
    t.equal(json.code, 0, 'Exits with 0 for --json');
    const parsed = JSON.parse(json.stdout);
    t.equal(parsed.summary.internalFiles, 3, 'JSON reports the internal files');
    t.equal(parsed.summary.externalModules, 1, 'JSON reports the external modules');

    const only = await run([join(project, 'a.mjs'), '--only', 'counts', '--no-color']);
    t.ok(!only.stdout.includes('Imports'), '--only hides the other sections');

    section('trace-usage - custom extensions', 'EXT');
    const custom = createProject({
      'x.mjs': ["import { b } from './b';", 'export function a() {', '  return b();', '}', ''].join('\n'),
      'b.custom': 'export function b() {\n  return 1;\n}\n',
    });
    dirs.push(custom);

    const withoutExt = await run([join(custom, 'x.mjs'), '--no-color']);
    t.ok(!withoutExt.stdout.includes('b.custom'), 'Does not resolve an unknown extension by default');

    const withExt = await run([join(custom, 'x.mjs'), '--ext', '.custom', '--no-color']);
    t.ok(withExt.stdout.includes('b.custom'), '--ext resolves the custom extension');
    t.ok(withExt.stdout.includes('internal files: 2'), '--ext counts the resolved file');

    const extNoDot = await run([join(custom, 'x.mjs'), '--ext', 'custom', '--no-color']);
    t.ok(extNoDot.stdout.includes('b.custom'), '--ext accepts an extension without a dot');

    section('trace-usage - jsdoc aware ranges', 'JSDoc');
    const documented = createProject({
      'd.mjs': [
        '/**',
        ' * Adds one.',
        ' */',
        'export function documented() {',
        '  return 1;',
        '}',
        '',
        'export function plain() {',
        '  return 2;',
        '}',
        '',
      ].join('\n'),
    });
    dirs.push(documented);

    const ranges = await run([join(documented, 'd.mjs'), '--only', 'files', '--no-color']);
    t.ok(ranges.stdout.includes('L1-6'), 'Starts the range at the JSDoc line');
    t.ok(ranges.stdout.includes('(with JSDoc)'), 'Marks the declaration that has a JSDoc');
    t.ok(ranges.stdout.includes('L8-10'), 'Keeps the plain declaration untouched');

    section('trace-usage - source output', 'SRC');
    const noSource = await run([join(documented, 'd.mjs'), '--no-color']);
    t.ok(!noSource.stdout.includes('Source'), 'Hides the source by default');

    const withSource = await run([join(documented, 'd.mjs'), '--source', '--no-color']);
    t.ok(withSource.stdout.includes('Source'), '--source prints the section');
    t.ok(withSource.stdout.includes('Adds one.'), '--source includes the JSDoc text');
    t.ok(withSource.stdout.includes('return 2;'), '--source includes the body');

    const onlySource = await run([join(documented, 'd.mjs'), '--only', 'source', '--no-color']);
    t.ok(onlySource.stdout.includes('return 1;'), '--only source prints the snippet');
    t.ok(!onlySource.stdout.includes('Summary'), '--only source hides the summary');

    const sourceJson = await run([join(documented, 'd.mjs'), '--json']);
    const sourceParsed = JSON.parse(sourceJson.stdout);
    const documentedDecl = sourceParsed.files[0].declarations.find((d) => d.name === 'documented');
    t.equal(documentedDecl.jsdocStartLine, 1, 'JSON exposes the JSDoc start line');
    t.ok(documentedDecl.source.startsWith('/**'), 'JSON source starts at the JSDoc');
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testTraceUsage;
