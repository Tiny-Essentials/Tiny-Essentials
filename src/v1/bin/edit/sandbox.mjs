#!/usr/bin/env node
/**
 * Check resolved paths against the project root and access rules.
 *
 * @fileoverview Optional write sandbox for `tiny-edit`.
 *
 * The sandbox answers one question: *is this path allowed to be touched?* The
 * root is resolved once, in this order:
 *
 * 1. `--root <dir>`, when given.
 * 2. The repository root, when the current folder is inside a git checkout.
 * 3. Nothing — outside a repository the sandbox is off, because there is no
 *    obvious boundary to protect and the user did not ask for one.
 *
 * On top of the root, two glob lists refine the decision:
 *
 * - `--allow <glob>` (whitelist) re-enables a path that the root would reject.
 * - `--deny <glob>` (blacklist) blocks a path that the root would accept.
 *
 * The deny list always wins, so a broad `--allow '**'` can never be used to
 * reach a secret by accident. The check is a `realpath` comparison, so a symlink
 * that points outside the root is rejected even though its textual path looks
 * safe.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

import { findGitRoot } from './ignore.mjs';

/**
 * Resolves the folder the sandbox is anchored at.
 *
 * @param {string | undefined} explicit Value of `--root`, when present.
 * @param {string} [cwd] - Working directory for relative paths.
 * @returns {{ root: string | null, source: 'flag' | 'git' | 'none' }} - Resolved root directory.
 * @since — v1.30.8
 */
export function resolveRoot(explicit, cwd = process.cwd()) {
  if (explicit) {
    return { root: realpathSync(resolve(cwd, explicit)), source: 'flag' };
  }

  const gitRoot = findGitRoot(cwd);
  if (gitRoot) return { root: realpathSync(gitRoot), source: 'git' };

  // Outside a repository there is no boundary to protect, so the sandbox stays
  // out of the way unless the user asked for one with --root.
  return { root: null, source: 'none' };
}

/**
 * Resolves the real path of a file that may not exist yet.
 *
 * `realpath` throws on a missing file, so the closest existing ancestor is
 * resolved instead and the missing tail is appended back. That is what makes
 * `create` and `write` work on a path that is about to be created.
 *
 * @param {string} target - Target for `realpathLoose`.
 * @returns {string} - Resolved path accounting for existing symbolic links.
 * @since — v1.30.8
 */
export function realpathLoose(target) {
  const absolute = resolve(target);
  if (existsSync(absolute)) return realpathSync(absolute);

  const parent = dirname(absolute);
  if (parent === absolute) return absolute;

  return resolve(realpathLoose(parent), basename(absolute));
}

/**
 * `true` when `target` is inside `root`.
 *
 * The comparison is done on the resolved path, so `..` and a symlink are both
 * followed before the decision is made.
 *
 * @param {string} root - Root directory for path resolution.
 * @param {string} target - Target for `isInside`.
 * @returns {boolean} - `true` when `target` is inside `root`.
 * @since — v1.30.8
 */
export function isInside(root, target) {
  const path = relative(root, target);
  if (path === '') return true;
  if (path.startsWith('..')) return false;
  if (isAbsolute(path)) return false;

  return !path.split(sep).includes('..');
}

/**
 * Compiles a glob into a `RegExp` anchored at the end of the path.
 *
 * The subset is the one that matters for a path: `**` crosses a folder, `*`
 * does not, `?` is one character and everything else is literal.
 *
 * @param {string} glob - Glob pattern to match.
 * @returns {RegExp} - Compiled regular expression.
 * @since — v1.30.8
 */
export function globToRegExp(glob) {
  const normalized = glob.replace(/\\/g, '/').replace(/^\.\//, '');
  let source = '';

  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];

    if (char === '*') {
      if (normalized[index + 1] === '*') {
        index += 1;
        if (normalized[index + 1] === '/') {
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

  return new RegExp(`^${source}$`);
}

/**
 * Builds the guard used by the commands.
 *
 * @param {{ root: string | null, allow?: string[], deny?: string[], enabled?: boolean }} options - Configuration for `createSandbox`.
 * @returns {(target: string) => string} The absolute path, when it is allowed.
 * @since — v1.30.8
 */
export function createSandbox(options) {
  const { root, enabled = true } = options;
  const allow = (options.allow ?? []).map(globToRegExp);
  const deny = (options.deny ?? []).map(globToRegExp);

  return (target) => {
    const absolute = resolve(target);
    if (!enabled) return absolute;

    const real = realpathLoose(absolute);
    const asPosix = real.split(sep).join('/');
    const relativePath = root ? relative(root, real).split(sep).join('/') : asPosix;

    // The deny list always wins, so a broad --allow can never reach a secret.
    if (deny.some((pattern) => pattern.test(relativePath) || pattern.test(asPosix))) {
      throw new Error(
        `Refusing to touch ${absolute}\n\n  It matches a --deny rule.\n  Remove the rule or pass --no-sandbox to disable the sandbox.`,
      );
    }

    if (!root || isInside(root, real)) return absolute;
    if (allow.some((pattern) => pattern.test(relativePath) || pattern.test(asPosix))) {
      return absolute;
    }

    throw new Error(
      `Refusing to touch ${absolute}\n\n  It is outside the sandbox: ${root}\n  Pass --root <dir> to move the sandbox, --allow <glob> to allow it, or --no-sandbox to disable it.`,
    );
  };
}
