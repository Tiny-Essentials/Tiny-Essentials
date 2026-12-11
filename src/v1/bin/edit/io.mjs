#!/usr/bin/env node
/**
 * @fileoverview File system access for `tiny-edit`.
 *
 * Every write goes through {@link writeFileAtomic}, so an interrupted command
 * never leaves a half written file behind: the new content is written to a
 * sibling temporary file and renamed over the original, which is atomic on every
 * supported platform.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Reads a file as UTF-8, with a friendly error when it is missing.
 *
 * @param {string} file
 * @returns {string}
 * @since — v1.30.9
 */
export function readSource(file) {
  const absolute = resolve(file);

  if (!existsSync(absolute)) throw new Error(`File not found: ${file}`);
  if (!statSync(absolute).isFile()) throw new Error(`Not a file: ${file}`);

  return readFileSync(absolute, 'utf8');
}

/**
 * Writes `content` to `file` through a temporary file and a rename.
 *
 * @param {string} file
 * @param {string} content
 * @param {{ backup?: boolean }} [options]
 * @returns {{ path: string, bytes: number, backup: string | null }}
 * @since — v1.30.9
 */
export function writeFileAtomic(file, content, options = {}) {
  const absolute = resolve(file);
  const folder = dirname(absolute);

  mkdirSync(folder, { recursive: true });

  let backup = null;
  if (options.backup && existsSync(absolute)) {
    backup = `${absolute}.bak`;
    writeFileSync(backup, readFileSync(absolute));
  }

  const temporary = `${absolute}.${process.pid}.tmp`;

  try {
    writeFileSync(temporary, content);
    renameSync(temporary, absolute);
  } catch (error) {
    if (existsSync(temporary)) unlinkSync(temporary);
    throw error;
  }

  return { path: absolute, bytes: Buffer.byteLength(content), backup };
}

/**
 * `true` when the path exists and is a file.
 *
 * @param {string} file
 * @returns {boolean}
 * @since — v1.30.9
 */
export function isFile(file) {
  return existsSync(file) && statSync(file).isFile();
}

/**
 * Size of a file in bytes, or `0` when it does not exist.
 *
 * @param {string} file
 * @returns {number}
 * @since — v1.30.9
 */
export function sizeOf(file) {
  return existsSync(file) ? statSync(file).size : 0;
}
