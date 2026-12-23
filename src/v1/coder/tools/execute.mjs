/**
 * @fileoverview Dispatch trusted host calls and approved model requests to workspace tools.
 * TinyCoder handles approval and persists the returned result as a tool message.
 */
import { parseFile } from '../../bin/jsdoc/parser.mjs';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import * as editor from '../../bin/edit/index.mjs';
import { verifyHash } from '../../bin/verifyHash.mjs';

/** @typedef {import('./calls.mjs').ToolCall} ToolCall */

/**
 * Execute one approved workspace operation.
 * @param {string} root Workspace.
 * @param {string} secret Environment file.
 * @param {string} folder Chat data directory.
 * @param {string} id Conversation ID.
 * @param {ToolCall} call Approved arguments.
 * @param {import('../storage/records.mjs').WorkspaceRecords} [records] Database records for this operation.
 * @returns {Promise<unknown>} Native tiny-edit or verifyHash result.
 * @throws {Error} If a path is forbidden, the tool is unknown or the operation fails.
 * @since — v1.30.16
 */
export async function execute(root, secret, folder, id, call, records) {
  const config = editor.readConfig(root)?.config ?? {};
  const sandbox = editor.createSandbox({ root, deny: config.sandbox?.deny });
  /**
   * Apply workspace rules before checking resolved paths for private chat data.
   * @param {string} target Workspace-relative or absolute path.
   * @returns {string} Authorized absolute path.
   */
  const guard = (target) => {
    const path = sandbox(resolve(root, target));
    const real = editor.realpathLoose(path);
    if (real === realpathSync(secret) || editor.isInside(folder, real))
      throw new Error('Private chat path');
    return path;
  };
  const collection = (kind) => guard(config[kind] || '.tiny-edit-' + kind);
  const options = (kind) => ({
    records,
    dir: collection(kind),
    guard,
    write: true,
    author: 'TinyCoder ' + id,
  });
  if (records && ['comments', 'tasks', 'attachments', 'history'].includes(call.name))
    await records.load(call.name, collection(call.name));
  switch (call.name) {
    case 'jsdoc':
      return parseFile(call.file, editor.readSource(guard(call.file))).blocks;
    case 'read':
      return editor.readSource(guard(call.file));
    case 'edit': {
      const file = guard(call.file);
      const history = collection('history');
      const before = editor.readSource(file);
      const result = editor.edit(file, call.operations, { write: call.write === true });
      if (result.written) {
        const entry = editor.createEntry({
          file,
          before,
          after: result.source,
          command: 'edit',
          cwd: root,
          metadata: { conversationId: id },
        });
        if (records) records.collection('history', history).save(entry);
        else editor.writeEntry(history, entry);
      }
      return result;
    }
    case 'history':
      return records
        ? records.collection('history', collection('history')).list()
        : editor.readHistory(collection('history'));
    case 'comments':
      return editor.comments(options('comments')).list();
    case 'comment':
      return editor.comments(options('comments')).add(call.text);
    case 'tasks':
      return editor.tasks(options('tasks')).list();
    case 'task':
      return editor.tasks(options('tasks')).create(call.title);
    case 'attachments':
      return editor.attachments(options('attachments')).list();
    case 'attach':
      return editor.attachments(options('attachments')).add(guard(call.file));
    case 'verifyHash': {
      const paths = [guard(call.reference), guard(call.target)];
      for (const path of paths)
        if ([secret, folder].some((value) => editor.isInside(realpathSync(path), value)))
          throw new Error('Cannot compare private chat directories');
      const report = await verifyHash(paths[0], paths[1]);
      await records?.report(report, id);
      return report;
    }
    default:
      throw new Error('Unknown tool');
  }
}
