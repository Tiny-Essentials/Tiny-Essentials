#!/usr/bin/env node
/**
 * @fileoverview Expands `build/exports.json` into `package.json#exports`.
 *
 * TypeScript with `moduleResolution: "NodeNext"` (and the bundlers that mimic
 * it) rewrites `./foo.ts` to `./foo.js` in the emitted code, so a consumer ends
 * up importing `tiny-essentials/basics/array.js`. A wildcard entry captures
 * `array.js` verbatim and Node looks for `array.js.mjs`, which does not exist.
 *
 * This command reads the hand maintained `build/exports.json` and, for every
 * entry that declares `types`, `require` and `import` together, emits an extra
 * `<key>.js` alias pointing to the same targets. Wildcards, the root (`.`) and
 * entries that are missing one of the three conditions are copied untouched.
 *
 * Usage:
 *   tiny-sync-exports                     # rewrite package.json#exports
 *   tiny-sync-exports --check             # fail when package.json is stale
 *   tiny-sync-exports --stdout            # print the expanded map
 *   tiny-sync-exports --source other.json # use another source file
 *
 * Options:
 *   --source <file>   Source JSON. Default: build/exports.json.
 *   --package <file>  package.json to update. Default: ./package.json.
 *   --stdout          Print the expanded exports instead of writing.
 *   --check           Exit with code 1 when package.json is out of date.
 *   --quiet           Only print errors.
 *   --no-color        Disable ANSI colors.
 *   --help, -h        Show this message.
 *   --version, -v     Show the version of this command.
 *
 * Exit codes:
 *   0 - package.json is up to date (or was updated)
 *   1 - package.json is out of date and --check was used
 *   2 - the command could not run (missing file, invalid JSON, ...)
 *
 * @version 1.0.0
 */

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStyle } from './shared/style.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

/** Conditions that must be present for an entry to receive a `.js` alias. */
export const REQUIRED_CONDITIONS = Object.freeze(['types', 'require', 'import']);

/** Absolute path of the `bin/` folder. */
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

/** Absolute path of the repository root. */
const REPO_ROOT = resolve(SCRIPT_DIR, '../../..');

/** Default source of truth for the `exports` map. */
export const DEFAULT_SOURCE = join(REPO_ROOT, 'build', 'exports.json');

/** Default `package.json` that receives the expanded map. */
export const DEFAULT_PACKAGE = join(REPO_ROOT, 'package.json');

/**
 * @typedef {Object} CliOptions
 * @property {string} source - Absolute path of the source JSON file.
 * @property {string} pkg - Absolute path of the `package.json` to update.
 * @property {boolean} stdout - Print the expanded map instead of writing.
 * @property {boolean} check - Exit with code 1 when the file is out of date.
 * @property {boolean} quiet - Only print errors.
 * @property {boolean} color - Whether ANSI colors are enabled.
 * @property {boolean} help - Show the help message.
 * @property {boolean} version - Show the version of the command.
 */

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ESYNCEXPORTS';
  throw error;
}

/**
 * Returns `true` when the value is an object that declares every condition
 * required to receive a `.js` alias.
 *
 * @param {unknown} value - Value taken from the `exports` map.
 * @returns {value is Record<string, string>} `true` when the value is a conditional export.
 */
export function isConditionalExport(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return REQUIRED_CONDITIONS.every((condition) => typeof value[condition] === 'string');
}

/**
 * Builds the `.js` alias of a subpath, or `null` when the key must be skipped.
 *
 * The root (`.`) has no extension, a trailing slash is not a module and a key
 * that already ends in `.js` is the alias itself, so none of them are aliased
 * again.
 *
 * @param {string} key - Original subpath.
 * @returns {string|null} The alias key, or `null` when it must be skipped.
 */
export function toEsmAliasKey(key) {
  if (key === '.' || key.endsWith('/') || key.endsWith('.js')) return null;
  return `${key}.js`;
}

/**
 * Returns a new `exports` map where every conditional entry is duplicated with
 * a `.js` suffix.
 *
 * @param {Record<string, unknown>} exportsMap - The original `exports` map.
 * @returns {Record<string, unknown>} A new map with the `.js` aliases.
 */
