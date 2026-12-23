#!/usr/bin/env node
/**
 * @fileoverview Expands `build/exports.json` into `package.json#exports`.
 *
 * TypeScript with `moduleResolution: "NodeNext"` (and the bundlers that mimic
 * it) rewrites `./foo.ts` to `./foo.js` in the emitted code, so a consumer ends
 * up importing `tiny-essentials/basics/array.js`. A wildcard entry captures
 * `array.js` verbatim and Node looks for `array.js.mjs`, which does not exist.
 *
 * This command reads the hand maintained `build/exports.json` and emits an extra
 * alias for every entry that has a `types` condition. The extension of the
 * alias follows the conditions the entry declares:
 *
 * | Conditions              | Alias    |
 * | :---------------------- | :------- |
 * | `require` + `import`    | `<key>.js`  |
 * | `import` (no `require`) | `<key>.mjs` |
 * | `require` (no `import`) | `<key>.cjs` |
 *
 * Wildcards, the root (`.`) and entries without `types` are copied untouched.
 *
 * Optional entry values use extensionless paths, e.g. {"$module":"./dist/item"}.
 * Use $esm for ESM only, $variant to add an ESM default, or
 * {"$universal":"./dist/item/{env}"} for Browser and Node subpaths.
 *
 * Use "$include" with a path or list of paths to merge nested maps before aliasing.
 * Directories include .json files recursively in sorted order, skipping symbolic links.
 * Each path is relative to the JSON file that declares it.
 *
 * Usage:
 *   tiny-sync-exports                     # use the current directory
 *   tiny-sync-exports ./packages/api      # use another folder
 *   tiny-sync-exports --check             # fail when package.json is stale
 *   tiny-sync-exports --stdout            # print the expanded map
 *   tiny-sync-exports --source other.json # use another source file
 *
 * The folder defaults to the current working directory, so the command behaves
 * the same whether it runs from the repository root or from a sub folder.
 *
 * Options:
 *   --source <file>   Source JSON, relative to the folder. Default: build/exports.json.
 *   --package <file>  package.json to update, relative to the folder. Default: package.json.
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

import { observe, binEvents } from './BinEvents.mjs';

/**
 * EventEmitter for syncExports plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.syncExports;
import { canRun, isMain } from './shared/isMain.mjs';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { isJsonObject } from '../basics/objChecker.mjs';
import { createStyle, supportsColor } from './shared/style.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

/**
 * Throws an error with the supplied diagnostic.
 * @param {string} message - Message for `fail`.
 * @returns {never} - Never returns because it throws an error.
 */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ESYNCEXPORTS';
  throw error;
}

/**
 * Returns the extension of the alias an entry must receive, or `null` when the
 * entry must be copied untouched.
 *
 * An entry is only aliased when it declares `types` (the alias exists for the
 * type checker) plus at least one runtime condition. The extension follows the
 * runtime the entry targets, so a `.mjs` alias never shadows a `.cjs` one.
 *
 * @param {unknown} value - Value taken from the `exports` map.
 * @returns {'.js'|'.mjs'|'.cjs'|null} The alias extension, or `null`.
 * @since — v1.30.7
 */
export function getAliasExtension(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;

  const conditions = /** @type {Record<string, unknown>} */ (value);
  if (typeof conditions.types !== 'string') return null;

  const hasRequire = typeof conditions.require === 'string';
  const hasImport = typeof conditions.import === 'string';

  if (hasRequire && hasImport) return '.js';
  if (hasImport) return '.mjs';
  if (hasRequire) return '.cjs';

  return null;
}

/**
 * Returns `true` when the value is an object that declares every condition
 * required to receive an alias.
 *
 * @param {unknown} value - Value taken from the `exports` map.
 * @returns {value is Record<string, string>} `true` when the value is a conditional export.
 * @since — v1.30.7
 */
export function isConditionalExport(value) {
  return getAliasExtension(value) !== null;
}

/** Matches a key that already carries a JavaScript module extension. */
const MODULE_EXTENSION = /\.(?:js|mjs|cjs)$/;

