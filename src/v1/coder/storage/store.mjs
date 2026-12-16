/**
 * @fileoverview Transcript persistence for JSON files, SQLite and PostgreSQL.
 * Every write checks the caller's revision before replacing saved data.
 */
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
  unlinkSync,
  existsSync,
  rmdirSync,
  rmSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';

/** @typedef {import('../types.mjs').Conversation} Conversation */

/**
 * Execute parameterized SQL on the selected driver.
 * @callback Query
 * @param {string} sql Shared SQL using numbered placeholders.
 * @param {unknown[]} [args] Values in placeholder order.
 * @returns {Promise<any>} Rows for SELECT, affected row count for mutations.
 */

/**
 * Persistence contract for a single TinyCoder instance.
 * @typedef {Object} Store
 * @property {string} [recordsTable] Validated, quoted SQL identifier for shared workspace data.
 * @property {Query} [query] SQL adapter for workspace records. Absent in file mode.
 * @property {(id:string)=>Promise<Conversation>} get Read one saved snapshot by UUID.
 * @property {()=>Promise<Conversation[]>} list Read all snapshots in storage order.
 * @property {(chat:Conversation)=>Promise<void>} save Insert revision zero or replace a matching revision. The caller increments its copy after success.
 * @property {(chat:Conversation)=>Promise<void>} remove Delete only if the expected revision still matches.
 * @property {()=>Promise<void>} close Release resources owned by this store.
 */

/**
 * Validate both identifiers before opening the database. SQLite compares names
 * without regard to case and PostgreSQL can truncate long identifiers.
 * @param {NodeJS.Dict<string>} env Settings from the selected environment file.
 * @returns {{transcripts:string,records:string}} Quoted SQL identifiers.
 */
function tableNames(env) {
  const transcripts = env.TINY_CODER_TABLE ?? 'tiny_coder';
  const records = env.TINY_CODER_RECORDS_TABLE ?? 'tiny_coder_records';
  for (const name of [transcripts, records]) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(name))
      throw new Error('Invalid TinyCoder table name');
  }
  if (transcripts.toLowerCase() === records.toLowerCase())
    throw new Error('TinyCoder table names must be distinct');
  return { transcripts: '"' + transcripts + '"', records: '"' + records + '"' };
}

/**
 * Open a private transcript store, resolving database configuration only from the selected file.
 * @param {NodeJS.Dict<string>} env Parsed settings.
 * @param {string} folder Local chat folder.
 * @returns {Promise<Store>} Connected store.
 * @since — v1.30.16
 */
