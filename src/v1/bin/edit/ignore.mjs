#!/usr/bin/env node
/**
 * Find ignore files and match directory entries against their rules.
 *
 * @fileoverview `.gitignore` support for `tiny-edit`.
 *
 * The commands that walk a tree (`search`, `replace-all`, `bulk`) must skip the
 * same files git skips, not a hard coded list of folder names. This module
 * finds the ignore file the same way `checkSince.mjs` finds the `package.json`
 * that owns a folder: it walks up from the starting directory and stops at the
 * repository root, so a `.gitignore` above the repository is never picked up.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * Folders that are never walked, even when no ignore file mentions them.
 *
 * `.git` is not part of the working tree, so git itself never lists it and no
 * `.gitignore` can un-ignore it.
 *
 * @type {ReadonlySet<string>} - Directory names excluded from every traversal.
 * @since — v1.30.8
 */
export const ALWAYS_SKIP = Object.freeze(new Set(['.git']));

/**
 * Walks up from `start` looking for `name`, stopping at `stopAt`.
 *
 * This is the same rule `checkSince.mjs` uses for `package.json`: the search is
 * bounded by the repository root, so a file that belongs to another project is
 * never used by accident.
 *
 * @param {string} start Folder to start from.
 * @param {string} name File to look for.
 * @param {string | null} [stopAt] Last folder to inspect, inclusive.
 * @returns {string | null} Absolute path of the file, or `null`.
 * @since — v1.30.8
 */
export function findUp(start, name, stopAt = null) {
  let current = resolve(start);

  for (;;) {
    const candidate = join(current, name);
    if (existsSync(candidate)) return candidate;

    if (stopAt && current === stopAt) return null;

    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Absolute path of the repository root, or `null` when `dir` is not inside one.
 *
 * The `.git` entry is looked up directly instead of shelling out to `git`, so
 * the command keeps working in a checkout without the git binary available.
 *
 * @param {string} dir - Directory to inspect.
 * @returns {string | null} - Repository root if one was found.
 * @since — v1.30.8
 */
export function findGitRoot(dir) {
  let current = resolve(dir);

  for (;;) {
    if (existsSync(join(current, '.git'))) return current;

    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Converts one `.gitignore` line into a matcher.
 *
 * The rules that matter in practice are supported: comments, negation, a
 * trailing `/` for directories only, a leading `/` (or any inner `/`) to anchor
 * the pattern, and `*` / `**` / `?` globs.
 *
 * @param {string} line - Line being processed.
 * @returns {{ regex: RegExp, negate: boolean, dirOnly: boolean } | null} - Compiled ignore rule or `null` for a skipped pattern.
 */
function compile(line) {
  let pattern = line.trim();

  if (pattern === '' || pattern.startsWith('#')) return null;

  const negate = pattern.startsWith('!');
  if (negate) pattern = pattern.slice(1);

  const dirOnly = pattern.endsWith('/');
  if (dirOnly) pattern = pattern.slice(0, -1);

  // A leading slash only anchors, it is not part of the path.
  const anchored = pattern.startsWith('/') || pattern.slice(0, -1).includes('/');
  if (pattern.startsWith('/')) pattern = pattern.slice(1);

  let source = '';

  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];

    if (char === '*') {
      if (pattern[index + 1] === '*') {
        index += 1;
        if (pattern[index + 1] === '/') {
          index += 1;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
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

  // An unanchored pattern matches at any depth, which is what makes `node_modules`
  // in the root `.gitignore` skip every nested `node_modules` too.
  const prefix = anchored ? '^' : '^(?:.*/)?';

  return { regex: new RegExp(`${prefix}${source}$`), negate, dirOnly };
}

/**
 * Parses the contents of a `.gitignore` file.
 *
 * @param {string} source - Source text to inspect.
 * @returns {{ regex: RegExp, negate: boolean, dirOnly: boolean }[]} - Parsed exclusion patterns.
 * @since — v1.30.8
 */
export function parseIgnore(source) {
  return source
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .map(compile)
    .filter((entry) => entry !== null);
}

/**
 * Builds a matcher from a list of compiled patterns.
 *
 * The last rule that matches wins, which is how git resolves `!` re-includes.
 *
 * @param {{ regex: RegExp, negate: boolean, dirOnly: boolean }[]} patterns - Patterns used by `createMatcher`.
 * @returns {(relativePath: string, isDirectory?: boolean) => boolean} - A matcher from a list of compiled patterns.
 * @since — v1.30.8
 */
export function createMatcher(patterns) {
  return (relativePath, isDirectory = false) => {
    const target = relativePath.split(sep).join('/');
    let ignored = false;

    for (const pattern of patterns) {
      if (pattern.dirOnly && !isDirectory) continue;
      if (pattern.regex.test(target)) ignored = !pattern.negate;
    }

    return ignored;
  };
}

/**
 * Loads the ignore rules that apply to `cwd`.
 *
 * When `options.file` is given it is used as is and the search is skipped, so a
 * project can keep its rules in `config/ignore.txt` and still get the same
 * behaviour. Otherwise the closest `.gitignore` between `cwd` and the repository
 * root is used, exactly like `checkSince.mjs` resolves `package.json`.
 *
 * @param {{ cwd?: string, file?: string }} [options] - Configuration for `loadIgnore`.
 * @returns {{ file: string | null, matcher: (path: string, isDirectory?: boolean) => boolean }} - Ignore rules loaded from disk.
 * @since — v1.30.8
 */
export function loadIgnore(options = {}) {
  const cwd = resolve(options.cwd ?? '.');
  const explicit = options.file ? resolve(cwd, options.file) : null;

  if (explicit) {
    if (!existsSync(explicit) || !statSync(explicit).isFile()) {
      throw new Error(`Ignore file not found: ${options.file}`);
    }

    return {
      file: explicit,
      matcher: createMatcher(parseIgnore(readFileSync(explicit, 'utf8'))),
    };
  }

  const file = findUp(cwd, '.gitignore', findGitRoot(cwd));

  if (!file) return { file: null, matcher: () => false };

  return { file, matcher: createMatcher(parseIgnore(readFileSync(file, 'utf8'))) };
}

/**
 * `true` when `target` is inside `root`.
 *
 * @param {string} root - Root directory for path resolution.
 * @param {string} target - Target for `isInside`.
 * @returns {boolean} - `true` when `target` is inside `root`.
 * @since — v1.30.8
 */
export function isInside(root, target) {
  const path = relative(resolve(root), resolve(target));
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}
