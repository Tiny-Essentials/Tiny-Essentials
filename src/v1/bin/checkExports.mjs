#!/usr/bin/env node
/**
 * @fileoverview Verifies that every path declared in the `exports` field of a
 * `package.json` exists on disk.
 *
 * The command is a thin wrapper around `TinyPkgExportValidator`: it resolves the
 * folder that owns the `package.json`, loads the validator and turns the result
 * into an exit code, so it can be used in CI and in a `prepublishOnly` hook.
 *
 * Usage:
 *   tiny-check-exports                     # validate the package.json of the current folder
 *   tiny-check-exports ./packages/api      # validate another folder
 *   tiny-check-exports --cwd ../my-lib     # same thing, explicit
 *   tiny-check-exports --json              # machine readable report
 *
 * The folder defaults to the current working directory.
 *
 * Options:
 *   --cwd <dir>       Folder that contains the package.json. Default: the current directory.
 *   --package <file>  package.json to read. Default: <cwd>/package.json.
 *   --json            Print the report as JSON.
 *   --quiet           Only print errors.
 *   --no-color        Disable ANSI colors.
 *   --help, -h        Show this message.
 *   --version, -v     Show the version of this command.
 *
 * Exit codes:
 *   0 - every path in `exports` exists
 *   1 - at least one path is missing or invalid
 *   2 - the command could not run (no package.json, unreadable file, ...)
 *
 * @version 1.0.0
 */

import { observe, binEvents } from './BinEvents.mjs';

/**
 * EventEmitter for checkExports plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.checkExports;
import { canRun, isMain } from './shared/isMain.mjs';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import TinyPkgExportValidator from '../libs/tools/TinyPkgExportValidator.mjs';
import { createStyle } from './shared/style.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

/** ANSI codes that are replaced when `--no-color` is used. */
const NO_COLORS = {
  RESET: '',
  GREEN: '',
  RED: '',
  YELLOW: '',
  CYAN: '',
  DIM: '',
};

/**
 * Throws an error with the supplied diagnostic.
 * @param {string} message - Message for `fail`.
 * @returns {never} - Never returns because it throws an error.
 */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ECHECKEXPORTS';
  throw error;
}

/**
 * Parses `--flag value` and `--flag=value` into a plain object.
 *
 * @param {string[]} argv - Command-line arguments to parse.
 * @returns {{ flags: Set<string>, values: Map<string, string>, positional: string[] }} - Parsed command-line options.
 */
function parseArgs(argv) {
  const flags = new Set();
  const values = new Map();
  const positional = [];
  const withValue = new Set(['--cwd', '--package']);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('-')) {
      positional.push(arg);
      continue;
    }
    const [name, inline] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    if (withValue.has(name)) {
      const value = inline ?? argv[++i];
      if (!value || (inline === undefined && value.startsWith('-')))
        fail(`Missing value for ${name}.`);
      values.set(name, value);
      continue;
    }
    flags.add(name);
  }

  return { flags, values, positional };
}

/**
 * Resolves the folder that will be validated.
 *
 * @param {string} target Project directory.
 * @returns {string} - Resolved root directory.
 */
function resolveRoot(target) {
  const root = resolve(process.cwd(), target);

  if (!existsSync(root)) fail(`Directory not found: ${root}`);
  if (!statSync(root).isDirectory()) fail(`Not a directory: ${root}`);

  return root;
}

/**
 * Resolves the `package.json` that will be validated.
 *
 * @param {string} root - Folder informed by the user.
 * @param {string|undefined} explicit - Value of `--package`, when present.
 * @returns {string} - Resolved package manifest path.
 */
function resolvePackageJson(root, explicit) {
  const file = explicit
    ? isAbsolute(explicit)
      ? explicit
      : join(root, explicit)
    : join(root, 'package.json');

  if (!existsSync(file)) fail(`package.json not found: ${file}`);
  if (!statSync(file).isFile()) fail(`Not a file: ${file}`);

  return file;
}

/**
 * Reads the package name, used as the report title.
 *
 * @param {string} packageJsonPath - Path to the package manifest.
 * @returns {string|undefined} - The package name, used as the report title.
 */
