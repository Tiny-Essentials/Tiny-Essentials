#!/usr/bin/env node
/**
 * Define command names, exit codes and limits.
 *
 * @fileoverview Constants shared by the `tiny-edit` binary.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/**
 * Version of the command, printed by `--version`.
 * @since — v1.30.8
 */
export const VERSION = '1.0.0-beta';

/**
 * Exit codes used by every command.
 *
 * `DIFFERENT` is only returned by the read-only commands (`diff`, `search`,
 * `replace-all --dry-run`), so a shell can branch on it without parsing the
 * output.
 * @since — v1.30.8
 */
export const EXIT = Object.freeze({
  OK: 0,
  DIFFERENT: 1,
  ERROR: 2,
});

/**
 * Lines of context used by `diff` when `--context` is omitted.
 * @since — v1.30.8
 */
export const DEFAULT_CONTEXT = 3;

/**
 * Files bigger than this are never loaded by `search`/`replace-all`.
 * @since — v1.30.8
 */
export const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Commands that only read the file system.
 * @since — v1.30.8
 */
export const READ_ONLY_COMMANDS = new Set(['view', 'read', 'info', 'diff', 'search']);

/**
 * Every command the binary understands, in the order `--help` prints them.
 * @since — v1.30.8
 */
export const COMMANDS = Object.freeze([
  'view',
  'read',
  'info',
  'diff',
  'replace',
  'insert',
  'delete',
  'splice',
  'replace-block',
  'transform',
  'apply',
  'comments',
  'tasks',
  'attachments',
  'search',
  'replace-all',
]);
