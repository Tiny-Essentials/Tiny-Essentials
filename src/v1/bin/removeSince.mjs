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
 *   --ext <list>      Comma separated extensions. Default: .mjs,.js,.cjs,.mts,.ts,.cts,.md,.markdown
 *   Markdown          One HTML release comment after the title (--kind markdown).
 *   --markdown-format <text>  Markdown only. Example: "**Since v{version}**"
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
 *   --json            Stream progress and results as one JSON document.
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

import { observe, binEvents } from './BinEvents.mjs';

/**
 * EventEmitter for removeSince plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.removeSince;
import { isMarkdown, markdownHeader, validateMarkdownFormat } from './shared/markdownSince.mjs';
import { createProgress } from './shared/progress.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

import { findBlocks } from './jsdoc/parser.mjs';
import { isEmptyQuery, matchesQuery } from './shared/query.mjs';
import { createStyle } from './shared/style.mjs';
import { sinceTags } from './shared/symbols.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.0.0';

const EOL = '\n';
const DEFAULT_EXTENSIONS = ['.mjs', '.js', '.cjs', '.mts', '.ts', '.cts', '.md', '.markdown'];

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

/**
 * Throws an error with the supplied diagnostic.
 * @param {string} message - Message for `fail`.
 */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ESINCEREMOVE';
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
  const withValue = new Set([
    '--cwd',
    '--src',
    '--ext',
    '--markdown-format',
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
 * @param {string} dir - Directory to inspect.
 * @param {Set<string>} extensions - File extensions to include.
 * @param {string[]} [out] - Out used by `walk`.
 * @returns {string[]} - Paths collected during traversal.
 */
function walk(dir, extensions, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRECTORIES.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, extensions, out);
    } else if (entry.isFile() && extensions.has(extname(entry.name).toLowerCase())) {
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
 * @param {string} source - Source text to inspect.
 * @param {(line:number)=>boolean} [shouldRemove] Select a one-based tag line.
 * @returns {{ source: string, removed: number }} - Documentation with release tags removed.
 * @since — v1.30.9
 */
export function stripSince(source, shouldRemove = (/** @type {number} */ _line) => true) {
  return observe('removeSince', 'stripSince', Array.from(arguments), () => {
    const eol = source.includes('\r\n') ? '\r\n' : EOL;
    const lines = source.split(eol);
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
      offset += lines[i].length + eol.length;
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
        offset += lines[i + 1].length + eol.length;
        i += 1;
      }
    }

    return { source: kept.join(eol), removed };
  });
}

/**
 * Resolves the folder that will be scanned.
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
 * Resolves the folder that contains the sources.
 *
 * Without `--src` the whole `--cwd` folder is scanned. There is no implicit
 * `src` fallback: a project that keeps the sources in `src` says so.
 *
 * @param {string} root - Root directory for path resolution.
 * @param {string} [explicit] - Explicit used by `resolveSourceDir`.
 * @returns {string} - Resolved source directory.
 */