function readProjectName(packageJsonPath) {
  try {
    const data = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    return typeof data.name === 'string' && data.name ? data.name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Prints the file level JSDoc block as the `--help` output.
 *
 * @returns {void} - No return value.
 */
function printHelp() {
  const file = new URL(import.meta.url);
  const source = readFileSync(file, 'utf8');
  const match = source.match(/\/\*\*([\s\S]*?)\*\//);
  const body = (match ? match[1] : '')
    .split('\n')
    .map((line) => line.replace(/^ \* ?/, ''))
    .join('\n')
    .trim();
  console.log(body);
}

/**
 * @typedef {Object} CheckExportsOptions
 * @property {string} [cwd] Project directory.
 * @property {string} [package] Manifest relative to the project directory.
 */

/**
 * Checks declared export targets and returns the CLI JSON report.
 * @param {CheckExportsOptions} [options] - Configuration for `checkExports`.
 * @returns {Promise<{ok:boolean, root:string, packageJson:string, project:string, results:TinyPkgExportValidator['results']}>} - Validation report for the declared export targets.
 * @since — v1.30.9
 */
export function checkExports({ cwd = '.', package: manifest } = {}) {
  return observe('checkExports', 'checkExports', Array.from(arguments), () => {
    const root = resolveRoot(cwd);
    return validatePackage(root, resolvePackageJson(root, manifest), true, false);
  });
}

export default checkExports;

/**
 * Validates the export targets declared by a package manifest.
 * @param {string} root - Project directory included in the report.
 * @param {string} packageJsonPath - Path to the manifest to validate.
 * @param {boolean} silent - Whether to suppress validator output.
 * @param {boolean} color - Whether to use terminal colors.
 * @returns {Promise<{ok:boolean, root:string, packageJson:string, project:string, results:TinyPkgExportValidator['results']}>} Validation status and per-target results.
 */
async function validatePackage(root, packageJsonPath, silent, color) {
  const projectName = readProjectName(packageJsonPath);

  const validator = new TinyPkgExportValidator(packageJsonPath, dirname(packageJsonPath), {
    projectName: projectName ? `${projectName} export validation` : undefined,
    silent,
  });

  if (!color) validator.COLORS = NO_COLORS;

  await validator.start();
  const ok = await validator.validate();
  return {
    ok,
    root,
    packageJson: packageJsonPath,
    project: projectName ?? basename(root),
    results: validator.results,
  };
}

/**
 * Runs the command line interface and returns the process exit code.
 *
 * @returns {Promise<number>} `0` when every export exists, `1` otherwise.
 */
async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.flags.has('--help') || args.flags.has('-h')) {
    printHelp();
    return 0;
  }
  if (args.flags.has('--version') || args.flags.has('-v')) {
    console.log(VERSION);
    return 0;
  }

  const asJson = args.flags.has('--json');
  const quiet = args.flags.has('--quiet');
  const color = !args.flags.has('--no-color') && !process.env.NO_COLOR;
  const style = createStyle(color);

  const root = resolveRoot(args.values.get('--cwd') || args.positional[0] || '.');
  const packageJsonPath = resolvePackageJson(root, args.values.get('--package'));
  if (!quiet && !asJson) {
    console.log(style.heading('tiny-check-exports', `checking ${style.cyan(packageJsonPath)}`));
    console.log(style.divider());
  }

  const report = await validatePackage(root, packageJsonPath, quiet || asJson, color);
  const { ok: isValid, project, results } = report;
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (quiet && !isValid) {
    for (const result of results) {
      if (!result.valid) {
        console.error(`${result.path}: ${result.reason} (${result.errorPath ?? result.path})`);
      }
    }
  } else if (!quiet) {
    console.log(style.divider());
    console.log(
      isValid
        ? style.status('success', `${style.bold(project)} is consistent.`)
        : style.status('error', `${style.bold(project)} has broken exports.`),
    );
  }

  return isValid ? 0 : 1;
}

if (isMain(import.meta) && canRun('tiny-check-exports')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  observe('checkExports', 'cli', process.argv.slice(2), () => main()).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    },
  );
}
