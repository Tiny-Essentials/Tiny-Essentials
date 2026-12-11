#!/usr/bin/env node
/**
 * @fileoverview Expands `build/exports.json` into `package.json#exports`.
 *
 * TypeScript with `moduleResolution: "NodeNext"` (and bundlers that mimic it)
 * rewrites `./foo.ts` to `./foo.js` in the emitted code. When a consumer writes
 * `import 'tiny-essentials/basics/array.js'` Node only looks for the exact key
 * `./basics/array.js` in the `exports` map. Without an alias the lookup fails,
 * even though `./basics/array` exists.
 *
 * This script reads the hand maintained `build/exports.json` and, for every
 * entry that declares `types`, `require` and `import` together, emits an extra
 * `<key>.js` entry pointing to the same targets. The result is written to
 * `package.json#exports`.
 *
 * Usage:
 *   node build/syncExports.mjs              # update package.json
 *   node build/syncExports.mjs --check      # exit 1 when out of date
 *   node build/syncExports.mjs --stdout     # print the expanded map
 *   node build/syncExports.mjs --help       # show the help
 *
 * @version 1.0.0
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Conditions that must be present for an entry to receive a `.js` alias. */
export const REQUIRED_CONDITIONS = Object.freeze(['types', 'require', 'import']);

/** Absolute path of the `build/` folder. */
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

/** Absolute path of the repository root. */
const REPO_ROOT = resolve(SCRIPT_DIR, '..');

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
 * @property {boolean} help - Show the help message.
 */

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
 * Prints the CLI help.
 *
 * @returns {void}
 */
function printHelp() {
  console.log(`Usage: node build/syncExports.mjs [options]

Expands build/exports.json into package.json#exports, adding a ".js" alias for
every entry that declares "types", "require" and "import" together.

Options:
  --source <file>   Source JSON (default: build/exports.json)
  --package <file>  package.json to update (default: ./package.json)
  --stdout          Print the expanded exports instead of writing
  --check           Exit with code 1 when package.json is out of date
  -h, --help        Show this help`);
}

/**
 * Parses the CLI arguments.
 *
 * @param {string[]} argv - Arguments without the node/script entries.
 * @returns {CliOptions} The parsed options.
 * @throws {Error} When a flag is unknown or a value is missing.
 */
export function parseArgs(argv) {
  /** @type {CliOptions} */
  const options = {
    source: DEFAULT_SOURCE,
    pkg: DEFAULT_PACKAGE,
    stdout: false,
    check: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    switch (arg) {
      case '--source': {
        const value = argv[++i];
        if (!value) throw new Error('Missing value for --source.');
        options.source = resolve(process.cwd(), value);
        break;
      }
      case '--package': {
        const value = argv[++i];
        if (!value) throw new Error('Missing value for --package.');
        options.pkg = resolve(process.cwd(), value);
        break;
      }
      case '--stdout':
        options.stdout = true;
        break;
      case '--check':
        options.check = true;
        break;
      case '-h':
      case '--help':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

/**
 * Runs the CLI.
 *
 * @param {string[]} [argv=process.argv.slice(2)] - Arguments without the node/script entries.
 * @returns {number} The process exit code.
 */
export function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.help) {
    printHelp();
    return 0;
  }

  const source = JSON.parse(readFileSync(options.source, 'utf8'));
  const expanded = expandExports(source);

  if (options.stdout) {
    process.stdout.write(`${JSON.stringify(expanded, null, 2)}\n`);
    return 0;
  }

  const raw = readFileSync(options.pkg, 'utf8');
  const pkg = JSON.parse(raw);
  const serialized = `${JSON.stringify({ ...pkg, exports: expanded }, null, 2)}\n`;

  if (raw === serialized) {
    console.log('package.json#exports is already up to date.');
    return 0;
  }

  if (options.check) {
    console.error('package.json#exports is out of date. Run "npm run sync-exports".');
    return 1;
  }

  writeFileSync(options.pkg, serialized);
  console.log('package.json#exports updated.');
  return 0;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