function resolveSourceDir(root, explicit) {
  if (!explicit) return root;

  const dir = isAbsolute(explicit) ? explicit : join(root, explicit);
  if (!existsSync(dir)) fail(`Source folder not found: ${dir}`);
  return dir;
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
 * @typedef {Object} RemoveSinceOptions
 * @property {(update: import('./shared/progress.mjs').ProgressUpdate) => void} [onProgress] Receive percentage changes.
 * @property {string} [cwd] Project root.
 * @property {string} [src] Directory relative to cwd.
 * @property {string[]} [extensions] Source extensions.
 * @property {string} [markdownFormat] Markdown release line with one {version} placeholder.
 * @property {import('./shared/query.mjs').Query} [query] Symbol filters.
 * @property {boolean} [write] Apply changes to disk. Defaults to preview.
 */

/**
 * Previews or applies removal of release tags in a source tree.
 * @param {RemoveSinceOptions} [options] - Configuration for `removeSinceFiles`.
 * @returns {{progress:import('./shared/progress.mjs').ProgressUpdate[],total:number,touched:number,changes:Array<{file:string,removed:number}>}} - Summary of release tags selected for removal.
 * @since — v1.30.9
 */
export function removeSinceFiles(options = {}) {
  return observe('removeSince', 'removeSinceFiles', Array.from(arguments), (context) =>
    scanRemovals(options, createProgress(context, options.onProgress)),
  );
}

/**
 * @param {RemoveSinceOptions} options Removal settings.
 * @param {ReturnType<typeof createProgress>} progress Progress reporter.
 */
function scanRemovals(
  {
    cwd = '.',
    src = '',
    extensions: ext = DEFAULT_EXTENSIONS,
    markdownFormat,
    query = {},
    write = false,
  },
  progress,
) {
  const changes = [];
  validateMarkdownFormat(markdownFormat);
  const root = resolveRoot(cwd);
  const sourceDir = resolveSourceDir(root, src);
  const hasQuery = !isEmptyQuery(query);
  /**
   * Tests whether the declaration matches the active filters.
   * @param {{ name: string, kind: string, parent: string | null, line: number, modifiers?: string[], hasJsdoc?: boolean, description?: string, tags?: Array<{ tag: string, description: string }> }} symbol - Declaration being inspected.
   * @param {string} file - Path of the file being processed.
   */
  const keep = (symbol, file) =>
    !hasQuery ||
    matchesQuery(
      {
        file,
        text: symbol.description ?? '',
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

  const extensions = new Set(
    ext
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
      .map((value) => (value.startsWith('.') ? value : '.' + value)),
  );
  const files = walk(sourceDir, extensions);
  let touched = 0;
  let total = 0;

  const phase = write ? 'remove' : 'preview';
  for (const [index, file] of files.entries()) {
    progress.update(phase, index, files.length);
    const source = readFileSync(file, 'utf8');
    const eol = source.includes('\r\n') ? '\r\n' : EOL;

    let result;
    if (isMarkdown(file)) {
      const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
      const lines = source.slice(bom.length).split(eol);
      const { symbol, indexes, insert } = markdownHeader(file, lines, markdownFormat);
      if (!symbol.hasSince || !keep(symbol, file)) continue;
      for (const i of indexes.reverse()) {
        if (symbol.description && i > insert && lines[i - 1] === '') lines.splice(i - 1, 2);
        else lines.splice(i, !symbol.description && lines[i + 1] === '' ? 2 : 1);
      }
      result = { source: bom + lines.join(eol), removed: indexes.length };
    } else {
      const normalized = eol === EOL ? source : source.split(eol).join(EOL);
      // Map every `@since` line to the symbol it documents, so the query can
      // decide whether the tag is in scope.
      const tags = hasQuery ? sinceTags(normalized) : [];
      const allowed = new Set(
        tags.filter((tag) => tag.symbol && keep(tag.symbol, file)).map((tag) => tag.line),
      );

      result = stripSince(normalized, (line) => !hasQuery || allowed.has(line));
    }
    if (result.removed === 0) continue;

    touched += 1;
    total += result.removed;
    changes.push({ file: relative(root, file), removed: result.removed });
    if (write !== true) continue;

    const output =
      isMarkdown(file) || eol === EOL ? result.source : result.source.split(EOL).join(eol);
    writeFileSync(file, output);
  }

  progress.update(phase, files.length, files.length);
  return { total, touched, changes, progress: progress.history };
}
export { removeSinceFiles as default, removeSinceFiles as removeSince };

/**
 * Runs the command line interface and returns the process exit code.
 *
 * @param {import('./BinEvents.mjs').Invocation} context Active CLI invocation.
 * @returns {number} `0` when the tags were removed, `2` when the command could not run.
 */
function main(context) {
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

  const dryRun = args.flags.has('--dry-run');
  const asJson = args.flags.has('--json');
  const quiet = args.flags.has('--quiet');
  if (!quiet && !asJson) {
    process.once('exit', () => {
      console.log(`Total time: ${process.uptime().toFixed(3)} s`);
    });
  }
  // `--no-color` wins; otherwise `createStyle` also honours `NO_COLOR` and the
  // fact that stdout is not a TTY, so a piped report stays plain text.
  const progress = createProgress(
    context,
    undefined,
    asJson ? 'json' : quiet ? 'silent' : 'terminal',
  );
  const style = createStyle(args.flags.has('--no-color') ? false : undefined);
  const log = (...values) => {
    if (!quiet) console.log(...values);
  };

  const root = resolveRoot(args.values.get('--cwd') || args.positional[0] || '.');
  const sourceDir = resolveSourceDir(root, args.values.get('--src'));

  const extensions = (args.values.get('--ext') || DEFAULT_EXTENSIONS.join(',')).split(',');
  const { total, touched, changes } = scanRemovals(
    {
      cwd: root,
      src: sourceDir,
      extensions,
      markdownFormat: args.values.get('--markdown-format'),
      query,
      write: !dryRun,
    },
    progress,
  );
  if (asJson) {
    progress.finish({
      total,
      touched,
      changes,
      dryRun,
      durationMs: Math.round(process.uptime() * 1000),
    });
    return 0;
  }
  for (const result of changes) {
    log(
      `${style.status(dryRun ? 'warning' : 'success', dryRun ? 'would remove' : 'removed')} ${style.bold(String(result.removed))} ${style.bold('@since')}  ${style.cyan(result.file)}`,
    );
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

if (isMain(import.meta) && canRun('tiny-remove-since')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  try {
    process.exitCode = observe('removeSince', 'cli', process.argv.slice(2), main);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
