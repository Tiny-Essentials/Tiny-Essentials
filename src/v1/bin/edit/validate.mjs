#!/usr/bin/env node
/**
 * Run a configured command to check edited files.
 *
 * @fileoverview Optional validator hook for `tiny-edit`.
 *
 * When `--validate <command>` is given, the command runs after the new content
 * is on disk and before the command reports success. A non zero exit code
 * restores the previous content and the edit is reported as rejected, so a
 * change that breaks the type checker never survives.
 *
 * The command is a template: `{file}` is replaced by the absolute path of the
 * file that was just written and `{dir}` by its folder. When the template has
 * no placeholder the command runs as is, which is what makes
 * `--validate 'tsc --noEmit'` validate the whole project.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';

/**
 * How long the validator may run before it is killed.
 * @since — v1.30.8
 */
export const DEFAULT_TIMEOUT = 120_000;

/**
 * Expands the placeholders of the command template.
 *
 * The file is only passed to the command when the template asks for it. That is
 * what makes `--validate 'tsc --noEmit'` (validate the project) and
 * `--validate 'eslint {file}'` (validate one file) both work without a flag.
 *
 * @param {string} template - Template used by `expandCommand`.
 * @param {string} file Absolute path of the file that was written.
 * @returns {string} - Command with template placeholders expanded.
 * @since — v1.30.8
 */
export function expandCommand(template, file) {
  return template.replaceAll('{file}', file).replaceAll('{dir}', dirname(file));
}

/**
 * Runs the validator and returns its result.
 *
 * The command is executed through the shell so a pipe or an `&&` works, which
 * is what makes `--validate 'npx tsc --noEmit'` and
 * `--validate 'npm run lint --silent'` both behave the way the user wrote them.
 *
 * @param {string} template Command template, with `{file}` / `{dir}`.
 * @param {string} file Absolute path of the file that was written.
 * @param {{ cwd?: string, timeout?: number }} [options] - Configuration for `runValidator`.
 * @returns {{ ok: boolean, command: string, status: number | null, stdout: string, stderr: string, timedOut: boolean }} - Validation outcome.
 * @since — v1.30.8
 */
export function runValidator(template, file, options = {}) {
  const command = expandCommand(template, file);
  const result = spawnSync(command, {
    shell: true,
    cwd: options.cwd ?? process.cwd(),
    encoding: 'utf8',
    timeout: options.timeout ?? DEFAULT_TIMEOUT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // `spawnSync` sets `signal` when the timeout fired, and `error` when the
  // command could not start at all (missing binary, no permission, ...).
  const timedOut = result.signal === 'SIGTERM';

  return {
    ok: result.status === 0,
    command,
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? (result.error ? String(result.error.message) : ''),
    timedOut,
  };
}

/**
 * Formats the validator output for the terminal.
 *
 * The validator owns the format of its own report, so the output is printed as
 * is, indented, instead of being parsed and reformatted.
 *
 * @param {{ command: string, stdout: string, stderr: string, timedOut: boolean, status: number | null }} result - Result for `formatFailure`.
 * @returns {string} - Formatted failure diagnostic.
 * @since — v1.30.8
 */
export function formatFailure(result) {
  const output = `${result.stdout}${result.stderr}`.trim();
  const reason = result.timedOut
    ? 'the validator timed out'
    : `the validator exited with code ${result.status}`;

  const header = `Validation failed: ${reason}.`;
  const body = output === '' ? '' : `\n\n${output}`;

  return `${header}${body}`;
}
