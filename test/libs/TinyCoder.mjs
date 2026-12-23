import * as disk from 'node:fs/promises';
import { openBrowserTools } from '../../dist/v1/coder/Browser.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as util from 'node:util';
import { isBuiltin } from 'node:module';
import TinyCoder from '../../dist/v1/coder/TinyCoder.mjs';
import { TinyCoder as EditChat } from '../../dist/v1/bin/edit/index.mjs';
import { TestRunner } from './_helpers.mjs';

export default async function testTinyCoder() {
  const t = new TestRunner('TinyCoder');
  const root = await mkdtemp(join(tmpdir(), 'tinycoder-'));
  const env = join(root, '.env');
  try {
    t.equal(TinyCoder, EditChat, 'tiny-edit exposes the same constructor');
    assert.throws(() => new TinyCoder());
    assert.throws(() => new TinyCoder(env));
    {
      const file = join(root, 'example.ts');
      const source = '/** Increment. */\nexport function inc(x: number) { return x + 1; }';
      await writeFile(file, source);
      await writeFile(env, 'TINY_CODER_STORAGE=files');
      const fs = { ...disk, exists: async (path) => existsSync(path) };
      const tools = await openBrowserTools(fs, env);
      const { id: browserId } = await tools.coder.create();
      const ops = [
        { op: 'replace', literal: true, expect: 1, pattern: 'x + 1', replacement: 'x + 2' },
      ];
      const preview = await tools.edit('example.ts', ops);
      t.ok(!preview.written && preview.diff.includes('x + 2'), 'browser preview includes diff');
      t.equal(await tools.read('example.ts'), source, 'preview preserves source');
      await assert.rejects(tools.read('.env'), /Private/);
      await assert.rejects(tools.read('../example.ts'), /outside/);
      await assert.rejects(tools.read('.tiny-coder/' + browserId + '.json'), /Private/);
      await assert.rejects(
        tools.coder.run(browserId, 'edit', async () => ({
          name: 'edit',
          file: 'example.ts',
          operations: ops,
          write: true,
        })),
        /denied/,
      );
      t.equal(await tools.read('example.ts'), source, 'model edits require approval');
      await tools.coder.tool(browserId, {
        name: 'edit',
        file: 'example.ts',
        operations: ops,
        write: true,
      });
      t.ok((await tools.read('example.ts')).includes('x + 2'), 'browser host commits an edit');
      await tools.describe('example.ts', 'inc', 'Add two.', {
        write: true,
        tags: [{ op: 'set', tag: 'param', name: 'x', description: 'Input.' }],
      });
      t.equal(
        (await tools.jsdoc('example.ts')).blocks[0].tags[0].name,
        'x',
        'browser edits a named parameter',
      );
      t.equal(
        (await tools.jsdoc('example.ts')).blocks[0].description,
        'Add two.',
        'updates exact JSDoc block',
      );
      await tools.coder.close();
      const reopened = await openBrowserTools(fs, env);
      t.equal(
        (await reopened.coder.get(browserId)).messages.length,
        2,
        'browser transcript persists',
      );
      await reopened.coder.remove(browserId);
      await reopened.coder.close();
      const cli = (name, ...args) => {
        const result = spawnSync(
          process.execPath,
          [
            fileURLToPath(new URL('../../dist/v1/bin/' + name + '.mjs', import.meta.url)),
            '--prompt',
            ...args,
          ],
          { encoding: 'utf8' },
        );
        assert.equal(result.status, 0, result.stderr);
        t.ok(result.stderr.includes('tiny-'), 'prompt on stderr for ' + name);
        return JSON.parse(result.stdout);
      };
      cli('edit', 'view', file, '--json');
      cli('jsdoc', file, 'list', '--json');
      if (util.parseEnv) {
        const chat = cli('coder', '--env', env, 'create', 'Review');
        const message = cli('coder', '--env', env, 'jsdoc', chat.id, 'example.ts');
        t.equal(JSON.parse(message.content)[0].description, 'Add two.', 'coder captures JSDoc');
        const cleanup = new TinyCoder(env);
        await cleanup.remove(chat.id);
        await cleanup.close();
      }
    }
    if (!util.parseEnv) return t.summary();
    await writeFile(env, 'TINY_CODER_STORAGE=unknown');
    assert.throws(() => new TinyCoder(env), /STORAGE/);
    await writeFile(env, 'TINY_CODER_STORAGE=pg');
    await assert.rejects(new TinyCoder(env).list(), /PostgreSQL URL/);
    for (const name of ['a', 'b']) {
      await mkdir(join(root, name));
      await writeFile(join(root, name, 'example'), 'hello');
    }
    for (const mode of isBuiltin('node:sqlite') ? ['files', 'sqlite'] : ['files']) {
      const settings = ['TINY_CODER_STORAGE=' + mode, 'TINY_CODER_DIR=' + mode];
      if (mode === 'sqlite') {
        const { DatabaseSync } = await import('node:sqlite');
        for (const invalid of [
          'TINY_CODER_TABLE=bad;sql',
          'TINY_CODER_RECORDS_TABLE=TINY_CODER',
          'TINY_CODER_DATABASE=../other.db',
        ]) {
          await writeFile(env, settings.concat(invalid).join('\n'));
          await assert.rejects(new TinyCoder(env).list(), /Invalid|distinct/);
        }
        assert.equal(existsSync(join(root, mode)), false);
        await writeFile(env, 'TINY_CODER_STORAGE=sqlite');
        const defaults = new TinyCoder(env);
        await defaults.create();
        await defaults.close();
        const db = new DatabaseSync(join(root, '.tiny-coder', 'tiny-coder.sqlite'), {
          readOnly: true,
        });
        try {
          t.equal(
            db.prepare('SELECT count(*) AS n FROM tiny_coder').get().n,
            1,
            'Default transcript table',
          );
          t.equal(
            db.prepare('SELECT count(*) AS n FROM tiny_coder_records').get().n,
            0,
            'Default records table',
          );
        } finally {
          db.close();
        }
        await mkdir(join(root, mode));
        const app = new DatabaseSync(join(root, mode, 'app.db'));
        try {
          app.exec(
            'CREATE TABLE accounts (id INTEGER PRIMARY KEY); INSERT INTO accounts VALUES (42)',
          );
        } finally {
          app.close();
        }
        settings.push(
          'TINY_CODER_DATABASE=app.db',
          'TINY_CODER_TABLE=Order',
          'TINY_CODER_RECORDS_TABLE=app-records',
        );
      }
      await writeFile(env, settings.join('\n'));
      const chat = new TinyCoder(env);
      const { id } = await chat.create();
      const system = await chat.append(id, 'system', 'Stay concise');
      await chat.append(id, 'user', 'Hello');
      await chat.append(id, 'assistant', 'Hi');
      await assert.rejects(chat.compact(id, { keep: 1, summarize: async () => '' }));
      t.equal((await chat.get(id)).through, 0, 'Failed summaries preserve history');
      const context = await chat.compact(id, {
        keep: 1,
        summarize: async (input) => input.messages[0].content,
      });
      t.equal(context.summary, 'Hello', 'Compact older messages');
      t.equal(context.messages[0].id, system.id, 'Retain system instructions');
      const branch = await chat.fork(id, system.id);
      t.equal(branch.messages.length, 1, 'Branch at message');
      await chat.remove(branch.id);
      await assert.rejects(chat.get('../bad'));
      await assert.rejects(chat.tool(id, { name: 'read', file: '.env' }), /Private/);
      await assert.rejects(chat.tool(id, { name: 'attach', file: '../outside' }), /sandbox/);
      await assert.rejects(
        chat.run(id, 'No', async () => ({ name: 'comment', text: 'blocked' })),
        /denied/,
      );
      await assert.rejects(
        chat.run(id, 'Cancel', async () => 'oops', { signal: AbortSignal.abort() }),
      );
      const other = new TinyCoder(env);
      await assert.rejects(
        chat.run(id, 'Race', async () => {
          await assert.rejects(chat.rename(id, 'busy'), /busy/);
          await other.rename(id, 'winner');
          return 'stale';
        }),
        /changed/,
      );
      await other.close();
      let chunks = '';
      const reply = await chat.run(
        id,
        'Read',
        async ({ messages }, { emit }) => {
          if (messages.at(-1).role !== 'tool') return { name: 'read', file: 'a/example' };
          const text = JSON.parse(messages.at(-1).content);
          emit(text);
          return text;
        },
        {
          approve: (call) => call.name === 'read',
          onChunk: (value) => (chunks += value),
          compact: { keep: 1, maxChars: 1, summarize: async ({ summary }) => summary + '!' },
        },
      );
      t.equal(chunks, 'hello', 'Stream provider output');
      t.equal(reply.content, 'hello', 'Feed tool result to provider');
      const call = async (request) => JSON.parse((await chat.tool(id, request)).content);
      const edit = {
        name: 'edit',
        file: 'a/example',
        operations: [{ op: 'replace', pattern: 'hello', replacement: 'new', literal: true }],
      };
      t.equal((await call(edit)).written, false, 'Preview edits');
      await call({ ...edit, write: true });
      t.equal(await readFile(join(root, 'a/example'), 'utf8'), 'new', 'Apply edits');
      t.equal((await call({ name: 'history' })).length, 1, 'Record writes');
      t.equal(
        (await call({ name: 'verifyHash', reference: 'a', target: 'b' })).summary.different,
        1,
        'Compare folders',
      );
      for (const request of [
        { name: 'comment', text: 'note' },
        { name: 'task', title: 'todo' },
        { name: 'attach', file: 'a/example' },
      ]) {
        const record = await call(request);
        const list = await call({
          name: request.name === 'attach' ? 'attachments' : request.name + 's',
        });
        t.equal(list[0].id, record.id, 'Share ' + request.name);
      }
      const snapshot = await chat.get(id);
      await chat.close();
      await assert.rejects(chat.list(), /closed/);
      const next = new TinyCoder(env);
      assert.deepEqual(await next.get(id), snapshot);
      t.equal((await next.list())[0].title, 'winner', mode + ' persists conversations');
      await next.remove(id);
      await next.close();
      await writeFile(join(root, 'a/example'), 'hello');
      if (mode === 'files') {
        for (const kind of ['history', 'comments', 'tasks', 'attachments'])
          await rm(join(root, '.tiny-edit-' + kind), { recursive: true });
      } else {
        const invoke = (bin, args, status = 0) => {
          const path = fileURLToPath(new URL('../../dist/v1/bin/' + bin + '.mjs', import.meta.url));
          const result = spawnSync(process.execPath, [path, ...args, '--env', env, '--json'], {
            cwd: root,
            encoding: 'utf8',
          });
          if (result.error) throw result.error;
          assert.equal(result.status, status, result.stderr);
          return JSON.parse(result.stdout);
        };
        const edit = (...args) => invoke('edit', args);
        const note = edit('comments', 'list')[0];
        t.equal(note.text, 'note', 'CLI reads TinyCoder notes');
        edit('comments', 'edit', note.id, 'updated');
        edit('comments', 'add', 'preview', '--dry-run');
        const task = edit('tasks', 'list')[0];
        const item = edit('tasks', 'add', task.id, 'step').record.items[0];
        edit('tasks', 'done', task.id, item.id);
        const agent = new TinyCoder(env);
        const session = await agent.create();
        const load = async (name) => JSON.parse((await agent.tool(session.id, { name })).content);
        assert.deepEqual(
          (await load('comments')).map((row) => row.text),
          ['updated'],
        );
        t.equal((await load('tasks'))[0].items[0].done, true, 'TinyCoder reads CLI changes');
        const bytes = Buffer.from([0, 255, 1, 128, 0]);
        await writeFile(join(root, 'binary'), bytes);
        const file = edit('attachments', 'add', 'binary', '--comment', note.id).record;
        edit('attachments', 'link', file.id, '--task', task.id, '--item', item.id);
        edit('attachments', 'export', file.id, 'copy');
        assert.deepEqual(await readFile(join(root, 'copy')), bytes);
        edit('attachments', 'delete', file.id);
        t.equal((await load('attachments')).length, 1, 'Database attachment removal');
        edit('replace', 'a/example', '--pattern', 'hello', '--replacement', 'changed');
        t.equal((await load('history')).length, 2, 'Shared edit history');
        t.equal(edit('history', 'list').length, 2, 'CLI reads both entries');
        await agent.close();
        const report = invoke('verifyHash', ['a', 'b'], 1);
        const { DatabaseSync } = await import('node:sqlite');
        const db = new DatabaseSync(join(root, mode, 'app.db'), { readOnly: true });
        try {
          t.equal(
            db.prepare('SELECT id FROM accounts').get().id,
            42,
            'Preserve existing application rows',
          );
          assert.deepEqual(
            db
              .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
              .all()
              .map((row) => row.name),
            ['Order', 'accounts', 'app-records'],
          );
          const reports = db
            .prepare('SELECT body FROM "app-records" WHERE scope LIKE ?')
            .all('["verifyHash",%')
            .map((row) => JSON.parse(row.body));
          t.equal(reports.length, 2, 'Persist CLI and TinyCoder hash reports');
          assert.deepEqual(reports.find((row) => !row.conversationId).summary, report.summary);
        } finally {
          db.close();
        }
        for (const kind of ['history', 'comments', 'tasks', 'attachments'])
          assert.equal(existsSync(join(root, '.tiny-edit-' + kind)), false);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  return t.summary();
}