/**
 * Builds the alias of a subpath, or `null` when the key must be skipped.
 *
 * The root (`.`) has no extension, a trailing slash is not a module and a key
 * that already ends in `.js` / `.mjs` / `.cjs` is the alias itself, so none of
 * them are aliased again.
 *
 * @param {string} key - Original subpath.
 * @param {string} extension - Extension returned by {@link getAliasExtension}.
 * @returns {string|null} The alias key, or `null` when it must be skipped.
 * @since — v1.30.7
 */
export function toAliasKey(key, extension) {
  if (key === '.' || key.includes('*') || key.endsWith('/') || MODULE_EXTENSION.test(key))
    return null;
  return `${key}${extension}`;
}

/**
 * Build the ordered conditions for an extensionless output path.
 * @param {string} stem - Path without the format suffix.
 * @param {string} kind - Source directive.
 * @returns {Record<string, string>} Conditions in resolution order.
 */
function moduleTargets(stem, kind) {
  const esm = `${stem}.mjs`;
  return {
    types: `${stem}.d.mts`,
    ...(kind === '$esm' ? {} : { require: `${stem}.cjs` }),
    import: esm,
    ...(kind === '$variant' ? { default: esm } : {}),
  };
}

/**
 * Expand compact entries before alias generation so explicit paths keep their positions.
 * @param {Record<string, unknown>} map - Merged source entries.
 * @returns {Record<string, unknown>} Ordinary package exports.
 */
function expandShortcuts(map) {
  /** @type {Record<string, unknown>} */
  const entries = Object.create(null);
  for (const [key, value] of Object.entries(map)) {
    entries[key] = value;
    if (!isJsonObject(value)) continue;
    const kind = ['$module', '$esm', '$variant', '$universal'].find((name) =>
      Object.hasOwn(value, name),
    );
    if (!kind) continue;
    const stem = value[kind];
    if (
      Object.keys(value).length !== 1 ||
      typeof stem !== 'string' ||
      !stem.startsWith('./') ||
      !stem.slice(2).trim() ||
      stem.endsWith('/') ||
      MODULE_EXTENSION.test(stem) ||
      stem.endsWith('.d.mts')
    ) {
      fail(`Expected only ${kind} with an extensionless ./ path for "${key}".`);
    }
    if (kind !== '$universal') {
      entries[key] = moduleTargets(stem, kind);
      continue;
    }
    if (
      !stem.includes('{env}') ||
      key.endsWith('/') ||
      key.includes('*') ||
      MODULE_EXTENSION.test(key)
    ) {
      fail(`Expected a base subpath and a $universal path containing {env} for "${key}".`);
    }
    const browser = moduleTargets(stem.replaceAll('{env}', 'Browser'), '$variant');
    const node = moduleTargets(stem.replaceAll('{env}', 'Node'), '$variant');
    entries[key] = { browser, node, ...browser };
    for (const [suffix, targets] of Object.entries({ Node: node, Browser: browser })) {
      const path = `${key}/${suffix}`;
      if (!Object.hasOwn(map, path)) entries[path] = targets;
    }
  }
  return entries;
}

/**
 * Returns a new `exports` map where every conditional entry is duplicated with
 * the extension that matches its conditions.
 *
 * @param {Record<string, unknown>} exportsMap - The original `exports` map.
 * @returns {Record<string, unknown>} A new map with the aliases.
 * @since — v1.30.7
 */
export function expandExports(exportsMap) {
  return addAliases(expandShortcuts(exportsMap));
}

/**
 * Insert aliases after all explicit and generated subpaths are known.
 * @param {Record<string, unknown>} entries - Expanded targets.
 * @returns {Record<string, unknown>} Complete manifest map.
 */
function addAliases(entries) {
  /** @type {Record<string, unknown>} */
  const result = {};

  for (const [key, value] of Object.entries(entries)) {
    const extension = getAliasExtension(value);
    const aliasKey = extension === null ? null : toAliasKey(key, extension);
    const shouldAlias =
      aliasKey !== null && !Object.prototype.hasOwnProperty.call(entries, aliasKey);

    if (shouldAlias) {
      result[aliasKey] = value;
    }

    result[key] = value;
  }

  return result;
}

