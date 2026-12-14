import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestRunner, section } from './_helpers.mjs';
import { buildLlmDocs } from '../../build/llms.mjs';

export const testSinceExamples = (t, bins) => {
  section('llms - run the documented since commands on embedded examples', '📖');
  const dir = mkdtempSync(join(tmpdir(), 'tiny-since-examples-'));
  const file = join(dir, 'example.mjs');
  const run = (name, ...args) =>
    execFileSync(
      process.execPath,
      [resolve(import.meta.dirname, '../..', bins[name].target), dir, ...args],
      { encoding: 'utf8' },
    );
  try {
    execFileSync('git', ['init', '--quiet'], { cwd: dir });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '2.0.0' }));
    const example = '/** Sample. */\nexport function sample() {}\n';
    writeFileSync(file, example);
    const initial = spawnSync(
      process.execPath,
      [
        resolve(import.meta.dirname, '../..', bins['tiny-check-since'].target),
        dir,
        '--fix',
        '--dry-run',
      ],
      { encoding: 'utf8' },
    );
    t.ok(
      initial.status === 0 && initial.stdout.includes('v2.0.0'),
      'Before the first commit, preview uses the package version',
    );

    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        'commit',
        '--quiet',
        '--allow-empty',
        '-m',
        'initialize',
      ],
      { cwd: dir },
    );
    run('tiny-check-since', '--fix');
    const tagged = readFileSync(file, 'utf8');
    t.ok(tagged.includes('@since'), 'The documented fix generates a tagged example');

    const embedded = (code) => 'const snippet = `\n' + code + '`;\n';
    writeFileSync(file, embedded(example));
    run('tiny-check-since', '--fix');
    t.equal(readFileSync(file, 'utf8'), embedded(example), 'Fix ignores exports in template text');

    const mixed = embedded(tagged) + tagged;
    writeFileSync(file, mixed);
    run('tiny-remove-since', '--dry-run');
    t.equal(readFileSync(file, 'utf8'), mixed, 'Removal preview preserves both copies');
    run('tiny-remove-since');
    const expected = embedded(tagged) + '/**\n * Sample.\n */\nexport function sample() {}\n';
    t.equal(readFileSync(file, 'utf8'), expected, 'Removal only changes the real JSDoc block');
    run('tiny-remove-since');
    t.equal(readFileSync(file, 'utf8'), expected, 'Repeating removal preserves the example');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/**
 * Covers `build/llms.mjs`, the generator behind `npm run docs:llm`.
 *
 * The generator is what keeps `dist/llms.txt`, `dist/llms-full.txt`,
 * `dist/AGENTS.md` and `dist/api.json` in sync with `package.json#exports`.
 *
 * @returns {Promise<number>}
 */
