/*
 * Covers `src/v1/bin/traceUsage.mjs`, the `tiny-trace-usage` binary.
 *
 * The command is spawned as a child process because the exit code is part of the
 * contract: `0` when the trace finishes, `1` when a requested function does not
 * exist and `2` when the command itself cannot run.
 */

import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { traceUsage, toJson } from '../../dist/v1/bin/traceUsage/index.mjs';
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
 * Runs the binary with its stdout connected to a reader that only starts after a
 * short delay, the way `cmd | less` or a terminal over ssh behaves. The delay is
 * what makes the pipe buffer fill up: a process that calls `process.exit()`
 * before stdout is drained loses everything past the buffer (64 KiB on Linux),
 * so the assertion below only passes when the entry point waits for the flush.
 *
 * @param {string[]} args - Arguments forwarded to the binary.
 * @returns {Promise<{ code: number, bytes: number }>}
 */
const runSlowly = (args) =>
  new Promise((resolveRun) => {
    const command = [process.execPath, BIN, ...args].map((part) => `'${part}'`).join(' ');
    const child = spawn('sh', ['-c', `${command} | (sleep 1; wc -c)`], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.on('close', (code) => resolveRun({ code, bytes: Number(output.trim()) || 0 }));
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
    section('trace-usage - JSON tree', '🌳');
    {
      const project = createProject({
        'main.mjs': `import { one as first, two } from './helpers.mjs';
        import * as other from './other.mjs';
        function start() { first(); two(); other.run(); }
        function extra() { other.skip(); }`,
        'helpers.mjs': `export function one() { two(); }
        export function two() { one(); }`,
        'other.mjs': 'export function run() {} export function skip() {}',
      });
      dirs.push(project);
      const entry = join(project, 'main.mjs');
      const one = { name: 'one', type: 'function', file: 'helpers.mjs', tree: [] };
      const two = { name: 'two', type: 'function', file: 'helpers.mjs', tree: [] };
      const expected = [
        {
          name: 'start',
          type: 'function',
          file: 'main.mjs',
          tree: [
            [
              { ...one, tree: [[{ ...two, tree: [[one]] }]] },
              { ...two, tree: [[{ ...one, tree: [[two]] }]] },
            ],
            [{ name: 'run', type: 'function', file: 'other.mjs', tree: [] }],
          ],
        },
      ];
      const options = { cwd: project, functions: ['start'] };
      const result = traceUsage(['main.mjs'], options);
      t.deepEqual(
        toJson(result, project, { tree: true }),
        expected,
        'Groups aliases and stops cycles per branch',
      );
      const filtered = traceUsage(['main.mjs'], { ...options, query: { name: 'start' } });
      t.deepEqual(
        toJson(filtered, project, { tree: true }),
        [{ ...expected[0], tree: [] }],
        'Filters children',
      );
      const treeRun = await run([entry, '-f', 'start', '--cwd', project, '--json', '--tree']);
      t.equal(treeRun.code, 0, 'Tree command succeeds');
      if (!treeRun.code) t.deepEqual(JSON.parse(treeRun.stdout), expected, 'CLI matches API');
      const invalid = await run([entry, '--tree']);
      t.equal(invalid.code, 2, 'Tree requires JSON');
      t.equal(invalid.stdout, '', 'Invalid mode prints no report');
    }
    {
      const cwd = createProject({
        'main.mjs': `import { Config, limit } from './settings.mjs';
          import { join as pathJoin } from 'node:path';
          import client from 'pkg/client';
          import * as missing from './missing.mjs';
          import data from './data.json';
          import './setup.mjs';
          const options = new Config(limit);
          function start() { return client(options, pathJoin(data.path, missing.base)); }`,
        'settings.mjs': 'export class Config {} export const limit = 10;',
        'data.json': '{}',
        'setup.mjs': 'console.log("ready");',
      });
      dirs.push(cwd);
      const result = traceUsage(['main.mjs'], { cwd, functions: ['start'] });
      const leaf = (name, type, file) => ({ name, type, file, tree: [] });
      t.deepEqual(
        toJson(result, cwd, { tree: true }),
        [
          {
            name: 'start',
            type: 'function',
            file: 'main.mjs',
            tree: [
              [
                {
                  name: 'options',
                  type: 'const',
                  file: 'main.mjs',
                  tree: [
                    [
                      leaf('Config', 'class', 'settings.mjs'),
                      leaf('limit', 'const', 'settings.mjs'),
                    ],
                    [leaf('./setup.mjs', 'module', 'setup.mjs')],
                  ],
                },
              ],
              [leaf('join', 'builtin', 'node:path')],
              [leaf('client', 'external', 'pkg/client')],
              [leaf('base', 'unresolved', './missing.mjs')],
              [leaf('data', 'import', 'data.json')],
              [leaf('./setup.mjs', 'module', 'setup.mjs')],
            ],
          },
        ],
        'Includes typed local and imported values, module loads and opaque bindings',
      );
    }
    {
      const cwd = createProject({
        'main.mjs': `import { run } from '@scope/lib/api';
          export function start() { run(); }`,
        'node_modules/@scope/lib/package.json': JSON.stringify({
          exports: { './api': { import: './api.mjs', require: './unused.cjs' } },
        }),
        'node_modules/@scope/lib/api.mjs': `import { helper } from './helper.mjs';
          throw new Error('Package code must never run');
          export function run() { helper(); }`,
        'node_modules/@scope/lib/helper.mjs': `import { join } from 'node:path';
          import { missing } from 'absent-pkg';
          export function helper() { join(missing); }`,
      });
      dirs.push(cwd);
      const args = [join(cwd, 'main.mjs'), '-f', 'start', '--cwd', cwd];
      const options = { cwd, functions: ['start'] };
      const basic = traceUsage(['main.mjs'], options);
      t.equal(basic.files.length, 1, 'Packages are skipped during default traversal');
      const boundary = [
        {
          name: 'start',
          type: 'function',
          file: 'main.mjs',
          tree: [[{ name: 'run', type: 'external', file: '@scope/lib/api', tree: [] }]],
        },
      ];
      t.deepEqual(
        toJson(basic, cwd, { tree: true }),
        boundary,
        'Default tree stops at package imports',
      );
      const followed = traceUsage(['main.mjs'], { ...options, followExternal: true });
      const tree = toJson(followed, cwd, { tree: true });
      const helper = tree[0].tree[0][0].tree[0][0];
      t.equal(
        helper.file,
        'node_modules/@scope/lib/helper.mjs',
        'Follows relative imports inside an installed package',
      );
      t.deepEqual(
        helper.tree.flat().map((child) => child.type),
        ['builtin', 'external'],
        'Builtins and missing packages remain leaves',
      );
      const cli = await run([...args, '--json', '--tree', '--follow-external']);
      t.equal(cli.code, 0, 'CLI follows packages on request');
      if (!cli.code)
        t.deepEqual(JSON.parse(cli.stdout), tree, 'CLI and API expand the same packages');
      const full = await run([...args, '--follow-external', '--json']);
      t.equal(full.code, 0, 'Full JSON supports package traversal');
      if (!full.code) {
        const report = JSON.parse(full.stdout);
        t.deepEqual(report, toJson(followed, cwd), 'Full JSON matches the API');
        t.equal(report.files.length, 3, 'Lists both package files and the entry');
        t.equal(report.summary.internalFiles, 1, 'Package files stay out of the internal count');
      }
      const text = await run([
        ...args,
        '--follow-external',
        '--only',
        'files,counts',
        '--name',
        'helper',
        '--no-color',
      ]);
      t.equal(text.code, 0, 'Text reports support package traversal');
      t.ok(text.stdout.includes(helper.file), 'Filters match declarations inside packages');
      t.ok(text.stdout.includes('internal files: 0'), 'Counts only visible internal files');
      const standard = await run([...args, '--only', 'files']);
      t.ok(!standard.stdout.includes(helper.file), 'Text reports skip packages by default');
    }
    section('trace-usage - help', '🖥️');
    const help = await run(['--help']);
    t.equal(help.code, 0, 'Exits with 0 for --help');
    t.ok(help.stdout.includes('tiny-trace-usage'), 'Prints the usage line');
    t.ok(help.stdout.includes('--function'), 'Documents --function');
    t.ok(help.stdout.includes('--only'), 'Documents --only');
    t.ok(help.stdout.includes('--ext'), 'Documents --ext');
    t.ok(help.stdout.includes('Exit codes'), 'Documents the exit codes');

    const version = await run(['--version']);
    t.equal(version.code, 0, 'Exits with 0 for --version');
    t.ok(/^\d+\.\d+\.\d+(-beta)?/.test(version.stdout.trim()), 'Prints a semver version');

    section('trace-usage - usage errors', '🚫');
    const noArgs = await run([]);
    t.equal(noArgs.code, 2, 'Exits with 2 without a file');
    t.ok(noArgs.stderr.includes('at least one file'), 'Explains that a file is required');

    const missing = await run(['does-not-exist.mjs']);
    t.equal(missing.code, 2, 'Exits with 2 for a missing file');
    t.ok(missing.stderr.includes('File not found'), 'Reports the missing file');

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
    t.ok(all.stdout.includes('external modules: 1'), 'Counts the external modules');
    t.ok(all.stdout.includes('node builtins: 1'), 'Counts the Node builtins');

    const single = await run([join(project, 'a.mjs'), '--function', 'example1', '--no-color']);
    t.equal(single.code, 0, 'Exits with 0 when the function exists');
    t.ok(single.stdout.includes('example1'), 'Reports the requested function');
    t.ok(!single.stdout.includes('example2'), 'Skips the other functions');

    // Regression: a name that does not exist used to be ignored, so the whole
    // graph was printed and the exit code stayed 0.
    const unknown = await run([join(project, 'a.mjs'), '--function', 'nope', '--no-color']);
    t.equal(unknown.code, 1, 'Exits with 1 when the function does not exist');
    t.ok(unknown.stderr.includes('No function matched'), 'Names the missing function');
    t.ok(!unknown.stdout.includes('b.mjs'), 'Does not print the graph for a missing function');

    const json = await run([join(project, 'a.mjs'), '--json']);
    t.equal(json.code, 0, 'Exits with 0 for --json');
    const parsed = JSON.parse(json.stdout);
    t.equal(parsed.summary.internalFiles, 3, 'JSON reports the internal files');
    t.equal(parsed.summary.externalModules, 1, 'JSON reports the external modules');
    t.equal(parsed.summary.nodeBuiltins, 1, 'JSON reports the Node builtins');
    t.ok(parsed.files[0].file.endsWith('a.mjs'), 'JSON reports the entry file');
    t.ok(Array.isArray(parsed.files[0].declarations), 'JSON exposes the declarations');
    t.ok(
      parsed.files.some((file) => file.via.length > 0),
      'JSON exposes the import chain',
    );

    const only = await run([join(project, 'a.mjs'), '--only', 'counts', '--no-color']);
    t.ok(!only.stdout.includes('Imports'), '--only hides the other sections');
    t.ok(only.stdout.includes('Summary'), '--only keeps the requested section');

    const hidden = await run([join(project, 'a.mjs'), '--hide', 'files,imports', '--no-color']);
    t.ok(!hidden.stdout.includes('Imports'), '--hide drops the section');
    t.ok(hidden.stdout.includes('Summary'), '--hide keeps the other sections');

    // Regression: an unknown section used to print nothing and exit with 0.
    const badSection = await run([join(project, 'a.mjs'), '--only', 'nope', '--no-color']);
    t.equal(badSection.code, 2, 'Exits with 2 for an unknown section');
    t.ok(badSection.stderr.includes('Unknown section'), 'Names the unknown section');

    const badHide = await run([join(project, 'a.mjs'), '--hide', 'nope', '--no-color']);
    t.equal(badHide.code, 2, 'Exits with 2 for an unknown hidden section');

    section('trace-usage - custom extensions', 'EXT');
    const custom = createProject({
      'x.mjs': ["import { b } from './b';", 'export function a() {', '  return b();', '}', ''].join(
        '\n',
      ),
      'b.custom': 'export function b() {\n  return 1;\n}\n',
    });
    dirs.push(custom);

    const withoutExt = await run([join(custom, 'x.mjs'), '--no-color']);
    t.ok(
      !withoutExt.stdout.includes('b.custom'),
      'Does not resolve an unknown extension by default',
    );

    const withExt = await run([join(custom, 'x.mjs'), '--ext', '.custom', '--no-color']);
    t.ok(withExt.stdout.includes('b.custom'), '--ext resolves the custom extension');
    t.ok(withExt.stdout.includes('internal files: 2'), '--ext counts the resolved file');

    const extNoDot = await run([join(custom, 'x.mjs'), '--ext', 'custom', '--no-color']);
    t.ok(extNoDot.stdout.includes('b.custom'), '--ext accepts an extension without a dot');

    section('trace-usage - module syntax', '📦');
    const syntax = createProject({
      // Regression: a declaration without a semicolon used to swallow the next
      // one, so `b` and `c` disappeared from the report.
      'semi.mjs': [
        'export const a = 1',
        'export function b() { return 2 }',
        'export function c() { return 3 }',
        '',
      ].join('\n'),
      // Regression: a re-export used to be dropped, so the trace stopped at the
      // barrel file.
      'barrel.mjs': ["export { b } from './target.mjs';", "export * from './star.mjs';", ''].join(
        '\n',
      ),
      'target.mjs': 'export function b() {\n  return 1;\n}\n',
      'star.mjs': 'export function starred() {\n  return 2;\n}\n',
      'side-effect.mjs': [
        "import './target.mjs';",
        '',
        'export function boot() {',
        '  return 1;',
        '}',
        '',
      ].join('\n'),
    });
    dirs.push(syntax);

    const semi = await run([join(syntax, 'semi.mjs'), '--only', 'files', '--no-color']);
    t.ok(semi.stdout.includes('const a'), 'Keeps a semicolon-less const');
    t.ok(semi.stdout.includes('function b'), 'Keeps the declaration after a semicolon-less const');
    t.ok(semi.stdout.includes('function c'), 'Keeps the last declaration of the file');

    const barrel = await run([join(syntax, 'barrel.mjs'), '--no-color']);
    t.equal(barrel.code, 0, 'Exits with 0 for a barrel file');
    t.ok(barrel.stdout.includes('target.mjs'), 'Follows a named re-export');
    t.ok(barrel.stdout.includes('star.mjs'), 'Follows a star re-export');
    t.ok(barrel.stdout.includes('internal files: 3'), 'Counts the re-exported files');

    const sideEffect = await run([join(syntax, 'side-effect.mjs'), '--no-color']);
    t.ok(sideEffect.stdout.includes('target.mjs'), 'Follows a side-effect import');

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

    const noRanges = await run([
      join(documented, 'd.mjs'),
      '--only',
      'files',
      '--no-ranges',
      '--no-color',
    ]);
    t.ok(!noRanges.stdout.includes('L1-6'), '--no-ranges hides the line range');
    t.ok(noRanges.stdout.includes('documented'), '--no-ranges keeps the name');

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

    section('trace-usage - filters', '🔎');
    const filterProject = createProject({
      'f.mjs': [
        'export async function fetchIt() {',
        '  return 1;',
        '}',
        'export function* gen() {',
        '  yield 1;',
        '}',
        'export class Widget {',
        '  render() {',
        '    return 1;',
        '  }',
        '}',
        '',
      ].join('\n'),
    });
    dirs.push(filterProject);
    const filterFile = join(filterProject, 'f.mjs');

    const byKind = await run([filterFile, '--kind', 'class', '--only', 'files', '--no-color']);
    t.ok(byKind.stdout.includes('Widget'), '--kind keeps the matching declaration');
    t.ok(!byKind.stdout.includes('fetchIt'), '--kind drops the other declarations');

    const byName = await run([filterFile, '--name', 'fetch', '--only', 'files', '--no-color']);
    t.ok(byName.stdout.includes('fetchIt'), '--name keeps the matching declaration');
    t.ok(!byName.stdout.includes('Widget'), '--name drops the other declarations');

    // Regression: `--modifier` used to only ever know about `export`, so
    // `--modifier async` and `--modifier generator` never matched anything.
    const byAsync = await run([filterFile, '--modifier', 'async', '--only', 'files', '--no-color']);
    t.ok(byAsync.stdout.includes('fetchIt'), '--modifier async matches an async function');
    t.ok(!byAsync.stdout.includes('gen'), '--modifier async drops the generator');

    const byGenerator = await run([
      filterFile,
      '--modifier',
      'generator',
      '--only',
      'files',
      '--no-color',
    ]);
    t.ok(byGenerator.stdout.includes('gen'), '--modifier generator matches a generator');
    t.ok(!byGenerator.stdout.includes('fetchIt'), '--modifier generator drops the async function');

    // Regression: `--in` used to always receive an empty scope, so it never
    // matched a single declaration.
    const byScope = await run([filterFile, '--in', 'Widget', '--only', 'files', '--no-color']);
    t.ok(byScope.stdout.includes('Widget'), '--in keeps the named declaration');
    t.ok(!byScope.stdout.includes('fetchIt'), '--in drops the other declarations');

    section('trace-usage - empty sections', '📄');
    const noImports = createProject({ 'plain.mjs': 'export function solo() {\n  return 1;\n}\n' });
    dirs.push(noImports);
    const noImportsRun = await run([join(noImports, 'plain.mjs'), '--no-color']);
    t.equal(noImportsRun.code, 0, 'A file without imports still traces');
    t.ok(!/^Imports$/m.test(noImportsRun.stdout), 'An empty Imports section is not printed');

    section('trace-usage - quiet', '🤫');
    const quiet = await run([join(documented, 'd.mjs'), '--quiet']);
    t.equal(quiet.code, 0, '--quiet exits with 0');
    t.equal(quiet.stdout.trim(), '', '--quiet prints nothing');

    // Regression: the entry point used to call `process.exit()`, which killed
    // the process before a piped stdout was drained and truncated the report at
    // the size of the pipe buffer (64 KiB here). The reader has to apply
    // backpressure, otherwise the whole report fits in the socket buffer and the
    // bug stays hidden.
    section('trace-usage - large output', '📏');
    const big = createProject({
      'big.mjs': Array.from(
        { length: 4000 },
        (_, index) => `export function fn${index}() {\n  return ${index};\n}\n`,
      ).join('\n'),
    });
    dirs.push(big);
    const bigRun = await runSlowly([join(big, 'big.mjs'), '--only', 'files', '--no-color']);
    t.equal(bigRun.code, 0, 'A large report exits with 0');
    t.ok(bigRun.bytes > 65536, 'A report larger than the pipe buffer is not truncated');
    t.ok(bigRun.bytes > 100000, 'The whole large report reaches a slow reader');

    section('trace-usage - dependency selection and combined flags', '🔎');
    const graph = createProject({
      'local.mjs': [
        "import { leaf } from './leaf.mjs';",
        'function inner() { return leaf(); }',
        'function middle() { return inner(); }',
        'export function start() { return middle(); }',
      ].join('\n'),
      'leaf.mjs': 'export function leaf() {}',
      'shared.mjs': 'export function left() {}\nexport function right() {}',
      'mixed.mjs':
        "import { left as pick, right } from './shared.mjs';\nexport function start() { return pick(); }",
      'a.mjs': "import { left } from './shared.mjs';\nexport function a() { return left(); }",
      'b.mjs': "import { right } from './shared.mjs';\nexport function b() { return right(); }",
      'diamond.mjs':
        "import { a } from './a.mjs';\nimport { b } from './b.mjs';\nexport function start() { return a() + b(); }",
      'default.mjs': 'export default function compute() {}',
      'consumer.mjs':
        "import calculate from './default.mjs';\nexport function start() { return calculate(); }",
      'namespace.mjs':
        "import * as api from './leaf.mjs';\nexport function start() { return api.leaf(); }",
      'alias.mjs': "export { leaf as renamed } from './leaf.mjs';",
      'proxy.mjs':
        "import { renamed } from './alias.mjs';\nexport function start() { return renamed(); }",
      'template.mjs':
        "import { leaf } from './leaf.mjs';\nexport function start() { return `value=${leaf()}`; }",
      'property.mjs':
        "import { leaf } from './leaf.mjs';\nexport function start(obj) { return obj.leaf; }",
      'shadow.mjs':
        "import { leaf } from './leaf.mjs';\nexport function start(leaf) { return leaf(); }",
      'multiple.mjs': 'export const first = 1, second = 2;',
      'async.mjs': 'export const load = async () => 42;',
      'empty.mjs': '// no declarations',
      'cycle.mjs': [
        "import { next } from './next.mjs';",
        'export function start() { return next(); }',
        'export function finish() { return start(); }',
      ].join('\n'),
      'next.mjs':
        "import { finish } from './cycle.mjs';\nexport function next() { return finish(); }",
      'select.mjs':
        "import * as api from './shared.mjs';\nexport function start() { return api?.right(); }",
      'params.mjs': [
        "import { left, right } from './shared.mjs';",
        'export const start = async (left, fn = () => right()) => left(fn);',
      ].join('\n'),
      'nested.mjs': [
        "import { left, right } from './shared.mjs';",
        'export function start() { return `right ${`inner ${left()}`}`; }',
      ].join('\n'),
    });
    dirs.push(graph);

    const cases = [
      [
        'cycle',
        ['finish', 'next', 'start'],
        'Merge a cyclic request without duplicate declarations',
      ],
      ['select', ['right', 'start'], 'Follow only the selected optional namespace member'],
      [
        'params',
        ['right', 'start'],
        'Keep default initializer dependencies while respecting parameters',
      ],
      ['nested', ['left', 'start'], 'Trace nested substitutions while ignoring template text'],
      ['local', ['inner', 'leaf', 'middle', 'start'], 'Follow local helpers to their imports'],
      ['mixed', ['left', 'start'], 'Only follow the used binding of a mixed import'],
      [
        'diamond',
        ['a', 'b', 'left', 'right', 'start'],
        'Merge distinct requests for one shared module',
      ],
      ['consumer', ['compute', 'start'], 'Resolve a named default export'],
      ['namespace', ['leaf', 'start'], 'Resolve a namespace member'],
      ['proxy', ['leaf', 'start'], 'Follow a renamed re-export'],
      ['template', ['leaf', 'start'], 'Trace calls inside template substitutions'],
      ['property', ['start'], 'Ignore noncomputed property names'],
      ['shadow', ['start'], 'Ignore an import shadowed by a parameter'],
    ];
    for (const [entry, expected, label] of cases) {
      const result = await run([join(graph, entry + '.mjs'), '-f', 'start', '--json']);
      const names = JSON.parse(result.stdout).files.flatMap((file) =>
        file.declarations.map((declaration) => declaration.name),
      );
      t.deepEqual(names.sort(), expected, label);
    }

    const multiple = await run([join(graph, 'multiple.mjs'), '--json']);
    t.deepEqual(
      JSON.parse(multiple.stdout).files[0].declarations.map((item) => item.name),
      ['first', 'second'],
      'Report each binding of a comma-separated declaration',
    );
    const arrow = await run([join(graph, 'async.mjs'), '--modifier', 'async', '--json']);
    t.equal(JSON.parse(arrow.stdout).files[0]?.declarations[0]?.name, 'load', 'Match async arrows');

    const empty = await run([join(graph, 'empty.mjs'), '-f', 'absent']);
    t.equal(empty.code, 1, 'Reject a named trace on an empty module');
    const leafFile = join(graph, 'leaf.mjs');
    const partial = await run([leafFile, '-f', 'leaf', '-f', 'absent']);
    t.equal(partial.code, 1, 'Reject a partially matched list of requested names');
    const silent = await run([leafFile, '--json', '--quiet']);
    t.equal(silent.stdout, '', 'Suppress JSON in quiet mode');
    const snippet = await run([leafFile, '--only', 'source', '--no-ranges', '--no-color']);
    t.ok(
      snippet.stdout.includes('leaf') && !/L\d+-\d+/.test(snippet.stdout),
      'Hide ranges in source headings',
    );
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testTraceUsage;