export async function openStore(env, folder) {
  const mode = env.TINY_CODER_STORAGE ?? 'files';
  if (mode === 'files') return files(folder);
  const tables = tableNames(env);
  const databaseName = env.TINY_CODER_DATABASE;
  if (
    databaseName !== undefined &&
    (!databaseName.trim() || /[\\/\x00]/.test(databaseName) || ['.', '..'].includes(databaseName))
  )
    throw new Error('Invalid TINY_CODER_DATABASE');
  const load = createRequire(import.meta.url);
  if (mode === 'sqlite') {
    const path = join(folder, databaseName ?? 'tiny-coder.sqlite');
    const { DatabaseSync } = load('node:sqlite');
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(path);
    return database(
      async (sql, args = []) => {
        const statement = db.prepare(sql.replaceAll(/\$\d/g, '?'));
        if (sql.startsWith('SELECT')) return statement.all(...args);
        return statement.run(...args).changes;
      },
      async () => db.close(),
      tables,
    );
  }
  if (mode !== 'pg') throw new Error('Unknown TINY_CODER_STORAGE');
  let connectionString = env.TINY_CODER_PG_URL;
  if (!connectionString || !/^postgres(ql)?:\/\//.test(connectionString))
    throw new Error('Missing PostgreSQL URL');
  if (databaseName !== undefined) {
    const url = new URL(connectionString);
    url.pathname = encodeURIComponent(databaseName);
    connectionString = url.href;
  }
  const { Pool } = load('pg');
  const pool = new Pool({ connectionString });
  return database(
    async (sql, args) => {
      const result = await pool.query(sql, args);
      return result.command === 'SELECT' ? result.rows : result.rowCount;
    },
    () => pool.end(),
    tables,
  );
}

/**
 * Reject a stale transcript write or deletion.
 * @returns {never} Always throws a revision conflict.
 */
function conflict() {
  throw new Error('Conversation changed. Reload and retry.');
}

/**
 * Keep one JSON document per conversation and guard replacements with a per-ID lock.
 * @param {string} folder Absolute chat data directory, created on demand.
 * @returns {Store} Local store with atomic file replacement.
 */
function files(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const path = (id) => join(folder, id + '.json');
  const read = (id) => JSON.parse(readFileSync(path(id), 'utf8'));
  /**
   * Check the revision while holding the lock and clean up even if the write fails.
   * @param {Conversation} chat Snapshot with the expected revision.
   * @param {boolean} remove Delete instead of replacing the document.
   * @returns {void}
   */
  function change(chat, remove) {
    const target = path(chat.id);
    const lock = target + '.lock';
    mkdirSync(lock, { mode: 0o700 });
    try {
      if ((existsSync(target) ? read(chat.id).revision : 0) !== chat.revision) return conflict();
      if (remove) return unlinkSync(target);
      const temp = join(lock, 'data');
      try {
        writeFileSync(temp, JSON.stringify({ ...chat, revision: chat.revision + 1 }), {
          mode: 0o600,
        });
        renameSync(temp, target);
      } finally {
        rmSync(temp, { force: true });
      }
    } finally {
      rmdirSync(lock);
    }
  }
  return {
    async get(id) {
      return read(id);
    },
    async list() {
      return readdirSync(folder)
        .filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
        .map((name) => read(name.slice(0, -5)));
    },
    async save(chat) {
      change(chat, false);
    },
    async remove(chat) {
      change(chat, true);
    },
    async close() {},
  };
}

/**
 * Initialize the shared schema. Close the driver if initialization fails.
 * @param {Query} query Adapter for the selected SQL dialect.
 * @param {Store['close']} close Driver cleanup callback.
 * @param {ReturnType<typeof tableNames>} tables Quoted identifiers for this connection.
 * @returns {Promise<Store>} Transcript access and the shared workspace query function.
 */
async function database(query, close, { transcripts, records }) {
  try {
    await query(
      `CREATE TABLE IF NOT EXISTS ${transcripts} (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL)`,
    );
    await query(
      `CREATE TABLE IF NOT EXISTS ${records} (scope TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, payload TEXT, PRIMARY KEY(scope,id))`,
    );
  } catch (error) {
    await close();
    throw error;
  }
  return {
    query,
    recordsTable: records,
    close,
    async get(id) {
      const [row] = await query(`SELECT body FROM ${transcripts} WHERE id=$1`, [id]);
      if (!row) throw new Error('Conversation not found');
      return JSON.parse(row.body);
    },
    async list() {
      return (await query(`SELECT body FROM ${transcripts}`)).map((row) => JSON.parse(row.body));
    },
    async save(chat) {
      const body = JSON.stringify({ ...chat, revision: chat.revision + 1 });
      const count =
        chat.revision === 0
          ? await query(`INSERT INTO ${transcripts} (id,revision,body) VALUES ($1,1,$2)`, [
              chat.id,
              body,
            ])
          : await query(
              `UPDATE ${transcripts} SET body=$1, revision=revision+1 WHERE id=$2 AND revision=$3`,
              [body, chat.id, chat.revision],
            );
      if (count !== 1) conflict();
    },
    async remove(chat) {
      if (
        (await query(`DELETE FROM ${transcripts} WHERE id=$1 AND revision=$2`, [
          chat.id,
          chat.revision,
        ])) !== 1
      )
        conflict();
    },
  };
}
