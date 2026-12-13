#!/usr/bin/env node
/**
 * @fileoverview Removes every `@since` tag from the source tree.
 *
 * This is the inverse of `tiny-check-since --fix`. It exists so the `@since`
 * pipeline can be tested from scratch: wipe every tag, run the checker again and
 * compare the result with what was there before.
 *
 * The tag is removed from the JSDoc block, never the block itself. When the block
 * is left with no content at all it is dropped, so the file goes back to what it
 * looked like before `--fix` ran.
 *
 * Usage:
 *   tiny-remove-since <dir>                # remove every @since under <dir>
 *   tiny-remove-since <dir> --dry-run      # show what would change
 *   tiny-remove-since <dir> --quiet        # only print errors
 *
 * The folder defaults to the current working directory.
 *
 * Options:
 *   --cwd <dir>       Folder to scan. Default: the current working directory.
 *   --src <dir>       Only scan this sub folder of --cwd.
 *   --ext <list>      Comma separated extensions. Default: .mjs,.js,.cjs,.mts,.ts,.cts
 *   --kind <kind>     Only symbols of this kind (repeatable, comma separated,
 *                     aliases accepted: fn, ctor, getter, property, ...).
 *   --not-kind <kind> Exclude this kind (repeatable).
 *   --name <pattern>  Substring or /regex/ matched against the symbol name.
 *   --in <name>       Only symbols nested in this scope.
 *   --modifier <name> The symbol must carry this modifier.
 *   --has-jsdoc       Only symbols that have a JSDoc block.
 *   --no-jsdoc        Only symbols without a JSDoc block.
 *   --has-description Only symbols whose block has a description.
 *   --no-description  Only symbols whose block has no description.
 *   --tag-has-description <tag>   The tag must exist and have a description.
 *   --tag-no-description <tag>    The tag must exist and have no description.
 *   --description-length <range>  Range over the description length (10, 10..20, >=10).
 *   --tag-description-length <tag=range>  Range over a tag description length.
 *   --dry-run         Report without writing anything.
 *   --quiet           Only print errors.
 *   --no-color        Disable ANSI colors.
 *   --help, -h        Show this message.
 *   --version, -v     Show the version of this command.
 *
 * Exit codes:
 *   0 - every tag was removed (or there was nothing to remove)
 *   2 - the command could not run (unreadable file, ...)
 *
 * @version 1.0.0
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

import { findBlocks } from './jsdoc/parser.mjs';
import { matchesQuery } from './shared/query.mjs';
import { createStyle } from './shared/style.mjs';
import { sinceTags } from './shared/symbols.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

const EOL = '\n';
const DEFAULT_EXTENSIONS = ['.mjs', '.js', '.cjs', '.mts', '.ts', '.cts'];

/** Folders that are never scanned, even when they are not ignored by git. */
const SKIP_DIRECTORIES = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'bower_components',
  'jspm_packages',
  'coverage',
  'dist',
  'build',
  'out',
  'tmp',
  'temp',
  'vendor',
]);

/** Matches a `@since` line, with or without a version. */
const SINCE_LINE = /^[ \t]*\*?[ \t]*@since\b.*$/;

/** @param {string} message */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ESINCEREMOVE';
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
  const withValue = new Set([
    '--cwd',
    '--src',
    '--ext',
    '--kind',
    '--not-kind',
    '--name',
    '--in',
    '--modifier',
    '--tag-has-description',
    '--tag-no-description',
    '--description-length',
    '--tag-description-length',
    '--min-tags',
    '--max-tags',
    '--has-tag',
    '--lacks-tag',
  ]);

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
 * Walks `dir` and returns every file with one of the given extensions.
 *
 * @param {string} dir
 * @param {Set<string>} extensions
 * @param {string[]} [out]
 * @returns {string[]}
 */
