#!/usr/bin/env node
/**
 * Record and query individual text edits as JSON files.
 *
 * @fileoverview Append only edit history for `tiny-edit`.
 *
 * The history is a folder of JSON files, one per edit, named so that a plain
 * `ls` sorts them chronologically:
 *
 * ```
 * .tiny-edit-history/
 *   2026-12-12T09-14-27-381Z-0f3a1c.json
 *   2026-12-12T09-15-02-114Z-9b2e77.json
 * ```
 *
 * The timestamp is the primary sort key and the random suffix breaks the tie
 * when two edits land in the same millisecond, so a directory listing is always
 * a valid timeline. Each file is self contained: it carries the command, the
 * diff, the previous and the next content, and a free form note, which is what
 * lets an agent answer "what did I change last?" without the working tree.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { unifiedDiff } from './text.mjs';

/**
 * Version of the on disk format, so a reader can migrate an old entry.
 * @since — v1.30.8
 */
export const HISTORY_VERSION = 1;

/**
 * Default folder, relative to the working directory.
 * @since — v1.30.8
 */
export const DEFAULT_HISTORY_DIR = '.tiny-edit-history';

/**
 * `2026-12-12T09:14:27.381Z` -> `2026-12-12T09-14-27-381Z`.
 *
 * The colon is not valid on Windows and the dot confuses a few shells, so both
 * are replaced. The result still sorts lexicographically in the right order.
 *
 * @param {Date} date - Date used by `timestamp`.
 * @returns {string} - Formatted timestamp.
 * @since — v1.30.8
 */
export function timestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

/**
 * Builds the record that is written to disk.
 *
 * @param {Object} entry - Entry for `createEntry`.
 * @param {string} entry.file Absolute path of the edited file.
 * @param {string} entry.command Command that produced the edit (`replace`, `patch`, ...).
 * @param {string} entry.before Content before the edit.
 * @param {string} entry.after Content after the edit.
 * @param {string} [entry.note] Free form description of the change.
 * @param {string} [entry.summary] Short summary produced by the command.
 * @param {string} [entry.cwd] Base folder used to render the paths.
 * @param {Record<string, unknown>} [entry.metadata] Anything else the caller wants to keep.
 * @returns {Record<string, unknown>} - The record that is written to disk.
 * @since — v1.30.8
 */
export function createEntry(entry) {
  const cwd = entry.cwd ?? process.cwd();
  const now = new Date();
  const diff = unifiedDiff(entry.before, entry.after, {
    from: `a/${relative(cwd, entry.file)}`,
    to: `b/${relative(cwd, entry.file)}`,
  });

  return {
    version: HISTORY_VERSION,
    id: `${timestamp(now)}-${randomBytes(3).toString('hex')}`,
    timestamp: now.toISOString(),
    command: entry.command,
    file: entry.file,
    relativePath: relative(cwd, entry.file).split('\\').join('/'),
    note: entry.note ?? '',
    summary: entry.summary ?? '',
    stats: {
      before: { bytes: Buffer.byteLength(entry.before), lines: countLines(entry.before) },
      after: { bytes: Buffer.byteLength(entry.after), lines: countLines(entry.after) },
      added: countDiff(diff, '+'),
      removed: countDiff(diff, '-'),
    },
    diff,
    before: entry.before,
    after: entry.after,
    metadata: entry.metadata ?? {},
  };
}

/**
 * Counts the `+` or `-` lines of a diff, ignoring the `+++`/`---` header.
 *
 * @param {string} diff - Diff used by `countDiff`.
 * @param {'+' | '-'} sign - Sign used by `countDiff`.
 * @returns {number} - Number of differences.
 */
function countDiff(diff, sign) {
  return diff
    .split('\n')
    .filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3))).length;
}

/**
 * Counts the lines of a string, ignoring a trailing newline.
 *
 * @param {string} value - Text whose lines are counted.
 * @returns {number} - Number of lines in the input.
 */
function countLines(value) {
  if (value === '') return 0;
  return value.split('\n').length - (value.endsWith('\n') ? 1 : 0);
}