/**
 * Resolves the folder the command operates on.
 *
 * @param {string|undefined} target - Positional argument, relative to the cwd.
 * @returns {string} Absolute path of the folder.
 */
function resolveRoot(target) {
  const root = resolve(process.cwd(), target ?? '.');

  if (!existsSync(root)) fail(`Directory not found: ${root}`);
  if (!statSync(root).isDirectory()) fail(`Not a directory: ${root}`);

  return root;
}

/**
 * Resolves a path relative to the folder being processed.
 *
 * @param {string} root - Folder informed by the user.
 * @param {string} value - Path informed by the user.
 * @returns {string} The absolute path.
 */
function fromRoot(root, value) {
  return isAbsolute(value) ? value : join(root, value);
}

/**
 * Reads and parses a JSON file, failing with a friendly message.
 *
 * @param {string} file - Absolute path of the file.
 * @param {string} label - Human readable name used in the error message.
 * @returns {any} The parsed JSON.
 */
function readJson(file, label) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`Could not parse ${label} (${file}): ${error instanceof Error ? error.message : error}`);
  }
}

/**
 * Visit included maps before local entries, reading shared files once.
 * Track file identities for cycle detection and destination protection.
 *
 * @param {string} rootFile - Root file used by `readExportsTree`.
 * @returns {{ source: Record<string, unknown>, inputs: Set<string> }} - Combined export map and identities of the input files.
 * @since — v1.30.8
 */
function readExportsTree(rootFile) {
  const inputs = new Set();
  const active = new Map();
  const owners = new Map();
  const source = Object.create(null);

  /**
   * Visits the current path and processes its descendants.
   * @param {string} file - Path of the file being processed.
   */
  function visit(file) {
    if (!existsSync(file)) fail(`Source file not found: ${file}`);
    const stat = statSync(file, { bigint: true });
    const { dev, ino } = stat;
    const id = `${dev}:${ino}`;
    if (active.has(id)) fail(`Circular $include: ${[...active.values(), file].join(' -> ')}`);
    if (inputs.has(id)) return;

    active.set(id, file);
    if (stat.isDirectory() && file !== rootFile) {
      const children = readdirSync(file, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() || (entry.isFile() && entry.name.endsWith('.json')))
        .map((entry) => entry.name)
        .sort();
      for (const name of children) visit(join(file, name));
      active.delete(id);
      inputs.add(id);
      return;
    }

    if (!stat.isFile()) fail(`Expected a source file: ${file}`);
    const map = readJson(file, 'Source file');
    if (!isJsonObject(map)) fail(`Expected an exports object in ${file}.`);
    if (Object.hasOwn(map, '$include')) {
      for (const path of [map.$include].flat()) {
        if (typeof path !== 'string' || !path.trim()) {
          fail(`Expected a path or list of paths for $include in ${file}.`);
        }
        visit(resolve(dirname(file), path));
      }
    }

    for (const [key, value] of Object.entries(map)) {
      if (key === '$include') continue;
      if (owners.has(key)) fail(`Duplicate export "${key}" in ${owners.get(key)} and ${file}.`);
      owners.set(key, file);
      source[key] = value;
    }
    active.delete(id);
    inputs.add(id);
  }

  visit(rootFile);
  return { source, inputs };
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
  const switches = new Set([
    '--stdout',
    '--check',
    '--quiet',
    '--no-color',
    '--help',
    '-h',
    '--version',
    '-v',
  ]);
  const withValue = new Set(['--source', '--package']);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('-')) {
      if (positional.length) fail('Expected at most one directory.');
      positional.push(arg);
      continue;
    }

    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);

    if (withValue.has(name)) {
      const value = inline ?? argv[++i];
      if (!value || (inline === undefined && value.startsWith('-')))
        fail(`Missing value for ${name}.`);
      values.set(name, value);
      continue;
    }

    if (!switches.has(arg)) fail(`Unknown option: ${arg}`);
    flags.add(arg);
  }

  return { flags, values, positional };
}