function walk(dir, extensions, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRECTORIES.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, extensions, out);
    } else if (entry.isFile() && extensions.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Removes every `@since` line from `source`.
 *
 * The tag is dropped together with the blank comment line that separates it from
 * the description, so the block goes back to what it looked like before `--fix`.
 * A block that only had the tag is removed as a whole.
 *
 * @param {string} source
 * @returns {{ source: string, removed: number }}
 */
function removeSince(source, shouldRemove = (/** @type {number} */ _line) => true) {
  const lines = source.split(EOL);
  const kept = [];
  const blocks = findBlocks(source);
  let blockIndex = 0;
  let offset = 0;
  let removed = 0;

  const isBlankComment = (line) => line !== undefined && line.trim() === '*';
  const isOpen = (line) => line !== undefined && line.trim() === '/**';
  const isClose = (line) => line !== undefined && line.trim() === '*/';

  for (let i = 0; i < lines.length; i += 1) {
    const start = offset;
    offset += lines[i].length + 1;
    while (blockIndex < blocks.length && blocks[blockIndex].end <= start) blockIndex++;
    const block = blocks[blockIndex];
    // Only remove whole lines inside JSDoc, preserving the closing delimiter.
    if (!block || start <= block.start || offset > block.end - 2 || !SINCE_LINE.test(lines[i])) {
      kept.push(lines[i]);
      continue;
    }

    if (!shouldRemove(i + 1)) {
      kept.push(lines[i]);
      continue;
    }

    removed += 1;

    // Drop the ` *` that separated the description from the tag.
    if (isBlankComment(kept[kept.length - 1])) kept.pop();

    // `/**\n * @since — v1.0.0\n */` with nothing else in it: drop the block.
    if (isOpen(kept[kept.length - 1]) && isClose(lines[i + 1])) {
      kept.pop();
      offset += lines[i + 1].length + 1;
      i += 1;
    }
  }

  return { source: kept.join(EOL), removed };
}

/**
 * Resolves the folder that will be scanned.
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
 * Resolves the folder that contains the sources.
 *
 * Without `--src` the whole `--cwd` folder is scanned. There is no implicit
 * `src` fallback: a project that keeps the sources in `src` says so.
 *
 * @param {string} root
 * @param {Map<string, string>} values
 * @returns {string}
 */
function resolveSourceDir(root, values) {
  const explicit = values.get('--src');
  if (!explicit) return root;

  const dir = isAbsolute(explicit) ? explicit : join(root, explicit);
  if (!existsSync(dir)) fail(`Source folder not found: ${dir}`);
  return dir;
}

/**
 * Prints the file level JSDoc block as the `--help` output.
 *
 * @returns {void}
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
 * Runs the command line interface and returns the process exit code.
 *
 * @returns {number} `0` when the tags were removed, `2` when the command could not run.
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

  // The same query language as `tiny-jsdoc`, applied to the tags that are about
  // to be removed.
  const toList = (name) =>
    (args.values.get(name) ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

  const query = {
    kind: toList('--kind'),
    notKind: toList('--not-kind'),
    name: args.values.get('--name'),
    in: toList('--in'),
    modifier: toList('--modifier'),
    hasJsdoc: args.flags.has('--has-jsdoc')
      ? true
      : args.flags.has('--no-jsdoc')
        ? false
        : undefined,
    hasDescription: args.flags.has('--has-description')
      ? true
      : args.flags.has('--no-description')
        ? false
        : undefined,
    tagHasDescription: toList('--tag-has-description'),
    tagNoDescription: toList('--tag-no-description'),
    descriptionLength: args.values.get('--description-length'),
    tagDescriptionLength: toList('--tag-description-length'),
    minTags: Number.isFinite(Number(args.values.get('--min-tags')))
      ? Number(args.values.get('--min-tags'))
      : undefined,
    maxTags: Number.isFinite(Number(args.values.get('--max-tags')))
      ? Number(args.values.get('--max-tags'))
      : undefined,
    hasTag: toList('--has-tag'),
    lacksTag: toList('--lacks-tag'),
  };

  const hasQuery = Boolean(
    query.kind.length ||
    query.notKind.length ||
    query.name ||
    query.in.length ||
    query.modifier.length ||
    query.hasJsdoc !== undefined ||
    query.hasDescription !== undefined ||
    query.tagHasDescription.length ||
    query.tagNoDescription.length ||
    query.descriptionLength ||
    query.tagDescriptionLength.length ||
    query.minTags !== undefined ||
    query.maxTags !== undefined ||
    query.hasTag.length ||
    query.lacksTag.length,
  );

  /**
   * @param {{ name: string, kind: string, parent: string | null, line: number, modifiers?: string[], hasJsdoc?: boolean, description?: string, tags?: Array<{ tag: string, description: string }> }} symbol
   */
  const keep = (symbol) =>
    !hasQuery ||
    matchesQuery(
      {
        name: symbol.name,
        kind: symbol.kind,
        line: symbol.line,
        modifiers: symbol.modifiers ?? [],
        scope: symbol.parent ? [symbol.parent] : [],
        depth: symbol.parent ? 1 : 0,
        hasJsdoc: symbol.hasJsdoc,
        description: symbol.description ?? '',
        tags: symbol.tags ?? [],
      },
      query,
    );

  const dryRun = args.flags.has('--dry-run');
  const quiet = args.flags.has('--quiet');
  // `--no-color` wins; otherwise `createStyle` also honours `NO_COLOR` and the
  // fact that stdout is not a TTY, so a piped report stays plain text.
  const style = createStyle(args.flags.has('--no-color') ? false : undefined);
  const log = (...values) => {
    if (!quiet) console.log(...values);
  };

  const root = resolveRoot(args);
  const sourceDir = resolveSourceDir(root, args.values);

  const extensions = new Set(
    (args.values.get('--ext') || DEFAULT_EXTENSIONS.join(','))
      .split(',')
      .map((ext) => ext.trim())
      .filter(Boolean)
      .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`)),
  );

  const files = walk(sourceDir, extensions);
  let touched = 0;
  let total = 0;

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const eol = source.includes('\r\n') ? '\r\n' : EOL;
    const normalized = eol === EOL ? source : source.split(eol).join(EOL);
    // Map every `@since` line to the symbol it documents, so the query can
    // decide whether the tag is in scope.
    const tags = hasQuery ? sinceTags(normalized) : [];
    const allowed = new Set(
      tags.filter((tag) => tag.symbol && keep(tag.symbol)).map((tag) => tag.line),
    );

    const result = removeSince(normalized, (line) => !hasQuery || allowed.has(line));

    if (result.removed === 0) continue;

    touched += 1;
    total += result.removed;
    log(
      `${style.status(dryRun ? 'warning' : 'success', dryRun ? 'would remove' : 'removed')} ${style.bold(String(result.removed))} ${style.bold('@since')}  ${style.cyan(relative(root, file))}`,
    );

    if (dryRun) continue;

    const output = eol === EOL ? result.source : result.source.split(EOL).join(eol);
    writeFileSync(file, output);
  }

  if (total === 0) {
    log(
      style.status(
        'success',
        `no ${style.bold('@since')} tag found in ${style.cyan(relative(process.cwd(), sourceDir) || '.')}.`,
      ),
    );
    return 0;
  }

  log(
    `\n${style.status(
      dryRun ? 'warning' : 'success',
      `${style.bold(String(total))} tag(s) ${dryRun ? 'would be removed' : 'removed'} in ${style.bold(String(touched))} file(s).`,
    )}`,
  );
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