/**
 * Writes the entry to `<dir>/<id>.json` and returns the path.
 *
 * The write is atomic (temporary file + rename), so a reader never sees a half
 * written entry, and the folder is created on demand.
 *
 * @param {string} dir - Directory to inspect.
 * @param {Record<string, any>} entry - Entry for `writeEntry`.
 * @returns {string} Absolute path of the file that was written.
 * @since — v1.30.8
 */
export function writeEntry(dir, entry) {
  const folder = resolve(dir);
  mkdirSync(folder, { recursive: true });

  const target = join(folder, `${entry.id}.json`);
  const temporary = `${target}.${process.pid}.tmp`;

  writeFileSync(temporary, `${JSON.stringify(entry, null, 2)}\n`);
  renameSync(temporary, target);

  return target;
}

/**
 * Lists the entries of a history folder, newest first.
 *
 * A file that cannot be parsed is skipped instead of aborting the listing: a
 * single corrupt entry must not make the whole history unreadable.
 *
 * @param {string} dir - Directory to inspect.
 * @returns {Record<string, any>[]} - Stored edit history.
 * @since — v1.30.8
 */
export function readHistory(dir) {
  const folder = resolve(dir);
  if (!existsSync(folder)) return [];

  return readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .reverse()
    .flatMap((name) => {
      try {
        return [JSON.parse(readFileSync(join(folder, name), 'utf8'))];
      } catch {
        return [];
      }
    });
}

/**
 * Parses a relative duration (`30m`, `2h`, `7d`, `1w`) or an ISO date.
 *
 * A relative duration is what an agent reaches for ("what did I change in the
 * last 30 minutes?"), an ISO date is what a script passes.
 *
 * @param {string} value - Time expression to parse.
 * @param {Date} [now] - Now used by `parseTime`.
 * @returns {number} Epoch milliseconds.
 * @since — v1.30.8
 */
export function parseTime(value, now = new Date()) {
  const relative = /^(\d+)\s*([smhdw])$/i.exec(value.trim());

  if (relative) {
    const amount = Number(relative[1]);
    const unit = { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3, w: 604800e3 }[relative[2].toLowerCase()];

    return now.getTime() - amount * unit;
  }

  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) throw new Error(`Invalid date: ${value}`);

  return parsed;
}

/**
 * Filters the entries by the flags the user passed.
 *
 * Every filter is optional and they are combined with `AND`, so
 * `--file app.js --since 1h` means "the edits of app.js in the last hour".
 *
 * @param {Record<string, any>[]} entries - Entries used by `filterHistory`.
 * @param {{ file?: string, since?: string, until?: string, grep?: string, command?: string, limit?: number }} filters - Filters used by `filterHistory`.
 * @returns {Record<string, any>[]} - History records matching the filters.
 * @since — v1.30.8
 */
export function filterHistory(entries, filters) {
  const since = filters.since ? parseTime(filters.since) : null;
  const until = filters.until ? parseTime(filters.until) : null;
  const needle = filters.grep?.toLowerCase();

  const filtered = entries.filter((entry) => {
    if (filters.file && !entry.relativePath?.includes(filters.file)) return false;
    if (filters.command && entry.command !== filters.command) return false;

    const time = Date.parse(entry.timestamp);
    if (since !== null && time < since) return false;
    if (until !== null && time > until) return false;

    if (needle) {
      const haystack = `${entry.note ?? ''}\n${entry.relativePath ?? ''}\n${entry.diff ?? ''}`;
      if (!haystack.toLowerCase().includes(needle)) return false;
    }

    return true;
  });

  return filters.limit ? filtered.slice(0, filters.limit) : filtered;
}

/**
 * Resolves `--history` into an absolute folder, or `null` when it is off.
 *
 * @param {string | undefined} value - Configured history directory.
 * @returns {string | null} - Directory used to store edit history.
 * @since — v1.30.8
 */
export function resolveHistoryDir(value) {
  if (value === undefined) return null;
  return resolve(value === '' ? DEFAULT_HISTORY_DIR : value);
}
