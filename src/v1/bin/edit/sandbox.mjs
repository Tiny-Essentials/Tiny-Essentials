#!/usr/bin/env node
/**
 * @fileoverview Optional write sandbox for `tiny-edit`.
 *
 * The sandbox answers one question: *is this path allowed to be touched?* The
 * root is resolved once, in this order:
 *
 * 1. `--root <dir>`, when given.
 * 2. The repository root, when the current folder is inside a git checkout.
 * 3. The current folder, when it is not.
 *
 * The check itself is a `realpath` comparison, so a symlink that points outside
 * the root is rejected even though its textual path looks safe. `--no-sandbox`
 * turns the whole thing off, which is what a caller that already validated the
 * path wants.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

import { findGitRoot } from './ignore.mjs';

/**
 * Resolves the folder the sandbox is anchored at.
 *
 * @param {string | undefined} explicit Value of `--root`, when present.
 * @param {string} [cwd]
 * @returns {{ root: string, source: 'flag' | 'git' | 'cwd' }}
 * @since — v1.30.9
 */
export function resolveRoot(explicit, cwd = process.cwd()) {
  if (explicit) {
    return { root: realpathSync(resolve(cwd, explicit)), source: 'flag' };
  }

  const gitRoot = findGitRoot(cwd);
  if (gitRoot) return { root: realpathSync(gitRoot), source: 'git' };

  return { root: realpathSync(cwd), source: 'cwd' };
}

/**
 * Resolves the real path of a file that may not exist yet.
 *
 * `realpath` throws on a missing file, so the closest existing ancestor is
 * resolved instead and the missing tail is appended back. That is what makes
 * `create` and `write` work on a path that is about to be created.
 *
 * @param {string} target
 * @returns {string}
 * @since — v1.30.9
 */
export function realpathLoose(target) {
  const absolute = resolve(target);
  if (existsSync(absolute)) return realpathSync(absolute);

  const parent = dirname(absolute);
  if (parent === absolute) return absolute;

  return resolve(realpathLoose(parent), absolute.slice(parent.length + 1));
}

/**
 * `true` when `target` is inside `root`.
 *
 * The comparison is done on the resolved path, so `..` and a symlink are both
 * followed before the decision is made.
 *
 * @param {string} root
 * @param {string} target
 * @returns {boolean}
 * @since — v1.30.9
 */
export function isInside(root, target) {
  const path = relative(root, target);
  if (path === '') return true;
  if (path.startsWith('..')) return false;
  if (isAbsolute(path)) return false;

  return !path.split(sep).includes('..');
}

/**
 * Builds the guard used by the commands.
 *
 * @param {{ root: string, enabled?: boolean }} options
 * @returns {(target: string) => string} The absolute path, when it is allowed.
 * @since — v1.30.9
 */
export function createSandbox(options) {
  const { root, enabled = true } = options;

  return (target) => {
    const absolute = resolve(target);
    if (!enabled) return absolute;

    const real = realpathLoose(absolute);

    if (!isInside(root, real)) {
      throw new Error(
        `Refusing to touch ${absolute}\n\n  It is outside the sandbox: ${root}\n  Pass --root <dir> to move the sandbox, or --no-sandbox to disable it.`,
      );
    }

    return absolute;
  };
}