/**
 * Prints the file level JSDoc block as the `--help` output.
 *
 * @returns {void} - No return value.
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
 * @typedef {Object} SyncExportsOptions
 * @property {string} [cwd] Project directory.
 * @property {string} [source] Source map path.
 * @property {string} [package] Destination manifest path.
 * @property {boolean} [write] Write a changed manifest. Defaults to preview.
 */

/**
 * Expands the source map and compares it with the package manifest.
 * @param {SyncExportsOptions} [options] - Configuration for `syncExports`.
 * @returns {{changed:boolean, written:boolean, exports:ReturnType<typeof expandExports>}} - Expanded exports and whether the manifest changed or was written.
 * @since — v1.30.9
 */
export function syncExports({
  cwd = '.',
  source = 'build/exports.json',
  package: manifest = 'package.json',
  write = false,
} = {}) {
  return observe('syncExports', 'syncExports', Array.from(arguments), () => {
    const root = resolveRoot(cwd);
    const tree = readExportsTree(fromRoot(root, source));
    return updateManifest(
      fromRoot(root, manifest),
      tree.inputs,
      expandExports(tree.source),
      write === true,
    );
  });
}

export default syncExports;

/**
 * Compares the expanded exports with the manifest and optionally writes the changes.
 * @param {string} packagePath - Path to the destination manifest.
 * @param {Set<string>} inputs - Device and inode identifiers of the source files.
 * @param {ReturnType<typeof expandExports>} expanded - Export map including extension aliases.
 * @param {boolean} write - Whether to write a changed manifest.
 * @returns {{changed:boolean, written:boolean, exports:ReturnType<typeof expandExports>}} Comparison and write status with the expanded map.
 */
function updateManifest(packagePath, inputs, expanded, write) {
  // Compare file identities so links cannot redirect a write to the source.
  const output = statSync(packagePath, { bigint: true });
  if (inputs.has(`${output.dev}:${output.ino}`)) {
    fail('Source and package must be different files.');
  }

  const raw = readFileSync(packagePath, 'utf8');
  const pkg = JSON.parse(raw);
  if (!isJsonObject(pkg)) fail(`Expected a package object in ${packagePath}.`);
  const serialized = `${JSON.stringify({ ...pkg, exports: expanded }, null, 2)}\n`;

  const changed = raw !== serialized;
  const written = changed && write;
  if (written) writeFileSync(packagePath, serialized);
  return { changed, written, exports: expanded };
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
  const color = args.flags.has('--no-color') ? false : supportsColor();
  const style = createStyle(color);

  const root = resolveRoot(args.positional[0]);
  const sourcePath = args.values.has('--source')
    ? fromRoot(root, /** @type {string} */ (args.values.get('--source')))
    : join(root, 'build', 'exports.json');
  const packagePath = args.values.has('--package')
    ? fromRoot(root, /** @type {string} */ (args.values.get('--package')))
    : join(root, 'package.json');

  const { source, inputs } = readExportsTree(sourcePath);
  const entries = expandShortcuts(source);
  const expanded = addAliases(entries);

  if (args.flags.has('--stdout')) {
    process.stdout.write(`${JSON.stringify(expanded, null, 2)}\n`);
    return 0;
  }

  const { changed } = updateManifest(packagePath, inputs, expanded, !args.flags.has('--check'));
  if (!changed) {
    if (!quiet) console.log(style.status('success', `${style.bold(packagePath)} is up to date.`));
    return 0;
  }

  if (args.flags.has('--check')) {
    console.error(
      style.status('error', `${style.bold(packagePath)} is out of date. Run "tiny-sync-exports".`),
    );
    return 1;
  }

  if (!quiet) {
    const aliases = Object.keys(expanded).length - Object.keys(entries).length;
    console.log(
      style.status(
        'success',
        `${style.bold(packagePath)} updated (${style.cyan(`${aliases} alias(es) added`)}).`,
      ),
    );
  }

  return 0;
}

if (isMain(import.meta) && canRun('tiny-sync-exports')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  try {
    process.exitCode = observe('syncExports', 'cli', process.argv.slice(2), () => main());
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}

export { readExportsTree };
