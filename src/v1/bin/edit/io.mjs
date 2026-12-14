#!/usr/bin/env node
/**
 * Read text with the selected encoding and replace files atomically.
 *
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
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Encodings `Buffer` understands, plus the aliases people type. */
const ENCODINGS = new Map([
  ['utf8', 'utf8'],
  ['utf-8', 'utf8'],
  ['utf16le', 'utf16le'],
  ['utf-16le', 'utf16le'],
  ['latin1', 'latin1'],
  ['binary', 'latin1'],
  ['ascii', 'ascii'],
  ['base64', 'base64'],
  ['hex', 'hex'],
]);

/**
 * Normalizes an encoding name, failing loudly on an unknown one.
 *
 * @param {string} [encoding] - Character encoding for the file contents.
 * @returns {BufferEncoding} - Canonical encoding name.
 * @since — v1.30.8
 */
export function normalizeEncoding(encoding = 'utf8') {
  const normalized = ENCODINGS.get(String(encoding).toLowerCase());
  if (!normalized) {
    throw new Error(
      `Unknown encoding: ${encoding}\n\n  Available: ${[...new Set(ENCODINGS.keys())].join(', ')}`,
    );
  }

  return (
    /**
     * Return the validated encoding.
     * @type {BufferEncoding} - Node encoding name from the alias table.
     */ (normalized)
  );
}

/**
 * Reads a file, with a friendly error when it is missing.
 *
 * @param {string} file - Path of the file being processed.
 * @param {{ encoding?: string }} [options] - Configuration for `readSource`.
 * @returns {string} - Contents of the requested file.
 * @since — v1.30.8
 */
export function readSource(file, options = {}) {
  const absolute = resolve(file);

  if (!existsSync(absolute)) throw new Error(`File not found: ${file}`);
  if (!statSync(absolute).isFile()) throw new Error(`Not a file: ${file}`);

  return readFileSync(absolute, { encoding: normalizeEncoding(options.encoding) });
}

/**
 * Writes `content` to `file` through a temporary file and a rename.
 *
 * The mode of an existing file is preserved, so a `chmod +x` survives the edit.
 *
 * @param {string} file - Path of the file being processed.
 * @param {string} content - Content used by `writeFileAtomic`.
 * @param {{ backup?: boolean|string, encoding?: string, mode?: number, createDirs?: boolean }} [options] - Configuration for `writeFileAtomic`.
 * @returns {{ path: string, bytes: number, backup: string | null }} - Status of the atomic file update.
 * @since — v1.30.8
 */
export function writeFileAtomic(file, content, options = {}) {
  const absolute = resolve(file);
  const folder = dirname(absolute);

  if (options.createDirs !== false) mkdirSync(folder, { recursive: true });

  const exists = existsSync(absolute);
  const mode = options.mode ?? (exists ? statSync(absolute).mode : undefined);

  let backup = null;
  if (options.backup && exists) {
    const suffix = typeof options.backup === 'string' ? options.backup : '.bak';
    backup = `${absolute}${suffix}`;
    writeFileSync(backup, readFileSync(absolute));
  }

  const temporary = `${absolute}.${process.pid}.tmp`;

  try {
    writeFileSync(temporary, content, { encoding: normalizeEncoding(options.encoding) });
    if (mode !== undefined) chmodSync(temporary, mode);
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
 * @param {string} file - Path of the file being processed.
 * @returns {boolean} - `true` when the path exists and is a file.
 * @since — v1.30.8
 */
export function isFile(file) {
  return existsSync(file) && statSync(file).isFile();
}

/**
 * Size of a file in bytes, or `0` when it does not exist.
 *
 * @param {string} file - Path of the file being processed.
 * @returns {number} - Size of the supplied value.
 * @since — v1.30.8
 */
export function sizeOf(file) {
  return existsSync(file) ? statSync(file).size : 0;
}