const testLlmDocs = async () => {
  const t = new TestRunner('build/llms');
  const root = resolve(import.meta.dirname, '../..');
  const out = mkdtempSync(join(tmpdir(), 'tiny-llms-'));

  try {
    section('llms - generation', '🤖');
    const result = buildLlmDocs({ root, out, quiet: true });

    t.ok(result.entrypoints > 100, 'Indexes every public entrypoint');
    t.ok(result.docs > 0, 'Finds the Markdown documentation');
    t.ok(result.files.includes('llms.txt'), 'Writes llms.txt');
    t.ok(result.files.includes('llms-full.txt'), 'Writes llms-full.txt');
    t.ok(result.files.includes('AGENTS.md'), 'Writes AGENTS.md');
    t.ok(result.files.includes('api.json'), 'Writes api.json');
    t.ok(!existsSync(join(out, 'docs')), 'Never copies the docs folder into the output');

    section('llms - llms.txt', '📄');
    const llms = readFileSync(join(out, 'llms.txt'), 'utf8');
    t.ok(llms.startsWith('# tiny-essentials'), 'Starts with the package name');
    t.ok(llms.includes('## Start here'), 'Has a "Start here" section');
    t.ok(llms.includes('libs/utils/TinyCloner'), 'Lists the subpaths');
    t.ok(!llms.includes('undefined'), 'Does not leak undefined values');
    const docLink = llms.match(/\[Documentation home\]\(([^)]+)\)/);
    t.ok(!!docLink, 'Links to the documentation index');
    t.ok(
      !!docLink && docLink[1].endsWith('docs/v1/README.md'),
      'The documentation link points at docs/v1/README.md',
    );
    t.ok(
      existsSync(join(root, 'docs/v1/README.md')),
      'The documentation index exists in the package',
    );
    t.ok(!/\]\(\//.test(llms), 'Never emits absolute links');

    section('llms - api.json', '🧾');
    const api = JSON.parse(readFileSync(join(out, 'api.json'), 'utf8'));
    t.equal(api.name, 'tiny-essentials', 'Exposes the package name');
    t.ok(!!api.entrypoints['.'], 'Describes the root entrypoint');

    const cloner = api.entrypoints['./libs/utils/TinyCloner'];
    t.ok(!!cloner, 'Describes a nested entrypoint');
    t.equal(cloner.source, 'src/v1/libs/utils/TinyCloner.mjs', 'Maps the source file');
    t.equal(cloner.import, 'dist/v1/libs/utils/TinyCloner.mjs', 'Maps the ESM output');
    t.equal(cloner.require, 'dist/v1/libs/utils/TinyCloner.cjs', 'Maps the CJS output');
    t.equal(cloner.types, 'dist/v1/libs/utils/TinyCloner.d.mts', 'Maps the declaration file');
    t.ok(cloner.symbols.includes('TinyCloner'), 'Extracts the exported symbol');
    t.ok(!!cloner.summary, 'Extracts a summary from the docs');

    section('llms - paths', '🧭');
    const paths = Object.values(api.entrypoints).flatMap((entry) => [entry.source, entry.doc]);
    t.ok(
      paths.every((value) => value === null || !value.startsWith('./')),
      'Never emits a path with a leading ./',
    );
    t.ok(
      Object.values(api.entrypoints).every(
        (entry) =>
          !entry.import ||
          (!entry.import.startsWith('dist/dist/') && entry.import.startsWith('dist/')),
      ),
      'Every import path starts with dist/ exactly once',
    );
    t.ok(
      Object.values(api.entrypoints).every(
        (entry) => !entry.doc || existsSync(join(root, entry.doc)),
      ),
      'Every doc path resolves from the package root',
    );
    t.ok(
      Object.values(api.entrypoints).every(
        (entry) => !entry.source || existsSync(join(root, entry.source)),
      ),
      'Every source path resolves from the package root',
    );

    section('llms - AGENTS.md', '📘');
    const agents = readFileSync(join(out, 'AGENTS.md'), 'utf8');
    t.ok(agents.includes('npm install tiny-essentials'), 'Explains how to install');
    t.ok(agents.includes('| Import | Symbols | Summary |'), 'Renders the entrypoint table');
    t.ok(agents.includes('tiny-essentials/libs/utils/TinyCloner'), 'Lists the subpaths');

    section('llms - extension aliases', '🧷');
    const aliasKeys = Object.keys(api.entrypoints).filter((key) => /\.(m|c)?js$/.test(key));
    t.equal(aliasKeys.length, 0, 'Never lists an extension alias as an entrypoint');
    const aliased = Object.values(api.entrypoints).filter((entry) => entry.aliases?.length);
    t.ok(aliased.length > 0, 'Folds the aliases into the canonical entrypoint');
    t.ok(
      aliased.every((entry) => entry.aliases.every((alias) => /\.(m|c)?js$/.test(alias))),
      'Every alias carries a module extension',
    );
    t.ok(agents.includes('Extension aliases'), 'Documents the aliases in AGENTS.md');

    section('llms - command line', '🖥️');
    t.ok(/^## \d+\. Command line$/m.test(agents), 'Documents the binaries in AGENTS.md');
    t.ok(
      agents.includes('publishing a module or library'),
      'Explains that TinyFork targets module authors',
    );
    t.ok(
      agents.includes('npx tiny-essentials-fork basics/array'),
      'Shows a runnable TinyFork example',
    );
    // Both headings are rendered by build/llms.mjs as
    // `### [`<name>`](<docsLink>)` when the binary has a docs page, and as
    // `### `<name>`` when it does not. Match the name only, so the assertion
    // keeps working when a binary gains or loses its docs page.
    const headingIndex = (name) => {
      const match = new RegExp('^### .*`' + name + '`', 'm').exec(agents);
      return match ? match.index : -1;
    };
    const forkIndex = headingIndex('tiny-essentials-fork');
    const verifyIndex = headingIndex('tiny-verify-hash');
    t.ok(
      forkIndex !== -1 && verifyIndex !== -1 && forkIndex < verifyIndex,
      'Features TinyFork before the other binaries',
    );
    t.ok(llms.includes('## Command line'), 'Lists the binaries in llms.txt');
    t.ok(llms.includes('`tiny-essentials-fork`'), 'Names the featured binary in llms.txt');

    const fork = api.bins['tiny-essentials-fork'];
    t.ok(!!fork, 'Describes every binary in api.json');
    t.equal(fork.target, 'dist/v1/bin/TinyFork.mjs', 'Points at the executable');
    t.ok(fork.usage.includes('tiny-essentials-fork'), 'Exposes the usage line');
    t.ok(fork.usage.includes('[--no-color]'), 'Documents plain text output for TinyFork');
    t.ok(fork.examples.length > 0, 'Exposes the examples');
    t.ok(
      typeof fork.audience === 'string' && fork.audience.includes('publishing a module'),
      'Explains that the command targets module authors',
    );

    const edit = api.bins['tiny-edit'];
    t.ok(edit.summary.includes('attachments'), 'Lists attachments in the tiny-edit summary');
    t.ok(edit.description.includes('--attachments'), 'Documents the attachment directory option');
    t.ok(
      agents.includes('npx tiny-edit attachments list --json'),
      'Shows how to discover attachment IDs in AGENTS.md',
    );

    const syncExports = api.bins['tiny-sync-exports'];
    t.ok(!!syncExports, 'Describes tiny-sync-exports');
    t.equal(syncExports.docs, 'docs/v1/bin/SyncExports.md', 'Links the tiny-sync-exports page');
    t.ok(syncExports.usage.includes('--check'), 'Documents the --check flag');
    t.ok(syncExports.examples.length > 0, 'Documents tiny-sync-exports examples');

    testSinceExamples(t, api.bins);
    const checkSince = api.bins['tiny-check-since'];
    t.ok(!!checkSince, 'Describes tiny-check-since');
    t.ok(checkSince.usage.includes('[dir]'), 'Documents that the folder is optional');
    t.ok(!!api.bins['tiny-remove-since'], 'Describes tiny-remove-since');

    const jsdoc = api.bins['tiny-jsdoc'];
    t.ok(!!jsdoc, 'Describes tiny-jsdoc');
    t.equal(jsdoc.docs, 'docs/v1/bin/JsDoc-Manager.md', 'Links the tiny-jsdoc page');
    t.ok(jsdoc.usage.includes('tiny-jsdoc'), 'Exposes the tiny-jsdoc usage line');
    t.ok(jsdoc.examples.length > 0, 'Documents tiny-jsdoc examples');

    const traceUsage = api.bins['tiny-trace-usage'];
    t.ok(!!traceUsage, 'Describes tiny-trace-usage');
    t.equal(traceUsage.docs, 'docs/v1/bin/TraceUsage.md', 'Links the tiny-trace-usage page');
    t.ok(traceUsage.usage.includes('tiny-trace-usage'), 'Exposes the tiny-trace-usage usage line');
    t.ok(traceUsage.examples.length > 0, 'Documents tiny-trace-usage examples');

    for (const name of ['tiny-jsdoc', 'tiny-trace-usage']) {
      t.ok(llms.includes('`' + name + '`'), 'Names ' + name + ' in llms.txt');
      t.ok(agents.includes('`' + name + '`'), 'Names ' + name + ' in AGENTS.md');
    }
    t.ok(
      api.bins['tiny-verify-hash'].usage.includes('<referenceDir> <targetDir>'),
      'Requires both folders for tiny-verify-hash',
    );
    t.equal(fork.docs, 'docs/TinyFork.md', 'Links the hand written documentation');
    t.ok(
      Object.values(api.bins).every((bin) => bin.summary && bin.usage),
      'Every binary has a summary and a usage line',
    );

    section('llms - llms-full.txt', '📚');
    const full = readFileSync(join(out, 'llms-full.txt'), 'utf8');
    t.ok(full.includes('FILE: docs/v1/README.md'), 'Inlines the documentation files');
    t.ok(full.length > 10_000, 'Contains the whole documentation');

    section('llms - options', '⚙️');
    t.throws(
      () => buildLlmDocs({ root: join(out, 'does-not-exist'), out, quiet: true }),
      'Throws when package.json is missing',
    );
  } finally {
    rmSync(out, { recursive: true, force: true });
  }

  return t.summary();
};

export default testLlmDocs;
