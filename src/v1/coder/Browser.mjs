/** @fileoverview Asynchronous workspace tools for a host-supplied TinyFSCore filesystem. */
import { dirname, resolve, join } from '../libs/fs/path.mjs';
import { applyOperations } from '../bin/edit/ops.mjs';
import { unifiedDiff } from '../bin/edit/text.mjs';
import { parseFile } from '../bin/jsdoc/parser.mjs';
import { nameOf } from '../bin/jsdoc/filter.mjs';
import { collectDeclarations } from '../bin/jsdoc/coverage.mjs';
import { replaceBlock, applyTagOperations } from '../bin/jsdoc/writer.mjs';
import ConversationEngine from './ConversationEngine.mjs';
export { prompts } from '../bin/shared/prompts.mjs';
export * as operations from '../bin/edit/ops.mjs';
export * as writer from '../bin/jsdoc/writer.mjs';

/**
 * @typedef {Pick<import('../libs/fs/index.mjs').default,'readFile'|'writeFile'|'exists'|'mkdir'|'readdir'|'unlink'>} WorkspaceFS
 * @typedef {{write?:boolean}} WriteOptions
 * @typedef {WriteOptions & {tags?:import('../bin/jsdoc/writer.mjs').TagOperation[]}} DescriptionOptions
 */

/**
 * Open a file-backed browser workspace. Supply a dedicated filesystem without symlinks.
 * @param {WorkspaceFS} fs TinyOPFSFileSystem or compatible host adapter.
 * @param {string} envFile Explicit UTF-8 settings file.
 * @param {import('./types.mjs').ChatOptions} [options] Workspace and private folder.
 * @since — v1.30.16
 */
export async function openBrowserTools(fs, envFile, options = {}) {
  if (!envFile?.trim()) throw new Error('Expected environment file');
  const secret = resolve('/', envFile);
  const text = async (path) => String(await fs.readFile(path, { encoding: 'utf8' }));
  const env = new Map();
  for (const line of (await text(secret)).split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const match = /^\s*([\w]+)\s*=\s*([^'"#]*?)\s*(?:#.*)?$/.exec(line);
    if (!match) throw new Error('Use unquoted KEY=value browser settings');
    env.set(match[1], match[2]);
  }
  if ((env.get('TINY_CODER_STORAGE') ?? 'files') !== 'files')
    throw new Error('Browser storage requires files');
  const root = resolve(dirname(secret), options.root ?? '.');
  const folder = resolve(root, options.dir ?? env.get('TINY_CODER_DIR') ?? '.tiny-coder');
  const inside = (base, path) => base === '/' || path === base || path.startsWith(base + '/');
  if (!inside(root, folder) || folder === root || inside(folder, secret))
    throw new Error('Invalid private folder');
  const guard = (file) => {
    const path = resolve(root, file);
    if (!inside(root, path) || path === secret || inside(folder, path))
      throw new Error('Private or outside workspace');
    return path;
  };
  /** @param {string} file Workspace path. */
  const read = async (file) => text(guard(file));
  /**
   * @param {string} file Workspace path.
   * @param {string} before Original text.
   * @param {string} source Proposed text.
   * @param {boolean} [write] Explicit persistence.
   */
  const save = async (file, before, source, write) => {
    const changed = before !== source;
    const written = changed && write === true;
    if (written) await fs.writeFile(guard(file), source);
    return {
      source,
      changed,
      written,
      diff: unifiedDiff(before, source, { from: file, to: file }),
    };
  };
  /**
   * Preview or apply an ordered batch of tiny-edit operations.
   * @param {string} file Existing file.
   * @param {Parameters<typeof applyOperations>[1]} operations Text transformations.
   * @param {WriteOptions} [settings] Explicit persistence.
   */
  async function edit(file, operations, settings = {}) {
    const before = await read(file);
    const result = applyOperations(before, operations);
    return { ...result, ...(await save(file, before, result.source, settings.write)) };
  }
  /**
   * Inspect documented blocks and declarations together.
   * @param {string} file JavaScript or TypeScript path.
   */
  async function jsdoc(file) {
    const source = await read(file);
    return { ...parseFile(file, source), declarations: collectDeclarations(source) };
  }
  /**
   * Change one named block, preserving tags unless tag operations are supplied.
   * @param {string} file JavaScript or TypeScript path.
   * @param {string} name Exact declaration name.
   * @param {string} description New prose.
   * @param {DescriptionOptions} [settings] Optional tag operations and persistence.
   */
  async function describe(file, name, description, settings = {}) {
    const { source, blocks } = await jsdoc(file);
    const selected = blocks.filter((block) => nameOf(block, source) === name);
    if (!name || selected.length !== 1) throw new Error('Expected one named JSDoc block');
    const block = selected[0];
    return save(
      file,
      source,
      replaceBlock(source, block, applyTagOperations(block, settings.tags ?? [], { description })),
      settings.write,
    );
  }
  const pathFor = (id) => join(folder, id + '.json');
  const get = async (id) => JSON.parse(await text(pathFor(id)));
  const commit = async (chat, remove = false) => {
    const path = pathFor(chat.id);
    const update = async () => {
      if (((await fs.exists(path)) ? (await get(chat.id)).revision : 0) !== chat.revision)
        throw new Error('Stale conversation');
      if (remove) return fs.unlink(path);
      await fs.writeFile(path, JSON.stringify({ ...chat, revision: chat.revision + 1 }));
    };
    if (globalThis.navigator?.locks) await navigator.locks.request('tiny-coder:' + path, update);
    else await update();
  };
  /** @returns {Promise<import('./storage/store.mjs').Store>} Local JSON transcripts. */
  async function open() {
    await fs.mkdir(folder, { recursive: true });
    return {
      get,
      save: (chat) => commit(chat),
      remove: (chat) => commit(chat, true),
      close: async () => {},
      async list() {
        const names = await fs.readdir(folder);
        return Promise.all(
          names
            .map(String)
            .filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
            .map((name) => get(name.slice(0, -5))),
        );
      },
    };
  }
  const coder = new ConversationEngine(open, async (store, id, call) => {
    switch (call.name) {
      case 'read':
        return read(call.file);
      case 'jsdoc':
        return (await jsdoc(call.file)).blocks;
      case 'edit':
        return edit(call.file, call.operations, { write: call.write });
      default:
        throw new Error('Unsupported browser tool: ' + call.name);
    }
  });
  return { coder, read, edit, jsdoc, describe };
}
