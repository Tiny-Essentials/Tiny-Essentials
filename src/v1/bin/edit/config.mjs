#!/usr/bin/env node
/**
 * Find project settings and resolve command overrides.
 *
 * @fileoverview `.tiny-edit.json` support.
 *
 * The file is looked up from the file being edited, so a monorepo can give each
 * package its own settings without a flag on every call. Every key is optional
 * and the command line always wins.
 *
 * ```json
 * {
 *   "validate": "npx tsc --noEmit",
 *   "validateTimeout": 300000,
 *   "comments": ".tiny-edit-comments",
 *   "tasks": ".tiny-edit-tasks",
 *   "attachments": ".tiny-edit-attachments",
 *   "history": ".tiny-edit-history",
 *   "sandbox": {
 *     "root": ".",
 *     "allow": ["../shared/**"],
 *     "deny": ["**&#42;.env"]
 *   }
 * }
 * ```
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { findUp } from './ignore.mjs';

/**
 * Name of the file, looked up from the edited file up to the filesystem root.
 * @since — v1.30.8
 */
export const CONFIG_NAME = '.tiny-edit.json';

/**
 * Project defaults read from the nearest configuration file.
 * @typedef {Object} EditConfig - Optional settings supported by .tiny-edit.json.
 * @property {boolean} [prettier] Format proposed text with project Prettier.
 * @property {string} [validate] Command that validates a write.
 * @property {number} [validateTimeout] Milliseconds before the validator is killed.
 * @property {string} [comments] Folder for comments.
 * @property {string} [tasks] Folder for task lists.
 * @property {string} [attachments] Folder for attachment files and metadata.
 * @property {string} [history] Folder that receives the audit log.
 * @property {string} [historyNote] Default note for the history entry.
 * @property {string} [encoding] Default encoding.
 * @property {string} [eol] Default end of line (`lf` or `crlf`).
 * @property {boolean} [ensureNewline] Ensure the file ends with a newline.
 * @property {{ root?: string, allow?: string[], deny?: string[] }} [sandbox] - Root directory and path rules for the sandbox.
 */

/**
 * Reads the closest `.tiny-edit.json`, or `null` when there is none.
 *
 * A malformed file is a hard error: silently ignoring it would make the command
 * behave differently from what the file says, which is worse than not starting.
 *
 * @param {string} [from] File or folder to start from.
 * @returns {{ path: string, config: EditConfig } | null} - The closest `.tiny-edit.json`, or `null` when there is none.
 * @since — v1.30.8
 */
export function readConfig(from = process.cwd()) {
  const start = resolve(from);
  const path = findUp(start, CONFIG_NAME);

  if (!path) return null;

  const source = readFileSync(path, 'utf8');

  try {
    const config = JSON.parse(source);

    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
      throw new Error('the root must be an object');
    }

    return { path, config };
  } catch (error) {
    throw new Error(
      `Invalid ${CONFIG_NAME} (${path}): ${error instanceof Error ? error.message : error}`,
    );
  }
}

/**
 * Returns the first value that is not `undefined`.
 *
 * @template T - Generic value type accepted by `pick`.
 * @param {...T} values - Values used by `pick`.
 * @returns {T | undefined} - The first value that is not `undefined`.
 * @since — v1.30.8
 */
export function pick(...values) {
  return values.find((value) => value !== undefined);
}
