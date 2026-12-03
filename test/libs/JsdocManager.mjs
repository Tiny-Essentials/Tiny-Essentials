#!/usr/bin/env node
/**
 * @fileoverview Tests for the JSDoc manager (`src/v1/bin/jsdoc.mjs`).
 *
 * The suite runs the CLI as a child process against a temporary folder, so it
 * exercises exactly what a user gets from the terminal: the parser, the filter
 * engine and the writer. The programmatic API is exercised in process.
 *
 * @since — v1.31.0
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { load, parseSource } from '../../dist/v1/bin/jsdoc/index.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CLI = join(ROOT, 'dist/v1/bin/jsdoc.mjs');

const SAMPLE = `/**
 * A sample function.
 *
 * @param {string} name The name.
 * @returns {string}
 * @since 1.0.0
 */
export function greet(name) {
  return \`hi \${name}\`;
}

/**
 * A box.
 *
 * @template T
 */
export class Box {
  /**
   * The value.
   *
   * @returns {T}
   */
  get value() {
    return this._v;
  }
}

export function undocumented(a, b) {
  return a + b;
}
`;

/**
 * Runs the CLI and returns `{ code, stdout, stderr }`.
 *
 * @param {string[]} args
 * @param {string} cwd
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
function cli(args, cwd) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      code: error.status ?? 1,
      stdout: error.stdout?.toString() ?? '',
      stderr: error.stderr?.toString() ?? '',
    };
  }
}

/**
 * @param {string} name
 * @param {() => void|Promise<void>} fn
 */
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`  FAIL ${name}`);
    throw error;
  }
}

