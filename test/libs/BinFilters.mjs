/*
 * Covers the JSDoc/description filters shared by the binaries in `src/v1/bin`:
 *
 *   --has-jsdoc / --no-jsdoc
 *   --has-description / --no-description
 *   --tag-has-description / --tag-no-description
 *   --description-length / --tag-description-length
 *
 * The range parser is unit tested in process; everything else spawns the real
 * binary, because the flags only matter if the CLI actually forwards them.
 */

import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { TestRunner, section } from './_helpers.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const JSDOC = resolve(ROOT, 'dist/v1/bin/jsdoc.mjs');
const CHECK_SINCE = resolve(ROOT, 'dist/v1/bin/checkSince.mjs');
const REMOVE_SINCE = resolve(ROOT, 'dist/v1/bin/removeSince.mjs');

/**
 * Runs a binary and resolves with the exit code and the captured output.
 *
 * @param {string} bin - Absolute path of the binary.
 * @param {string[]} args - Arguments forwarded to the binary.
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
const run = (bin, args) =>
  new Promise((resolveRun) => {
    execFile(
      process.execPath,
      [bin, ...args],
      { cwd: ROOT, env: { ...process.env, NO_COLOR: '1' } },
      (error, stdout, stderr) => {
        resolveRun({ code: error ? (error.code ?? 1) : 0, stdout, stderr });
      },
    );
  });

/**
 * Creates a throwaway folder with a single source file.
 *
 * @param {string} source - Contents of `fixture.mjs`.
 * @returns {string} The folder that holds the fixture.
 */
const createFixture = (source) => {
  const dir = mkdtempSync(join(tmpdir(), 'tiny-bin-filters-'));
  writeFileSync(join(dir, 'fixture.mjs'), source);
  return dir;
};

/**
 * Creates a throwaway git repository with a single source file.
 *
 * `tiny-check-since` refuses to run outside a work tree, so the fixture has to
 * be a real repository. The commit is not needed by the filters, only the
 * `.git` folder is.
 *
 * @param {string} source - Contents of `fixture.mjs`.
 * @returns {string} The folder that holds the fixture.
 */
const createGitFixture = (source) => {
  const dir = createFixture(source);
  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, stdio: 'ignore', env: { ...process.env } });

  git('init', '--quiet');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('add', '.');
  git('commit', '--quiet', '-m', 'fixture');

  return dir;
};

/**
 * Names reported by `tiny-jsdoc list`, in source order.
 *
 * @param {string} dir - Folder that holds the fixture.
 * @param {string[]} args - Extra flags.
 * @returns {Promise<string[]>}
 */
const listNames = async (dir, args) => {
  const { stdout } = await run(JSDOC, [dir, 'list', '--no-color', ...args]);
  return [...stdout.matchAll(/^\S+\.mjs:\d+(?:-\d+)?\s+\u2014\s+(.+)$/gm)].map((match) =>
    match[1].trim(),
  );
};

/**
 * Names reported by `tiny-check-since` (which only lists symbols missing `@since`).
 *
 * @param {string} dir - Folder that holds the fixture.
 * @param {string[]} args - Extra flags.
 * @returns {Promise<string[]>}
 */
const checkSinceNames = async (dir, args) => {
  // The report goes to stderr, the `OK: ...` line to stdout.
  const { stdout, stderr } = await run(CHECK_SINCE, [dir, ...args]);
  return [...`${stdout}\n${stderr}`.matchAll(/^\S+\.mjs:\d+\s+\w+ (\w+)$/gm)].map(
    (match) => match[1],
  );
};

