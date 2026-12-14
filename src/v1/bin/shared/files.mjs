#!/usr/bin/env node
/**
 * @fileoverview File discovery shared by every binary in `src/v1/bin`.
 *
 * The commands that walk a tree (`tiny-jsdoc`, `tiny-check-since`,
 * `tiny-remove-since`, `tiny-trace-usage`) all need the same three things: the
 * list of extensions they understand, the list of folders they must never enter
 * and a recursive walk that respects both. Keeping the answer here means a new
 * folder in `SKIP_DIRECTORIES` is fixed once instead of four times.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';

/**
 * Extensions scanned when the caller does not ask for a specific list.
 * @since — v1.30.6
 */
export const DEFAULT_EXTENSIONS = Object.freeze([
  '.mjs',
  '.js',
  '.cjs',
  '.mts',
  '.ts',
  '.cts',
  '.jsx',
  '.tsx',
]);

/**
 * Folders that are never scanned, even when they are not ignored by git.
 * @since — v1.30.6
 */
export const SKIP_DIRECTORIES = Object.freeze(
  new Set([
    '.git',
    '.hg',
    '.svn',
    'node_modules',
    'bower_components',
    'jspm_packages',
    'coverage',
    'dist',
    'build',
    'out',
    'tmp',
    'temp',
    'vendor',
  ]),
);

/**
 * Normalises a `--ext` option into a `Set` of dot-prefixed extensions.
 *
 * @param {string|string[]|undefined} value Comma separated list or array.
 * @param {readonly string[]} [fallback] Used when `value` is empty.
 * @returns {Set<string>} - List of accepted file extensions.
 * @since — v1.30.6
 */
export function parseExtensions(value, fallback = DEFAULT_EXTENSIONS) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  const extensions = list.map((entry) => entry.trim()).filter(Boolean);

  if (extensions.length === 0) return new Set(fallback);
  return new Set(extensions.map((entry) => (entry.startsWith('.') ? entry : `.${entry}`)));
}

/**
 * Walks `dir` and collects every file with one of the given extensions.
 *
 * A folder that cannot be read is skipped instead of throwing, so a permission
 * error deep in the tree does not abort the whole run.
 *
 * @param {string} dir - Directory to inspect.
 * @param {Set<string>|readonly string[]} extensions - File extensions to include.
 * @param {string[]} [out] Accumulator, used by the recursion.
 * @param {{ ignore?: RegExp[] }} [options] Extra paths to skip.
 * @returns {string[]} - Paths collected during traversal.
 * @since — v1.30.6
 */
export function walk(dir, extensions, out = [], options = {}) {
  const allowed = extensions instanceof Set ? extensions : new Set(extensions);
  const ignore = options.ignore ?? [];

  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry.name)) continue;

    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      walk(full, allowed, out, options);
      continue;
    }

    if (!entry.isFile() || !allowed.has(extname(entry.name))) continue;
    if (ignore.some((pattern) => pattern.test(full))) continue;

    out.push(full);
  }

  return out;
}
