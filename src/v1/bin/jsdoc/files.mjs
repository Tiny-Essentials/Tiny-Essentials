#!/usr/bin/env node
/**
 * @fileoverview File discovery for the JSDoc manager.
 *
 * Two rules drive this module:
 *
 * 1. When no path is given, the current working directory is used.
 * 2. When no file list is given, every supported file under the selected path is
 *    used.
 *
 * A path can be a file, a directory or a glob. The result is always a sorted,
 * de-duplicated list of absolute paths.
 *
 * @version 1.0.0
 */

import { existsSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

import {
  DEFAULT_EXTENSIONS,
  SKIP_DIRECTORIES,
  parseExtensions,
  walk as walkFiles,
} from '../shared/files.mjs';

// Re-exported so the rest of the package keeps importing from `./files.mjs`.
export { DEFAULT_EXTENSIONS, SKIP_DIRECTORIES, parseExtensions };

/**
 * @typedef {Object} DiscoveryOptions
 * @property {string} cwd Base folder used to resolve relative paths.
 * @property {Set<string>} [extensions] Extensions to keep, dot included.
 * @property {boolean} [respectGitignore] Skip folders listed in `.gitignore`.
 */

/**
 * Converts a glob-ish pattern into a regular expression.
 *
 * Supports `**` (any depth), `*` (anything but a slash) and `?` (one char).
 *
 * @param {string} pattern - Pattern for `globToRegExp`.
 * @returns {RegExp} - Compiled regular expression.
 * @since — v1.30.3
 */
export function globToRegExp(pattern) {
  let source = '';

  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];

    if (char === '*') {
      if (pattern[i + 1] === '*') {
        source += '.*';
        i += 1;
        if (pattern[i + 1] === '/') i += 1;
      } else {
        source += '[^/]*';
      }
      continue;
    }

    if (char === '?') {
      source += '[^/]';
      continue;
    }

    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }

  return new RegExp(`^${source}$`);
}

/**
 * `true` when the pattern contains a glob character.
 *
 * @param {string} value - Value to test.
 * @returns {boolean} - `true` when the pattern contains a glob character.
 * @since — v1.30.3
 */
export function isGlob(value) {
  return /[*?]/.test(value);
}

/**
 * Walks `dir` and returns every file with one of the given extensions.
 *
 * @type {typeof walkFiles}
 * @since — v1.30.6
 */
export const walk = walkFiles;

/**
 * Resolves the list of files to operate on.
 *
 * @param {string[]} targets Files, folders or globs. Defaults to the cwd.
 * @param {DiscoveryOptions} options - Configuration for `resolveFiles`.
 * @returns {string[]} Absolute paths, sorted.
 * @since — v1.30.3
 */
export function resolveFiles(targets, options) {
  const { cwd, extensions = new Set(DEFAULT_EXTENSIONS) } = options;
  const list = targets.length > 0 ? targets : ['.'];
  const found = new Set();

  for (const target of list) {
    if (isGlob(target)) {
      const regex = globToRegExp(
        target
          .split(sep)
          .join('/')
          .replace(/^(?:\.\/)+/, ''),
      );
      for (const file of walk(cwd, extensions)) {
        const rel = relative(cwd, file).split(sep).join('/');
        if (regex.test(rel)) found.add(resolve(file));
      }
      continue;
    }

    const absolute = isAbsolute(target) ? target : resolve(cwd, target);
    if (!existsSync(absolute)) continue;

    const stats = statSync(absolute);
    if (stats.isDirectory()) {
      for (const file of walk(absolute, extensions)) found.add(resolve(file));
    } else if (stats.isFile()) {
      found.add(absolute);
    }
  }

  return [...found].sort();
}

/**
 * Formats a path relative to the cwd, for display.
 *
 * @param {string} cwd - Working directory for relative paths.
 * @param {string} file - Path of the file being processed.
 * @returns {string} - Text formatted for display.
 * @since — v1.30.3
 */
export function display(cwd, file) {
  return relative(cwd, file).split(sep).join('/') || '.';
}
