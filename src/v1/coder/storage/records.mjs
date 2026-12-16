/**
 * @fileoverview SQL workspace records shared by TinyCoder, tiny-edit and tiny-verify-hash.
 * Each operation owns its metadata snapshot and queue of revision-checked writes.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as util from 'node:util';
import { openStore } from './store.mjs';

/**
 * Run one binary invocation with the explicitly chosen TinyCoder environment.
 * @template T
 * @param {string|undefined} envFile Environment path, omitted for ordinary filesystem commands.
 * @param {(records?:ReturnType<typeof workspaceRecords>)=>T|Promise<T>} action Command.
 * @returns {Promise<T>} Command result after releasing any connection opened here.
 * @since — v1.30.16
 */
export async function withWorkspace(envFile, action) {
  if (envFile === undefined) return action();
  if (!envFile.trim()) throw new Error('Missing value for --env');
  const file = realpathSync(envFile);
  if (!util.parseEnv) throw new Error('Database commands require Node.js with util.parseEnv');
  const env = util.parseEnv(readFileSync(file, 'utf8'));
  if ((env.TINY_CODER_STORAGE ?? 'files') === 'files') return action();
  const store = await openStore(env, resolve(dirname(file), env.TINY_CODER_DIR ?? '.tiny-coder'));
  try {
    return await action(workspaceRecords(store));
  } finally {
    await store.close();
  }
}

/**
 * Database operations for one command. Load metadata before reading or updating a scope.
 * @typedef {Object} WorkspaceRecords
 * @property {(kind:string,folder:string,exportId?:string)=>Promise<void>} load Cache the selected collection and optionally one attachment payload.
 * @property {(kind:string,folder:string)=>RecordCollection} collection Access a scope identified by kind and absolute path.
 * @property {()=>Promise<void>} flush Apply queued statements in order. A later failure does not roll back earlier statements.
 * @property {(report:Awaited<ReturnType<typeof import('../../bin/verifyHash.mjs').verifyHash>>,conversationId?:string)=>Promise<void>} report Save a comparison immediately, optionally linked to a conversation.
 */

/**
 * Snapshot access for a single workspace collection. Mutations are queued until flush.
 * @typedef {Object} RecordCollection
 * @property {()=>any[]} list Decode loaded metadata in descending ID order.
 * @property {(id:string)=>any} show Decode one record or throw if absent.
 * @property {(id:string)=>Buffer} payload Decode the attachment selected for export.
 * @property {(record:Record<string,unknown>,payload?:string)=>void} save Queue an insert or revision-checked update. New attachment bytes are encoded as base64.
 * @property {(id:string)=>void} remove Queue deletion of the loaded revision.
 */

/**
 * Bridge one synchronous editor operation to the async database driver.
 * Load metadata only for the selected collections. Fetch binary data only for export.
 * @param {import('./store.mjs').Store} store Current chat connection.
 * @returns {WorkspaceRecords|undefined} Operation-local adapter, absent in filesystem mode.
 * @since — v1.30.16
 */
export function workspaceRecords(store) {
  const { query, recordsTable: recordsName } = store;
  if (!query) return undefined;
  const loaded = new Map();
  const pending = [];
  const key = (kind, folder) => JSON.stringify([kind, resolve(folder)]);
  return {
    /**
     * Avoid retrieving binary content for listings. Verify the metadata revision
     * when reading a payload so a concurrent change cannot mix two versions.
     */
    async load(kind, folder, exportId = undefined) {
      const scope = key(kind, folder);
      const rows = await query(
        `SELECT id,body,revision FROM ${recordsName} WHERE scope=$1 ORDER BY id DESC`,
        [scope],
      );
      const records = new Map(rows.map((row) => [row.id, row]));
      loaded.set(scope, records);
      if (exportId && records.has(exportId)) {
        const row = records.get(exportId);
        const [data] = await query(
          `SELECT payload FROM ${recordsName} WHERE scope=$1 AND id=$2 AND revision=$3`,
          [scope, exportId, row.revision],
        );
        if (!data) throw new Error('Attachment changed. Retry export.');
        row.payload = data.payload;
      }
    },
    collection(kind, folder) {
      const scope = key(kind, folder);
      const records = loaded.get(scope);
      const row = (id) => {
        const item = records?.get(id);
        if (!item) throw new Error('Record not found: ' + id);
        return item;
      };
      return {
        list: () => Array.from(records.values(), (item) => JSON.parse(item.body)),
        show: (id) => JSON.parse(row(id).body),
        payload: (id) => Buffer.from(row(id).payload, 'base64'),
        save(record, payload = null) {
          const body = JSON.stringify(record);
          const existing = records?.get(record.id);
          pending.push(
            existing
              ? [
                  `UPDATE ${recordsName} SET body=$1,revision=revision+1 WHERE scope=$2 AND id=$3 AND revision=$4`,
                  [body, scope, record.id, existing.revision],
                ]
              : [
                  `INSERT INTO ${recordsName} (scope,id,revision,body,payload) VALUES ($1,$2,1,$3,$4)`,
                  [scope, record.id, body, payload],
                ],
          );
        },
        remove(id) {
          pending.push([
            `DELETE FROM ${recordsName} WHERE scope=$1 AND id=$2 AND revision=$3`,
            [scope, id, row(id).revision],
          ]);
        },
      };
    },
    async flush() {
      for (const [sql, args] of pending)
        if ((await query(sql, args)) !== 1) throw new Error('Record changed. Reload and retry.');
      pending.length = 0;
    },
    async report(report, conversationId = undefined) {
      this.collection('verifyHash', report.summary.dist).save({
        id: globalThis.crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        conversationId,
        ...report,
      });
      await this.flush();
    },
  };
}