export default async function run() {
  console.log('JsdocManager');

  const dir = mkdtempSync(join(tmpdir(), 'tiny-jsdoc-'));
  const file = join(dir, 'sample.mjs');
  writeFileSync(file, SAMPLE);

  try {
    await test('lists every block', () => {
      const { stdout } = cli([file, 'list', '--no-color'], dir);
      assert.match(stdout, /3 block\(s\)/);
    });

    await test('is marked as beta', () => {
      const { stdout } = cli(['--version'], dir);
      assert.match(stdout.trim(), /-beta$/);
    });

    await test('reports the start and the end line of a block', () => {
      const { stdout } = cli([file, 'list', '--json'], dir);
      const [first] = JSON.parse(stdout);
      assert.equal(first.line, 1);
      assert.equal(first.endLine, 7);
      assert.ok(first.endLine > first.line);
    });

    await test('filters by free text', () => {
      const { stdout } = cli([file, 'list', '--text', 'sample function', '--json'], dir);
      assert.equal(JSON.parse(stdout).length, 1);
    });

    await test('filters by tag', () => {
      const { stdout } = cli([file, 'list', '--tag', 'template', '--json'], dir);
      assert.equal(JSON.parse(stdout).length, 1);
    });

    await test('filters by missing tag', () => {
      const { stdout } = cli([file, 'list', '--missing-tag', 'since', '--json'], dir);
      assert.equal(JSON.parse(stdout).length, 2);
    });

    await test('filters by @since range', () => {
      const hit = cli([file, 'list', '--since', '>=1.0.0 <2.0.0', '--json'], dir);
      assert.equal(JSON.parse(hit.stdout).length, 1);

      const miss = cli([file, 'list', '--since', '>=2.0.0', '--json'], dir);
      assert.equal(JSON.parse(miss.stdout).length, 0);
    });

    await test('filters by tag value', () => {
      const { stdout } = cli([file, 'list', '--tag-value', 'param=name', '--json'], dir);
      assert.equal(JSON.parse(stdout).length, 1);
    });

    await test('filters by regex', () => {
      const { stdout } = cli([file, 'list', '--regex', 'A box', '--json'], dir);
      assert.equal(JSON.parse(stdout).length, 1);
    });

    await test('reports coverage', () => {
      const { stdout } = cli([file, 'coverage', '--json'], dir);
      const report = JSON.parse(stdout);
      assert.equal(report.summary.total, 4);
      assert.equal(report.summary.missing, 1);
      assert.equal(report.missing[0].name, 'undocumented');
    });

    await test('counts tags', () => {
      const { stdout } = cli([file, 'tags', '--json'], dir);
      assert.equal(JSON.parse(stdout).param, 1);
    });

    await test('detects an unused @template', () => {
      const { code, stdout } = cli([file, 'templates', '--json'], dir);
      assert.equal(code, 1);
      assert.equal(JSON.parse(stdout)[0].template, 'T');
    });

    await test('adds a tag with edit --fix', () => {
      const target = join(dir, 'edit.mjs');
      writeFileSync(target, SAMPLE);
      cli([target, 'edit', '--text', 'A box', '--set', 'since=1.2.0', '--fix'], dir);
      assert.match(readFileSync(target, 'utf8'), /@since 1\.2\.0/);
    });

    await test('removes a block', () => {
      const target = join(dir, 'remove.mjs');
      writeFileSync(target, SAMPLE);
      cli([target, 'remove', '--text', 'A box', '--fix'], dir);
      assert.doesNotMatch(readFileSync(target, 'utf8'), /A box/);
    });

    await test('adds a block above a declaration', () => {
      const target = join(dir, 'add.mjs');
      writeFileSync(target, SAMPLE);
      cli(
        [
          target,
          'add',
          '--line',
          '27',
          '--description',
          'Added',
          '--add-tag',
          'since=3.0.0',
          '--fix',
        ],
        dir,
      );
      assert.match(readFileSync(target, 'utf8'), /Added[\s\S]*@since 3\.0\.0/);
    });

    // -- programmatic API --------------------------------------------------

    await test('parseSource parses a string', () => {
      const parsed = parseSource('/** Hi. */\nexport function a() {}');
      assert.equal(parsed.blocks.length, 1);
      assert.equal(parsed.blocks[0].description, 'Hi.');
    });

    await test('load() returns a manager with the parsed files', async () => {
      const manager = await load([file]);
      assert.equal(manager.parsed.length, 1);
      assert.equal(manager.query().length, 3);
    });

    await test('query() applies the same filters as the CLI', async () => {
      const manager = await load([file]);
      assert.equal(manager.query({ tag: ['template'] }).length, 1);
      assert.equal(manager.query({ missingTag: ['since'] }).length, 2);
      assert.equal(manager.query({ since: '>=1.0.0 <2.0.0' }).length, 1);
    });

    await test('tags() and coverage() summarise the tree', async () => {
      const manager = await load([file]);
      assert.ok(manager.tags().some((entry) => entry.tag === 'param'));
      assert.equal(manager.coverage().summary.missing, 1);
    });

    await test('edit() + save() rewrites the file', async () => {
      const target = join(dir, 'api-edit.mjs');
      writeFileSync(target, SAMPLE);

      const manager = await load([target]);
      const changed = manager.edit({ text: 'A box' }, [
        { op: 'set', tag: 'since', description: '9.9.9' },
      ]);
      assert.equal(changed, 1);
      assert.equal(manager.changed().length, 1);

      await manager.save();
      assert.match(readFileSync(target, 'utf8'), /@since 9\.9\.9/);
    });

    await test('remove() drops the matching blocks', async () => {
      const target = join(dir, 'api-remove.mjs');
      writeFileSync(target, SAMPLE);

      const manager = await load([target]);
      assert.equal(manager.remove({ text: 'A box' }), 1);
      await manager.save();
      assert.doesNotMatch(readFileSync(target, 'utf8'), /A box/);
    });

    await test('add() inserts a block above a line', async () => {
      const target = join(dir, 'api-add.mjs');
      writeFileSync(target, SAMPLE);

      const manager = await load([target]);
      const added = manager.add({
        file: target,
        line: 27,
        description: 'From the API',
        tags: [{ tag: 'since', description: '4.0.0' }],
      });
      assert.equal(added, true);

      await manager.save();
      assert.match(readFileSync(target, 'utf8'), /From the API[\s\S]*@since 4\.0\.0/);
    });

    await test('save({ dryRun: true }) does not write', async () => {
      const target = join(dir, 'api-dry.mjs');
      writeFileSync(target, SAMPLE);
      const before = readFileSync(target, 'utf8');

      const manager = await load([target]);
      manager.edit({}, [{ op: 'set', tag: 'since', description: '0.0.0' }]);
      assert.equal((await manager.save({ dryRun: true })).length, 1);
      assert.equal(readFileSync(target, 'utf8'), before);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