export function expandExports(exportsMap) {
  /** @type {Record<string, unknown>} */
  const result = {};

  for (const [key, value] of Object.entries(exportsMap)) {
    const aliasKey = isConditionalExport(value) ? toEsmAliasKey(key) : null;
    const shouldAlias =
      aliasKey !== null && !Object.prototype.hasOwnProperty.call(exportsMap, aliasKey);

    if (shouldAlias) {
      result[aliasKey] = value;
    }

    result[key] = value;
  }

  return result;
}

/**
 * Reads and parses a JSON file, failing with a friendly message.
 *
 * @param {string} file - Absolute path of the file.
 * @param {string} label - Human readable name used in the error message.
 * @returns {any} The parsed JSON.
 */
function readJson(file, label) {
  if (!existsSync(file)) fail(`${label} not found: ${file}`);
  if (!statSync(file).isFile()) fail(`${label} is not a file: ${file}`);

  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`Could not parse ${label} (${file}): ${error instanceof Error ? error.message : error}`);
  }
}

/**
 * Parses `--flag value` and `--flag=value` into a plain object.
 *
 * @param {string[]} argv
 * @returns {{ flags: Set<string>, values: Map<string, string>, positional: string[] }}
 */
function parseArgs(argv) {
  const flags = new Set();
  const values = new Map();
  const positional = [];
  const withValue = new Set(['--source', '--package']);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('-')) {
      positional.push(arg);
      continue;
    }

    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);

    if (withValue.has(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined) fail(`Missing value for ${name}.`);
      values.set(name, value);
      continue;
    }

    flags.add(name);
  }

  return { flags, values, positional };
}

/**
 * Resolves a path relative to the current working directory.
 *
 * @param {string} value - Path informed by the user.
 * @returns {string} The absolute path.
 */
function fromCwd(value) {
  return isAbsolute(value) ? value : resolve(process.cwd(), value);
}

/**
 * Prints the file level JSDoc block as the `--help` output.
 *
 * @returns {void}
 */
function printHelp() {
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  const match = source.match(/\/\*\*([\s\S]*?)\*\//);
  const body = (match ? match[1] : '')
    .split('\n')
    .map((line) => line.replace(/^ \* ?/, ''))
    .join('\n')
    .trim();
  console.log(body);
}

/**
 * Runs the command line interface and returns the process exit code.
 *
 * @returns {number} `0` when the file is up to date, `1` when `--check` found a stale file.
 */
function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.flags.has('--help') || args.flags.has('-h')) {
    printHelp();
    return 0;
  }
  if (args.flags.has('--version') || args.flags.has('-v')) {
    console.log(VERSION);
    return 0;
  }

  const quiet = args.flags.has('--quiet');
  const color = !args.flags.has('--no-color') && !process.env.NO_COLOR;
  const style = createStyle(color);

  const source = args.values.has('--source')
    ? fromCwd(/** @type {string} */ (args.values.get('--source')))
    : DEFAULT_SOURCE;
  const packagePath = args.values.has('--package')
    ? fromCwd(/** @type {string} */ (args.values.get('--package')))
    : DEFAULT_PACKAGE;

  const expanded = expandExports(readJson(source, 'Source file'));

  if (args.flags.has('--stdout')) {
    process.stdout.write(`${JSON.stringify(expanded, null, 2)}\n`);
    return 0;
  }

  const raw = readFileSync(packagePath, 'utf8');
  const pkg = JSON.parse(raw);
  const serialized = `${JSON.stringify({ ...pkg, exports: expanded }, null, 2)}\n`;
  const upToDate = raw === serialized;

  if (upToDate) {
    if (!quiet) console.log(style.status('success', `${style.bold(packagePath)} is up to date.`));
    return 0;
  }

  if (args.flags.has('--check')) {
    console.error(
      style.status('error', `${style.bold(packagePath)} is out of date. Run "tiny-sync-exports".`),
    );
    return 1;
  }

  writeFileSync(packagePath, serialized);
  if (!quiet) {
    const aliases =
      Object.keys(expanded).length - Object.keys(JSON.parse(raw).exports || {}).length;
    console.log(
      style.status(
        'success',
        `${style.bold(packagePath)} updated (${style.cyan(`${aliases} alias(es) added`)}).`,
      ),
    );
  }

  return 0;
}

// `process.exit()` would terminate the process before Node flushes a piped
// stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
// Assigning `process.exitCode` lets the process end on its own, after the
// stream is drained, while still reporting the right code to the shell.
try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
