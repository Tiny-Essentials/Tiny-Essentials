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

import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

/**
 * Where the validator can be imported from, in order of preference.
 *
 * The repository keeps the sources in `src/`, the published package only ships
 * `dist/`, so both are tried before giving up.
 */
const VALIDATOR_CANDIDATES = [
  '../src/v1/libs/tools/TinyPkgExportValidator.mjs',
  '../dist/v1/libs/tools/TinyPkgExportValidator.mjs',
];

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
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  const error = new Error(message);
  error.code = 'ECHECKEXPORTS';
  throw error;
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
      if (value === undefined) fail(`Missing value for ${name}.`);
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
 * @param {{ values: Map<string, string>, positional: string[] }} args
 * @returns {string}
 */
function resolveRoot(args) {
  const target = args.values.get('--cwd') || args.positional[0] || '.';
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
 * @returns {string}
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
 * Imports `TinyPkgExportValidator` from the first location that exists.
 *
 * @returns {Promise<new (packageJsonPath: string, rootDir: string, options?: object) => any>}
 */
async function loadValidator() {
  for (const candidate of VALIDATOR_CANDIDATES) {
    const url = new URL(candidate, import.meta.url);
    if (!existsSync(fileURLToPath(url))) continue;
    const module = await import(url.href);
    if (module && module.default) return module.default;
  }

  return fail('Could not locate TinyPkgExportValidator. Run `npm run build` first.');
}

/**
 * Reads the package name, used as the report title.
 *
 * @param {string} packageJsonPath
 * @returns {string|undefined}
 */
function readProjectName(packageJsonPath) {
  try {
    const data = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    return typeof data.name === 'string' && data.name ? data.name : undefined;
  } catch {
    return undefined;
  }
}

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

  const root = resolveRoot(args);
  const packageJsonPath = resolvePackageJson(root, args.values.get('--package'));
  const projectName = readProjectName(packageJsonPath);

  const TinyPkgExportValidator = await loadValidator();
  const validator = new TinyPkgExportValidator(packageJsonPath, dirname(packageJsonPath), {
    projectName: projectName ? `${projectName} export validation` : undefined,
    silent: quiet || asJson,
  });

  if (!color) validator.COLORS = NO_COLORS;

  await validator.start();
  const isValid = await validator.validate();

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          ok: isValid,
          root,
          packageJson: packageJsonPath,
          project: projectName ?? basename(root),
          results: validator.results,
        },
        null,
        2,
      ),
    );
  }

  return isValid ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  },
);