export const testSinceIndentation = async (t) => {
  const source = [
    '/**',
    ' * Finds a `/**` marker.',
    ' * @returns {void}',
    ' */',
    'export function scan() {}',
    'export class Parser {',
    '\t/**',
    '\t * @param {number} offset Position of `/**`.',
    '\t */',
    '\tparse(offset) {}',
    '}',
    '',
  ].join('\r\n');
  const dir = createGitFixture(source);
  try {
    const args = [dir, '--members', '--fix', '--name', '/^(scan|parse)$/'];
    const terminal = (bin, flags) =>
      run('--import', ['data:text/javascript,process.stderr.isTTY=true', bin, ...flags]);
    const blocked = await run('--input-type=module', [
      '--eval',
      `
      import { createProgress } from './dist/v1/bin/shared/progress.mjs';
      process.stderr.isTTY = true;
      const progress = createProgress({binary:'checkSince'}, undefined, 'terminal');
      progress.update('check', 0, 1);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1600);
      progress.update('check', 1, 1);
    `,
    ]);
    t.equal(blocked.code, 0, blocked.stderr);
    const ticks = [...blocked.stderr.matchAll(/Checking files 0% .*?Elapsed: (\d+:\d+:\d+)/g)];
    t.ok(
      ticks.length >= 2 && ticks[0][1] !== ticks[1][1],
      'Elapsed time advances during synchronous work',
    );
    const preview = await terminal(CHECK_SINCE, [...args, '--dry-run']);
    t.match(
      preview.stderr,
      /Checking files 0% \| Time remaining: --:--:--.*Checking files 100% \| Time remaining: 00:00:00/s,
      'Tracks scanned files',
    );
    t.match(
      preview.stderr,
      /Resolving versions 0% \| Time remaining: --:--:--.*Resolving versions 50% \| Time remaining: \d{2,}:\d{2}:\d{2}.*Resolving versions 100% \| Time remaining: 00:00:00/s,
      'Tracks both version lookups',
    );
    const removal = await terminal(REMOVE_SINCE, [dir, '--dry-run']);
    t.match(
      removal.stderr,
      /Previewing files 0% \| Time remaining: --:--:--.*Previewing files 100% \| Time remaining: 00:00:00/s,
      'Counts unchanged files',
    );
    const quiet = await terminal(CHECK_SINCE, [...args, '--dry-run', '--quiet']);
    t.equal(quiet.stderr, '', 'Quiet previews hide terminal progress');
    const json = await terminal(CHECK_SINCE, [...args, '--dry-run', '--json']);
    t.equal(json.stderr, '', 'JSON previews hide terminal progress');
    t.deepEqual(
      JSON.parse(json.stdout)
        .progress.filter((item) => item.phase === 'resolve')
        .map((item) => item.percentage),
      [0, 50, 100],
      'JSON preserves intermediate version progress',
    );
    const removed = await terminal(REMOVE_SINCE, [dir, '--dry-run', '--json']);
    t.equal(removed.stderr, '', 'Removal JSON suppresses terminal rendering');
    t.deepEqual(
      JSON.parse(removed.stdout).progress.at(-1),
      { phase: 'preview', completed: 1, total: 1, percentage: 100 },
      'Removal JSON includes file progress',
    );
    t.equal(JSON.parse(json.stdout).changes.length, 2, 'JSON preview stays readable');
    t.equal(quiet.stdout, '', 'Quiet fix previews omit progress');
    const result = await run(CHECK_SINCE, [...args, '--no-color']);
    t.match(
      result.stdout,
      /Resolving release versions for 2 .*\n.*added .*parse.*\n.*added .*scan.*\n[\s\S]*1 file\(s\) updated/,
      'Fix reports pending work, each insertion and the final file count',
    );
    t.equal(result.code, 0, 'Fix handles JSDoc delimiters in prose and parameters');
    const file = join(dir, 'fixture.mjs');
    const fixed = readFileSync(file, 'utf8');
    const tags = fixed.split('\r\n').filter((line) => line.includes('@since'));
    t.deepEqual(
      tags.map((line) => line.split('@since')[0]),
      [' * ', '\t * '],
      'Tags align with the surrounding JSDoc stars, preserving tabs and CRLF',
    );
    await run(CHECK_SINCE, args);
    t.equal(readFileSync(file, 'utf8'), fixed, 'A second fix leaves indentation unchanged');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

export const testSinceHistory = async (t) => {
  section('since - public names and release history', '🔎');
  const dir = createGitFixture('/** Older. */\nexport function reader() {}\n');
  const file = join(dir, 'fixture.mjs');
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  try {
    git('tag', 'v1.0.0');
    const source = [
      readFileSync(file, 'utf8'),
      '/** Shorter name. */',
      'export function read() {}',
      '/** Local implementation. */',
      'function local() {}',
      'export { local as publicName };',
      'const remote = 1;',
      "export { remote } from './other.mjs';",
      '',
    ].join('\n');
    writeFileSync(file, source);
    git('commit', '-am', 'publish read and publicName');
    git('tag', 'v1.1.0');

    const report = await run(CHECK_SINCE, [dir, '--json']);
    t.equal(report.code, 1, 'Missing exports fail report mode');
    const names = JSON.parse(report.stdout).missing.map((entry) => entry.symbol);
    t.ok(names.includes('local'), 'An export alias documents its local declaration');
    t.ok(!names.includes('remote'), 'A re-export does not publish an unrelated local');

    const args = [dir, '--fix', '--name', '/^read$/'];
    const preview = await run(CHECK_SINCE, [...args, '--dry-run', '--json']);
    t.equal(preview.code, 0, 'Preview resolves the release');
    t.equal(readFileSync(file, 'utf8'), source, 'Preview leaves the source unchanged');
    const plan = JSON.parse(preview.stdout);
    t.equal(plan.dryRun, true, 'JSON identifies a preview');
    t.deepEqual(
      plan.changes.map(({ symbol, version }) => [symbol, version]),
      [['read', '1.1.0']],
      'Preview lists only the selected declaration and its release',
    );

    const fix = await run(CHECK_SINCE, [...args, '--json']);
    const { durationMs, ...applied } = JSON.parse(fix.stdout);
    const { durationMs: previewMs, ...previewReport } = plan;
    t.deepEqual(applied, { ...previewReport, dryRun: false }, 'Applied changes match the preview');
    t.equal(fix.code, 0, 'Filtered fix succeeds');
    t.match(
      readFileSync(file, 'utf8'),
      /v1\.1\.0\n \*\/\nexport function read\(/,
      'read does not inherit the earlier release of reader',
    );

    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.2.0' }));
    writeFileSync(file, source + '/** Upcoming. */\nexport function upcoming() {}\n');
    const upcoming = await run(CHECK_SINCE, [dir, '--fix', '--name', 'upcoming']);
    t.equal(upcoming.code, 0, 'Fix resolves a new declaration in an existing file');
    t.match(
      readFileSync(file, 'utf8'),
      /v1\.2\.0\n \*\/\nexport function upcoming/,
      'An uncommitted addition does not inherit the file creation release',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/**
 * Runs the `bin/filters` test-suite.
 *
 * @returns {Promise<number>} The amount of failed checks.
 */
const testBinFilters = async () => {
  const t = new TestRunner('build/binFilters');
  const dirs = [];

  try {
    // -------------------------------------------------------------------
    section('bin filters - parseLengthRange', '📏');
    // -------------------------------------------------------------------
    const { parseLengthRange } = await import('../../dist/v1/bin/shared/query.mjs');

    t.equal(parseLengthRange('10')(10), true, 'Exact value matches');
    t.equal(parseLengthRange('10')(11), false, 'Exact value rejects a neighbour');
    t.equal(parseLengthRange('10..20')(10), true, 'Range includes the lower bound');
    t.equal(parseLengthRange('10..20')(20), true, 'Range includes the upper bound');
    t.equal(parseLengthRange('10..20')(21), false, 'Range rejects above the upper bound');
    t.equal(parseLengthRange('>=10')(10), true, '>= accepts the boundary');
    t.equal(parseLengthRange('>10')(10), false, '> rejects the boundary');
    t.equal(parseLengthRange('<=20')(20), true, '<= accepts the boundary');
    t.equal(parseLengthRange('<20')(20), false, '< rejects the boundary');
    t.equal(parseLengthRange('10..')(9999), true, 'Open ended range has no upper bound');
    t.equal(parseLengthRange('..20')(0), true, 'Open started range has no lower bound');
    t.equal(parseLengthRange('0')(0), true, 'Zero is a valid length');
    t.equal(parseLengthRange(''), null, 'Empty range is rejected');
    t.equal(parseLengthRange('abc'), null, 'Garbage is rejected');
    t.equal(parseLengthRange('..'), null, 'A range without bounds is rejected');

    // -------------------------------------------------------------------
    section('bin filters - tiny-jsdoc --has-jsdoc / --no-jsdoc', '📄');
    // -------------------------------------------------------------------
    const mixed = createFixture(
      [
        '/** Documented. */',
        'export function documented() {}',
        '',
        'export function bare() {}',
        '',
      ].join('\n'),
    );
    dirs.push(mixed);

    t.deepEqual(
      await listNames(mixed, ['--has-jsdoc']),
      ['Documented.'],
      '--has-jsdoc keeps the documented one',
    );
    t.deepEqual(
      await listNames(mixed, ['--no-jsdoc']),
      [],
      '--no-jsdoc finds nothing when every block exists',
    );

    const undocumented = createFixture(
      ['export function alpha() {}', '', 'export function beta() {}', ''].join('\n'),
    );
    dirs.push(undocumented);

    t.equal(
      (await listNames(undocumented, ['--no-jsdoc'])).length,
      0,
      '--no-jsdoc ignores declarations that have no block to list',
    );

    // -------------------------------------------------------------------
    section('bin filters - tiny-jsdoc --has-description / --no-description', '📝');
    // -------------------------------------------------------------------
    const descriptions = createFixture(
      [
        '/** A real description. */',
        'export function described() {}',
        '',
        '/**',
        ' * @since — v1.0.0',
        ' */',
        'export function tagOnly() {}',
        '',
      ].join('\n'),
    );
    dirs.push(descriptions);

    t.deepEqual(
      await listNames(descriptions, ['--has-description']),
      ['A real description.'],
      '--has-description keeps the block with text',
    );
    t.deepEqual(
      await listNames(descriptions, ['--no-description']),
      ['(no description)'],
      '--no-description keeps the tag-only block',
    );

    // -------------------------------------------------------------------
    section('bin filters - tiny-jsdoc --description-length', '📐');
    // -------------------------------------------------------------------
    const lengths = createFixture(
      [
        '/** short */',
        'export function short() {}',
        '',
        '/**',
        ' * A description that is comfortably longer than forty characters.',
        ' */',
        'export function long() {}',
        '',
      ].join('\n'),
    );
    dirs.push(lengths);

    t.deepEqual(
      await listNames(lengths, ['--description-length', '5']),
      ['short'],
      '--description-length matches an exact length',
    );
    t.deepEqual(
      await listNames(lengths, ['--description-length', '>=40']),
      ['A description that is comfortably longer than forty characters.'],
      '--description-length matches a lower bound',
    );
    t.deepEqual(
      await listNames(lengths, ['--description-length', '0..5']),
      ['short'],
      '--description-length matches a closed range',
    );

    // -------------------------------------------------------------------
    section('bin filters - tiny-jsdoc --tag-has-description / --tag-no-description', '🏷️');
    // -------------------------------------------------------------------
    const tags = createFixture(
      [
        '/**',
        ' * With a value.',
        ' *',
        ' * @since — v1.0.0',
        ' */',
        'export function withValue() {}',
        '',
        '/**',
        ' * Without a value.',
        ' *',
        ' * @since',
        ' */',
        'export function withoutValue() {}',
        '',
      ].join('\n'),
    );
    dirs.push(tags);

    t.deepEqual(
      await listNames(tags, ['--tag-has-description', 'since']),
      ['With a value.'],
      '--tag-has-description keeps the tag with a value',
    );
    t.deepEqual(
      await listNames(tags, ['--tag-no-description', 'since']),
      ['Without a value.'],
      '--tag-no-description keeps the bare tag',
    );
    t.deepEqual(
      await listNames(tags, ['--tag-description-length', 'since=0']),
      ['Without a value.'],
      '--tag-description-length 0 matches the bare tag',
    );
    t.deepEqual(
      await listNames(tags, ['--tag-description-length', 'since=>0']),
      ['With a value.'],
      '--tag-description-length >0 matches the documented tag',
    );

    // -------------------------------------------------------------------
    section('bin filters - --min-tags / --max-tags / --has-tag / --lacks-tag', '👥');
    // -------------------------------------------------------------------
    const counted = createFixture(
      [
        '/** No tags. */',
        'export function none() {}',
        '',
        '/**',
        ' * One tag.',
        ' *',
        ' * @since — v1.0.0',
        ' */',
        'export function one() {}',
        '',
        '/**',
        ' * Two tags.',
        ' *',
        ' * @since — v1.0.0',
        ' * @param {string} x',
        ' */',
        'export function two(x) {}',
        '',
      ].join('\n'),
    );
    dirs.push(counted);

    t.deepEqual(
      await listNames(counted, ['--max-tags', '0']),
      ['No tags.'],
      '--max-tags 0 keeps the block without tags',
    );
    t.deepEqual(
      await listNames(counted, ['--min-tags', '2']),
      ['Two tags.'],
      '--min-tags 2 keeps the block with two tags',
    );
    t.deepEqual(
      await listNames(counted, ['--has-tag', 'param']),
      ['Two tags.'],
      '--has-tag keeps the block that has the tag',
    );
    t.deepEqual(
      await listNames(counted, ['--lacks-tag', 'since']),
      ['No tags.'],
      '--lacks-tag keeps the block without the tag',
    );
    t.deepEqual(
      await listNames(counted, ['--has-tag', 'since', '--lacks-tag', 'param']),
      ['One tag.'],
      '--has-tag and --lacks-tag compose',
    );

    // -------------------------------------------------------------------
    section('bin filters - tiny-check-since', '🏷️');
    // -------------------------------------------------------------------
    const since = createGitFixture(
      [
        '/** Documented. */',
        'export function documented() {}',
        '',
        'export function bare() {}',
        '',
      ].join('\n'),
    );
    dirs.push(since);

    for (const bin of [CHECK_SINCE, REMOVE_SINCE]) {
      const args = [since, '--dry-run'];
      const result = await run(bin, args);
      t.match(
        result.stdout.trimEnd(),
        /Total time: \d+\.\d{3} s$/,
        `${bin} ends with elapsed time`,
      );
      const json = await run(bin, [...args, '--json']);
      const { durationMs } = JSON.parse(json.stdout);
      t.ok(Number.isInteger(durationMs) && durationMs >= 0, `${bin} reports milliseconds`);
      const quiet = await run(bin, [...args, '--quiet']);
      t.equal(quiet.stdout, '', `${bin} hides elapsed time in quiet mode`);
    }

    t.deepEqual(
      await checkSinceNames(since, ['--no-jsdoc']),
      ['bare'],
      'tiny-check-since --no-jsdoc keeps the undocumented symbol',
    );
    t.deepEqual(
      await checkSinceNames(since, ['--has-jsdoc']),
      ['documented'],
      'tiny-check-since --has-jsdoc keeps the documented symbol',
    );
    t.deepEqual(
      await checkSinceNames(since, ['--has-description']),
      ['documented'],
      'tiny-check-since --has-description keeps the described symbol',
    );
    t.deepEqual(
      await checkSinceNames(since, ['--description-length', '11']),
      ['documented'],
      'tiny-check-since --description-length filters by length',
    );

    // -------------------------------------------------------------------
    section('bin filters - tiny-remove-since', '🧹');
    // -------------------------------------------------------------------
    await testSinceIndentation(t);
    await testSinceHistory(t);
    const removable = createFixture(
      [
        '/** Documented. */',
        'export function documented() {}',
        '',
        'export function bare() {}',
        '',
      ].join('\n'),
    );
    dirs.push(removable);

    const noJsdoc = await run(REMOVE_SINCE, [removable, '--no-jsdoc', '--dry-run']);
    t.equal(noJsdoc.code, 0, 'tiny-remove-since --no-jsdoc exits with 0');

    const hasJsdoc = await run(REMOVE_SINCE, [removable, '--has-jsdoc', '--dry-run']);
    t.equal(hasJsdoc.code, 0, 'tiny-remove-since --has-jsdoc exits with 0');

    // -------------------------------------------------------------------
    section('bin filters - describe moves a misplaced description', '🚚');
    // -------------------------------------------------------------------
    const misplaced = createFixture(
      [
        '/**',
        ' * @template {any} T',
        ' * In-memory cache manager to prevent duplicate requests.',
        ' * @since — v1.29.0',
        ' */',
        'export class Moved {}',
        '',
      ].join('\n'),
    );
    dirs.push(misplaced);

    const dry = await run(JSDOC, [misplaced, 'describe', '--no-color']);
    t.match(dry.stdout, /would move 1 description/, 'describe reports the dry run');
    t.ok(
      readFileSync(join(misplaced, 'fixture.mjs'), 'utf8').includes(' * @template'),
      'describe does not write without --fix',
    );

    await run(JSDOC, [misplaced, 'describe', '--fix', '--no-color']);
    const fixed = readFileSync(join(misplaced, 'fixture.mjs'), 'utf8');
    t.ok(
      fixed.indexOf('In-memory cache') < fixed.indexOf('@template'),
      'describe moves the description above the first tag',
    );

    const again = await run(JSDOC, [misplaced, 'describe', '--fix', '--no-color']);
    t.match(again.stdout, /every description is already above/, 'describe is idempotent');

    // A block that is already correct must never be touched, and a tag whose
    // text is a phrase (`@param`, `@example`) must never be treated as prose.
    const untouched = createFixture(
      [
        '/**',
        ' * Already correct.',
        ' *',
        ' * @since — v1.0.0',
        ' */',
        'export class Kept {}',
        '',
        '/**',
        ' * @example',
        ' * This is a sentence in a string.',
        ' */',
        'export class Example {}',
        '',
      ].join('\n'),
    );
    dirs.push(untouched);

    const before = readFileSync(join(untouched, 'fixture.mjs'), 'utf8');
    await run(JSDOC, [untouched, 'describe', '--fix', '--no-color']);
    t.equal(
      readFileSync(join(untouched, 'fixture.mjs'), 'utf8'),
      before,
      'describe leaves a correct block and an @example alone',
    );

    // A CRLF file has to stay CRLF end to end.
    const CR = String.fromCharCode(13);
    const crlf = createFixture(
      [
        '/**',
        ' * @template T',
        ' * A description that is long enough.',
        ' * @since 1.0.0',
        ' */',
        'export class Crlf {}',
        '',
      ].join(CR + '\n'),
    );
    dirs.push(crlf);

    await run(JSDOC, [crlf, 'describe', '--fix', '--no-color']);
    const crlfSource = readFileSync(join(crlf, 'fixture.mjs'), 'utf8');
    t.ok(
      !new RegExp('[^' + CR + ']\n').test(crlfSource),
      'describe keeps every line ending as CRLF',
    );
    t.ok(
      crlfSource.includes(' * A description that is long enough.' + CR + '\n'),
      'describe moves the description in a CRLF file',
    );

    // The whole tree must still parse after the rewrite.
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, ['--check', join(misplaced, 'fixture.mjs')]);
    t.ok(true, 'describe produces a file that still parses');

    // -------------------------------------------------------------------
    section('bin filters - check-since uses the package.json version', '⚙️');
    // -------------------------------------------------------------------
    // A symbol that is not committed yet belongs to the release being prepared,
    // which is the version in `package.json` -- not the last git tag.
    const versioned = mkdtempSync(join(tmpdir(), 'tiny-since-version-'));
    dirs.push(versioned);
    mkdirSync(join(versioned, 'src'), { recursive: true });
    writeFileSync(
      join(versioned, 'package.json'),
      JSON.stringify({ name: 'fixture', version: '9.9.9' }),
    );
    writeFileSync(join(versioned, 'src', 'old.mjs'), '/** Old. */\nexport function old() {}\n');

    const git = (...args) =>
      execFileSync('git', args, { cwd: versioned, stdio: 'ignore', env: { ...process.env } });
    git('init', '--quiet');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('add', '.');
    git('commit', '--quiet', '-m', 'init');
    git('tag', '1.0.0');

    // A brand new file, still uncommitted.
    writeFileSync(join(versioned, 'src', 'new.mjs'), '/** New. */\nexport function fresh() {}\n');

    await run(CHECK_SINCE, [join(versioned, 'src'), '--fix']);
    t.match(
      readFileSync(join(versioned, 'src', 'new.mjs'), 'utf8'),
      /@since — v9\.9\.9/,
      'check-since uses the package.json version for a new symbol',
    );
    t.match(
      readFileSync(join(versioned, 'src', 'old.mjs'), 'utf8'),
      /@since — v1\.0\.0/,
      'check-since keeps the git tag for a symbol that already shipped',
    );

    // The walk must stop at the git root: a `package.json` above the repository
    // belongs to another project and would give the wrong version.
    const NL = String.fromCharCode(10);
    const outside = mkdtempSync(join(tmpdir(), 'tiny-since-outside-'));
    dirs.push(outside);
    writeFileSync(
      join(outside, 'package.json'),
      JSON.stringify({ name: 'outside', version: '8.8.8' }),
    );

    const repo = join(outside, 'repo');
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'src', 'a.mjs'), '/** A. */' + NL + 'export function a() {}' + NL);

    const repoGit = (...args) =>
      execFileSync('git', args, { cwd: repo, stdio: 'ignore', env: { ...process.env } });
    repoGit('init', '--quiet');
    repoGit('config', 'user.email', 'test@example.com');
    repoGit('config', 'user.name', 'Test');
    repoGit('add', '.');
    repoGit('commit', '--quiet', '-m', 'init');
    repoGit('tag', '5.0.0');

    writeFileSync(join(repo, 'src', 'b.mjs'), '/** B. */' + NL + 'export function b() {}' + NL);
    await run(CHECK_SINCE, [join(repo, 'src'), '--fix']);
    t.match(
      readFileSync(join(repo, 'src', 'b.mjs'), 'utf8'),
      /@since — v5\.0\.0/,
      'check-since never reads a package.json above the git root',
    );

    // -------------------------------------------------------------------
    section('bin filters - combined with the existing flags', '🔗');
    // -------------------------------------------------------------------
    t.deepEqual(
      await listNames(mixed, ['--has-jsdoc', '--kind', 'function', '--name', 'documented']),
      ['Documented.'],
      'The new flags compose with --kind and --name',
    );
    t.deepEqual(
      await listNames(mixed, ['--has-jsdoc', '--description-length', '>=1000']),
      [],
      'A range that matches nothing returns an empty list',
    );
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }

  return t.summary();
};

export default testBinFilters;
