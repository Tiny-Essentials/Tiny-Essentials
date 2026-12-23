#!/usr/bin/env node
/**
 * Dispatch commands and coordinate file access, validation and reporting.
 *
 * @fileoverview Implementation of the `tiny-edit` commands.
 *
 * The module is a thin layer on top of `ops.mjs`: it parses the arguments,
 * reads the input, calls the pure operation and writes the result. Keeping the
 * commands dumb is what makes `bulk` (many files, all or nothing) and
 * `replace-many` (many files, one report) trivial to express.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';

import { withWorkspace } from '../../coder/storage/records.mjs';
import { collectionCommand } from './collections.mjs';
import { DEFAULT_CONTEXT, DEFAULT_MAX_BYTES, EXIT, VERSION } from './constants.mjs';
import { normalizeEncoding, readSource, writeFileAtomic } from './io.mjs';
import {
  DEFAULT_HISTORY_DIR,
  createEntry,
  filterHistory,
  readHistory,
  resolveHistoryDir,
  writeEntry,
} from './history.mjs';
import { ALWAYS_SKIP, findUp, loadIgnore } from './ignore.mjs';
import { createSandbox, resolveRoot } from './sandbox.mjs';
import { pick, readConfig } from './config.mjs';
import { formatFailure, runValidator } from './validate.mjs';
import { applyPatch } from './patch.mjs';
import {
  EditError,
  applyOperations,
  buildRegExp,
  insert as insertOp,
  removeLines,
  removeMatchingLines,
  replace as replaceOp,
  replaceBlock,
} from './ops.mjs';
import { applyTransform } from './transforms.mjs';
import { has, parseArgs, value, values } from './args.mjs';
import {
  countLines,
  detectEol,
  globToRegExp,
  matchesAny,
  parseRange,
  splitLines,
  unifiedDiff,
} from './text.mjs';
import { createStyle } from '../shared/style.mjs';

/** Flags that never take a value. */
const BOOLEAN_FLAGS = [
  '--help',
  '-h',
  '--version',
  '-v',
  '--json',
  '--quiet',
  '--no-color',
  '--dry-run',
  '--backup',
  '--literal',
  '--invert',
  '--before',
  '--stdin',
  '--allow-empty',
  '--no-ignore-case',
  '--force',
  '--check',
  '--diff',
  '--ensure-newline',
  '--create-dirs',
  '--no-clobber',
  '--files-with-matches',
  '--recursive',
  '--plan',
  '--all',
  '--first',
  '--regex',
  '--ignore-case',
  '--no-ignore',
  '--prettier',
  '--no-prettier',
  '--no-validate',
];

/**
 * Every flag the binary understands, boolean or not.
 *
 * A typo used to be a silent no-op, which is the worst possible outcome for a
 * tool that edits files, so `parseArgs` rejects anything that is not here.
 */
const KNOWN_FLAGS = new Set([
  ...BOOLEAN_FLAGS,
  '--range',
  '--lines',
  '--line',
  '--content',
  '--content-file',
  '--from',
  '--pattern',
  '--find',
  '--replacement',
  '--replace',
  '--flags',
  '--count',
  '--expect',
  '--encoding',
  '--eol',
  '--context',
  '--op',
  '--ops',
  '--patch',
  '--glob',
  '--algorithm',
  '--cwd',
  '--ignore-file',
  '--validate',
  '--validate-timeout',
  '--comments',
  '--tasks',
  '--attachments',
  '--comment',
  '--task',
  '--item',
  '--title',
  '--description',
  '--author',
  '--env',
  '--history',
  '--history-note',
  '--limit',
  '--file',
  '--since',
  '--until',
  '--grep',
  '--matching',
  '--command',
  '--content-from',
  '--root',
  '--no-sandbox',
  '--allow',
  '--deny',
]);

/**
 * Entry point. Returns the process exit code.
 *
 * @param {string[]} argv - Command-line arguments to parse.
 * @returns {Promise<number>} - Command exit status.
 * @since — v1.30.8
 */
export async function run(argv) {
  let args;

  try {
    args = parseArgs(argv, { booleanFlags: BOOLEAN_FLAGS, knownFlags: KNOWN_FLAGS });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return EXIT.ERROR;
  }

  if (has(args, '--version') || has(args, '-v')) {
    console.log(VERSION);
    return EXIT.OK;
  }

  if (has(args, '--help') || has(args, '-h') || args.command === '') {
    printHelp();
    return EXIT.OK;
  }

  const style = createStyle(has(args, '--no-color') ? false : undefined);
  const context = { args, style, json: has(args, '--json'), quiet: has(args, '--quiet') };

  if (VERSION.endsWith('-beta') && !context.quiet) {
    console.error(style.status('warning', `tiny-edit ${VERSION} — the interface may change.`));
  }

  try {
    if (args.flags.has('--env') || args.values.get('--env')?.length > 1)
      throw new EditError('Expected one path for --env');
    return await withWorkspace(value(args, '--env'), async (records) => {
      try {
        return await dispatch(alias(args.command), { ...context, records });
      } finally {
        if (!['comments', 'tasks', 'attachments'].includes(args.command)) await records?.flush();
      }
    });
  } catch (error) {
    if (error instanceof EditError) {
      console.error(style.status('error', error.message));
      return EXIT.ERROR;
    }
    throw error;
  }
}

/**
 * Maps the short aliases to their canonical command.
 *
 * @param {string} command - Command to execute.
 * @returns {string} - Canonical command name for the supplied alias.
 */
function alias(command) {
  const aliases = {
    grep: 'search',
    'replace-many': 'replace-all',
    rm: 'remove',
    mv: 'move',
    cp: 'copy',
    splice: 'replace-block',
  };

  return aliases[command] ?? command;
}

/**
 * Dispatches a command to its implementation.
 *
 * @param {string} command - Command to execute.
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number|Promise<number>} - Exit status for the command.
 */
function dispatch(command, context) {
  switch (command) {
    case 'view':
      return viewCommand(context);
    case 'read':
      return readCommand(context);
    case 'info':
      return infoCommand(context);
    case 'diff':
      return diffCommand(context);
    case 'hash':
      return hashCommand(context);
    case 'write':
      return writeCommand(context);
    case 'create':
      return createCommand(context);
    case 'append':
      return appendCommand(context);
    case 'prepend':
      return prependCommand(context);
    case 'replace':
      return replaceCommand(context);
    case 'insert':
      return insertCommand(context);
    case 'delete':
      return deleteCommand(context);
    case 'replace-block':
      return replaceBlockCommand(context);
    case 'patch':
      return patchCommand(context);
    case 'transform':
      return transformCommand(context);
    case 'apply':
      return applyCommand(context);
    case 'bulk':
      return bulkCommand(context);
    case 'comments':
    case 'tasks':
    case 'attachments':
      return collectionCommand(context, configFor(context), guard(context, undefined));
    case 'history':
      return historyCommand(context);
    case 'search':
      return searchCommand(context);
    case 'replace-all':
      return replaceAllCommand(context);
    case 'copy':
      return copyCommand(context);
    case 'move':
      return moveCommand(context);
    case 'remove':
      return removeCommand(context);
    default:
      throw new EditError(`Unknown command: ${command}. Run with --help to see the commands.`);
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Builds the sandbox guard for the current command.
 *
 * The root is resolved once per call: `--root` wins, then the git root, then
 * the current folder. `--no-sandbox` returns a no-op guard.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {(target: string) => string} - The sandbox guard for the current command.
 */
function guard(context, file) {
  const config = configFor(context, file);
  const sandbox = config.sandbox ?? {};
  const cliRoot = value(context.args, '--root');
  const { root } = resolveRoot(
    pick(cliRoot, sandbox.root),
    cliRoot !== undefined ? process.cwd() : sandbox.root ? configDir(context, file) : undefined,
  );

  return createSandbox({
    root,
    allow: [...(sandbox.allow ?? []), ...values(context.args, '--allow')],
    deny: [...(sandbox.deny ?? []), ...values(context.args, '--deny')],
    enabled: !has(context.args, '--no-sandbox'),
  });
}

/**
 * Returns the parsed `.tiny-edit.json`, cached on the context.
 *
 * The lookup starts at the file being edited, so a monorepo can give each
 * package its own settings. The result is cached per folder, because a single
 * command may touch files that live in different packages.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} [file] File being edited, when there is one.
 * @returns {any} - The parsed `.tiny-edit.json`, cached on the context.
 */
function configFor(context, file) {
  const from = file ? dirname(resolve(file)) : process.cwd();

  if (context.configs === undefined) context.configs = new Map();
  if (context.configs.has(from)) return context.configs.get(from).config;

  const found = readConfig(from);
  const entry = { config: found?.config ?? {}, path: found?.path ?? null };
  context.configs.set(from, entry);

  return entry.config;
}

/**
 * Folder the config was read from, used to resolve a relative `sandbox.root`.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} [file] File being edited, when there is one.
 * @returns {string} - Configuration directory path.
 */
function configDir(context, file) {
  const from = file ? dirname(resolve(file)) : process.cwd();
  const entry = context.configs?.get(from);

  return entry?.path ? dirname(entry.path) : process.cwd();
}

/**
 * Reads the file informed as the first positional argument.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {{ file: string, source: string }} - The file informed as the first positional argument.
 */
function readTarget(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  return { file, source: readSource(file, { encoding: value(context.args, '--encoding') }) };
}

/**
 * Reads the new content from `--content`, `--content-file` or stdin.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {string} - The new content from `--content`, `--content-file` or stdin.
 */
function readContent(context) {
  const inline = value(context.args, '--content');
  if (inline !== undefined) return unescape(inline);

  const file =
    value(context.args, '--content-file') ??
    value(context.args, '--content-from') ??
    value(context.args, '--from');

  // `-` is the usual spelling of "read the content from stdin".
  if (file === '-') return readFileSync(0, 'utf8');
  if (file) return readFileSync(resolve(file), 'utf8');

  if (has(context.args, '--stdin')) {
    try {
      return readFileSync(0, 'utf8');
    } catch {
      return '';
    }
  }

  return '';
}

/**
 * Turns the two character sequence `\n` into a real newline.
 *
 * @param {string} value - Escaped text to decode.
 * @returns {string} - Decoded text.
 */
function unescape(value) {
  return value.replace(/\\(\\|n|t|r)/g, (_match, seq) => {
    if (seq === '\\') return '\\';
    if (seq === 'n') return '\n';
    if (seq === 't') return '\t';
    return '\r';
  });
}

/**
 * Parses `--count` into a positive integer, or `undefined` when it is absent.
 *
 * `--count 0` used to mean "replace nothing" and then fail with a confusing
 * "pattern not found", so an invalid value is rejected up front.
 *
 * @param {string | undefined} value - Count supplied on the command line.
 * @returns {number | undefined} - Validated count.
 */
function parseCount(value) {
  if (value === undefined) return undefined;

  const count = Number(value);
  if (!Number.isInteger(count) || count < 1) {
    throw new EditError(`--count must be a positive integer, got: ${value}`);
  }

  return count;
}

/**
 * Parses `--expect` into a non-negative integer, or `undefined` when absent.
 *
 * @param {string | undefined} raw - Raw used by `parseExpect`.
 * @returns {number | undefined} - Expected match count.
 */
function parseExpect(raw) {
  if (raw === undefined) return undefined;
  if (raw.trim() === '') {
    throw new EditError('--expect must be a non-negative integer, got: (empty)');
  }

  const expect = Number(raw);
  if (!Number.isInteger(expect) || expect < 0) {
    throw new EditError(`--expect must be a non-negative integer, got: ${raw}`);
  }

  return expect;
}

/**
 * Parses `--context` into a non-negative integer.
 *
 * `Number('abc')` is `NaN`, and a `NaN` context made `unifiedDiff` slice the
 * hunk with `NaN` indexes, printing a bogus `-e/+e` hunk for a file that did
 * not change. An invalid value is a usage error instead.
 *
 * @param {string | undefined} value - Requested number of context lines.
 * @param {number} fallback - Fallback used by `parseContext`.
 * @returns {number} - Number of context lines.
 */
function parseContext(value, fallback) {
  if (value === undefined) return fallback;

  const context = Number(value);
  if (!Number.isInteger(context) || context < 0) {
    throw new EditError(`--context must be a non-negative integer, got: ${value}`);
  }

  return context;
}

/**
 * Applies the post-processing options shared by every write.
 *
 * @param {string} source - Source text to inspect.
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} file - Target used for Prettier configuration and parser selection.
 * @returns {string} - Content after applying the shared write options.
 */
function postProcess(source, context, file) {
  let output = source;
  const eol = value(context.args, '--eol');
  const newline = eol ? (eol.toLowerCase() === 'crlf' ? '\r\n' : '\n') : detectEol(output);

  if (eol) {
    output = output.replace(/\r\n|\r|\n/g, '\n').replace(/\n/g, newline);
  }

  // The newline that `--ensure-newline` appends must match the rest of the
  // file, otherwise `--eol crlf --ensure-newline` would end with a lone `\n`.
  if (has(context.args, '--ensure-newline') && output !== '' && !output.endsWith('\n')) {
    output += newline;
  }

  if (
    has(context.args, '--no-prettier') ||
    (!has(context.args, '--prettier') && configFor(context, file).prettier !== true)
  )
    return output;

  // Keep previews, backups and history consistent without writing a temporary target.
  const target = resolve(file);
  let cli;
  try {
    cli = createRequire(target).resolve('prettier/bin/prettier.cjs');
  } catch {
    throw new EditError(
      `Prettier 3 is required for ${file}. Install it in the project or use --no-prettier.`,
    );
  }
  const result = spawnSync(
    process.execPath,
    [cli, '--stdin-filepath', target, '--ignore-unknown'],
    {
      cwd: configDir(context, file),
      input: output,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: Math.max(DEFAULT_MAX_BYTES, Buffer.byteLength(output) * 4),
    },
  );
  if (result.status !== 0 || result.error) {
    throw new EditError(
      `Prettier failed for ${file}: ${result.error?.message || result.stderr?.trim() || result.signal || result.status}`,
    );
  }
  // --ignore-unknown can succeed without echoing the input.
  return result.stdout || output;
}

/**
 * Writes the result, honouring `--dry-run`, `--check`, `--diff` and `--backup`.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} file - Path of the file being processed.
 * @param {string} before - Before used by `commit`.
 * @param {string} after - After used by `commit`.
 * @param {string} summary - Summary used by `commit`.
 * @returns {number} - Exit status for the command.
 */
function commit(context, file, before, after, summary, options = {}) {
  guard(context, file)(file);

  const { style, json, quiet } = context;
  const output = postProcess(after, context, file);
  // `options.create` is set by `write`: creating an empty file is a change
  // even though the previous content (`''`) is already the new one.
  const changed = options.create === true || before !== output;
  const dryRun = has(context.args, '--dry-run');
  const check = has(context.args, '--check');

  // The JSON report already carries the diff, so the plain one would corrupt it.
  if (has(context.args, '--diff') && changed && !json) {
    console.log(unifiedDiff(before, output, { from: file, to: file }));
  }

  if (!changed) {
    if (json) console.log(JSON.stringify({ file, changed: false, summary }));
    else if (!quiet) console.log(style.status('info', `No change: ${file}`));
    return EXIT.OK;
  }

  // `--check` is the CI switch: report and exit 1 without touching the disk.
  if (check) {
    if (json) console.log(JSON.stringify({ file: resolve(file), changed: true, check: true }));
    else if (!quiet) console.log(style.status('warning', `Would change ${file}`));
    return EXIT.DIFFERENT;
  }

  if (!dryRun) {
    const existed = existsSync(resolve(file));
    writeFileAtomic(file, output, {
      backup: backupOption(context),
      encoding: value(context.args, '--encoding'),
      createDirs: true,
    });

    // The validator runs against the file that is already on disk, so a tool
    // that reads the file (tsc, eslint, ...) sees exactly what the user would.
    const failure = validate(context, file);
    if (failure) {
      if (existed) {
        writeFileAtomic(file, before, { encoding: value(context.args, '--encoding') });
      } else {
        rmSync(resolve(file), { force: true });
      }
      throw new EditError(failure);
    }
  }

  // The history is written after the file is on disk and after the validator
  // accepted it, so a rolled back edit is never recorded as a change. A dry run
  // never reaches the disk, so it must not reach the history either.
  const historyFile = dryRun ? null : recordHistory(context, file, before, output, summary);

  if (json) {
    console.log(
      JSON.stringify({
        file: resolve(file),
        changed: true,
        dryRun,
        summary,
        history: historyFile,
        diff: unifiedDiff(before, output, { from: file, to: file }),
      }),
    );
    return EXIT.OK;
  }

  if (!quiet) {
    const verb = dryRun ? 'Would update' : 'Updated';
    console.log(style.status(dryRun ? 'warning' : 'success', `${verb} ${style.bold(file)}`));
    if (summary) console.log(style.dim(`  ${summary}`));
  }

  return EXIT.OK;
}

/**
 * Reads `--backup[=suffix]` into the value `writeFileAtomic` expects.
 *
 * `--backup` is a boolean flag, so `--backup=.orig` lands in the value map while
 * a bare `--backup` lands in the flag set. Both mean "keep a copy"; only the
 * first one carries a suffix.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {boolean | string} - `--backup[=suffix]` into the value `writeFileAtomic` expects.
 */
function backupOption(context) {
  const inline = value(context.args, '--backup');
  if (inline !== undefined) return inline === '' ? true : inline;

  return has(context.args, '--backup');
}

/**
 * Appends the edit to the history folder, when `--history` is in use.
 *
 * The history is best effort on purpose: a read only folder must not make an
 * otherwise valid edit fail, so a failure is reported on stderr and the edit is
 * kept.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} file - Path of the file being processed.
 * @param {string} before - Before used by `recordHistory`.
 * @param {string} after - After used by `recordHistory`.
 * @param {string} summary - Summary used by `recordHistory`.
 * @returns {string | null} Path of the entry that was written, if any.
 */
function recordHistory(context, file, before, after, summary) {
  const dir = resolveHistoryDir(
    value(context.args, '--history') ??
      configFor(context, file).history ??
      (context.records ? DEFAULT_HISTORY_DIR : undefined),
  );
  if (!dir) return null;

  try {
    const entry = createEntry({
      file: resolve(file),
      command: context.args.command,
      before,
      after,
      summary,
      note: value(context.args, '--history-note') ?? '',
    });

    if (context.records) {
      context.records.collection('history', dir).save(entry);
      return String(entry.id);
    }
    return writeEntry(dir, entry);
  } catch (error) {
    console.error(
      context.style.status(
        'warning',
        `Could not write the history: ${error instanceof Error ? error.message : error}`,
      ),
    );

    return null;
  }
}

/**
 * `history <dir>` — lists, shows or diffs the recorded edits.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {Promise<number>} - Exit status for the command.
 */
async function historyCommand(context) {
  const dir = resolveHistoryDir(
    value(context.args, '--history') ?? configFor(context).history ?? DEFAULT_HISTORY_DIR,
  );
  const [action = 'list', id] = context.args.positional;
  const { style } = context;
  const rawLimit = value(context.args, '--limit');
  let limit;
  if (rawLimit !== undefined) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new EditError(`--limit must be a positive integer, got: ${rawLimit}`);
    }
    limit = parsed;
  }

  // The filters are what turns the history into a memory: an agent asks for the
  // edits of a file, or of the last hour, instead of reading the whole folder.
  await context.records?.load('history', dir);
  const entries = filterHistory(
    context.records ? context.records.collection('history', dir).list() : readHistory(dir),
    {
      file: value(context.args, '--file'),
      since: value(context.args, '--since'),
      until: value(context.args, '--until'),
      grep: value(context.args, '--grep'),
      command: value(context.args, '--command'),
      limit,
    },
  );

  if (action === 'list') {
    if (context.json) {
      console.log(JSON.stringify(entries, null, 2));
      return EXIT.OK;
    }

    if (entries.length === 0) {
      console.log(style.dim(`No history in ${dir}`));
      return EXIT.OK;
    }

    for (const entry of entries) {
      const stats = entry.stats ?? { added: 0, removed: 0 };
      console.log(
        `${style.cyan(entry.timestamp)}  ${style.bold(entry.relativePath)}  ${style.dim(entry.command)}  ${style.green(`+${stats.added ?? 0}`)} ${style.red(`-${stats.removed ?? 0}`)}${entry.note ? `  ${entry.note}` : ''}`,
      );
    }

    return EXIT.OK;
  }

  if (!id) {
    throw new EditError(`You must inform the id of the entry to ${action}.`);
  }

  const entry = entries.find((candidate) => candidate.id === id || candidate.id.startsWith(id));
  if (!entry) throw new EditError(`History entry not found: ${id}`);

  if (action === 'show') {
    console.log(context.json ? JSON.stringify(entry, null, 2) : entry.diff || entry.summary);
    return EXIT.OK;
  }

  if (action === 'diff') {
    console.log(entry.diff);
    return EXIT.OK;
  }

  throw new EditError(`Unknown history action: ${action}. Use list, show or diff.`);
}

/**
 * Runs the configured validator against a file that was just written.
 *
 * The command comes from `--validate`, then from the `validate` key of a
 * `.tiny-edit.json` next to the file. `--no-validate` skips it entirely, which
 * is what a caller that already validated the whole tree wants.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} file - Path of the file being processed.
 * @returns {string | null} The failure message, or `null` when the file is valid.
 */
function validate(context, file) {
  if (has(context.args, '--no-validate')) return null;

  const template = value(context.args, '--validate') ?? configFor(context, file).validate;
  if (!template) return null;

  const timeout = Number(
    value(context.args, '--validate-timeout') ?? configFor(context, file).validateTimeout,
  );
  const result = runValidator(template, resolve(file), {
    timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : undefined,
  });

  if (result.ok) return null;

  return `${formatFailure(result)}\n\nThe change was rolled back.`;
}

/* -------------------------------------------------------------------------- */
/* Read only commands                                                         */
/* -------------------------------------------------------------------------- */

/**
 * `view <file>` — prints the file with line numbers.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function viewCommand(context) {
  const { file, source } = readTarget(context);
  const lines = splitLines(source);
  const range = value(context.args, '--range') ?? value(context.args, '--lines');
  const [from, to] = range ? rangeBounds(range, lines.length) : [1, lines.length];
  const width = String(to).length;
  const output = [];

  for (let line = from; line <= to; line += 1) {
    output.push(`${String(line).padStart(width)} | ${lines[line - 1] ?? ''}`);
  }

  if (context.json) {
    console.log(JSON.stringify({ file, from, to, total: lines.length, lines: output }, null, 2));
    return EXIT.OK;
  }

  if (output.length > 0) console.log(output.join('\n'));
  return EXIT.OK;
}

/**
 * `read <file>` — prints the raw content.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function readCommand(context) {
  const { source } = readTarget(context);
  const range = value(context.args, '--range') ?? value(context.args, '--lines');

  if (!range) {
    process.stdout.write(source);
    return EXIT.OK;
  }

  const lines = splitLines(source);
  const [from, to] = rangeBounds(range, lines.length);
  const slice = lines.slice(from - 1, to);

  process.stdout.write(slice.length > 0 ? `${slice.join('\n')}\n` : '');
  return EXIT.OK;
}

/**
 * `info <file>` — prints statistics about the file.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function infoCommand(context) {
  const [file] = context.args.positional;
  if (!file) throw new EditError('You must inform a file.');
  // Reading the contents can itself update atime.
  const stats = statSync(resolve(file));
  const { source } = readTarget(context);
  const permissions = [...'rwxrwxrwx']
    .map((letter, index) => {
      const enabled = stats.mode & (0o400 >> index);
      if (index % 3 === 2 && stats.mode & (0o4000 >> Math.floor(index / 3))) {
        const special = index === 8 ? 't' : 's';
        return enabled ? special : special.toUpperCase();
      }
      return enabled ? letter : '-';
    })
    .join('');
  const owner =
    process.platform === 'win32'
      ? null
      : spawnSync('id', ['-nu', String(stats.uid)], { encoding: 'utf8', timeout: 2000 });
  const info = {
    file: resolve(file),
    bytes: stats.size,
    lines: countLines(source),
    characters: source.length,
    eol: source.includes('\r\n') ? 'CRLF' : 'LF',
    trailingNewline: /\n$/.test(source),
    mode: (stats.mode & 0o7777).toString(8).padStart(4, '0'),
    permissions,
    uid: stats.uid,
    gid: stats.gid,
    owner: owner?.status === 0 ? owner.stdout.trim() : null,
    created: stats.birthtime.toISOString(),
    accessed: stats.atime.toISOString(),
    changed: stats.ctime.toISOString(),
    modified: stats.mtime.toISOString(),
  };

  if (context.json) {
    console.log(JSON.stringify(info, null, 2));
    return EXIT.OK;
  }

  const { style } = context;
  console.log(style.heading('tiny-edit', info.file));
  console.log(style.divider());
  console.log(`  ${style.cyan('bytes')}       ${info.bytes}`);
  console.log(`  ${style.cyan('lines')}       ${info.lines}`);
  console.log(`  ${style.cyan('characters')}  ${info.characters}`);
  console.log(`  ${style.cyan('eol')}         ${info.eol}`);
  console.log(`  ${style.cyan('newline')}     ${info.trailingNewline ? 'yes' : 'no'}`);
  console.log(`  ${style.cyan('mode')}        ${info.mode}`);
  console.log(`  ${style.cyan('permissions')} ${info.permissions}`);
  console.log(
    `  ${style.cyan('owner')}       ${info.owner ?? 'unknown'} (uid ${info.uid}, gid ${info.gid})`,
  );
  console.log(`  ${style.cyan('created')}     ${info.created}`);
  console.log(`  ${style.cyan('accessed')}    ${info.accessed}`);
  console.log(`  ${style.cyan('changed')}     ${info.changed}`);
  console.log(`  ${style.cyan('modified')}    ${info.modified}`);

  return EXIT.OK;
}

/**
 * `diff <file> [other]` — prints a unified diff.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function diffCommand(context) {
  const [first, second] = context.args.positional;
  if (!first) throw new EditError('You must inform a file.');

  const before = readSource(first);
  const after = second ? readSource(second) : readContent(context);
  const diff = unifiedDiff(before, after, {
    from: first,
    to: second ?? `${first} (new)`,
    context: parseContext(value(context.args, '--context'), DEFAULT_CONTEXT),
  });

  if (!diff) {
    if (!context.quiet) console.log(context.style.status('success', 'Files are identical.'));
    return EXIT.OK;
  }

  console.log(diff);
  return EXIT.DIFFERENT;
}

/**
 * `hash <file...>` — prints the checksum of every file.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function hashCommand(context) {
  const algorithm = value(context.args, '--algorithm') ?? 'sha256';
  const requested = context.args.positional.filter((entry) => !entry.startsWith('-'));

  // `collectFiles` falls back to walking the whole working directory when it
  // gets no path, so `hash` with no argument used to checksum the entire tree
  // instead of failing. The explicit check keeps the command honest.
  if (requested.length === 0) throw new EditError('You must inform at least one file.');

  const files = collectFiles(context);

  if (files.length === 0) throw new EditError('You must inform at least one file.');

  const results = files.map((file) => ({
    file,
    hash: createHash(algorithm).update(readFileSync(file)).digest('hex'),
  }));

  if (context.json) {
    console.log(JSON.stringify({ algorithm, files: results }, null, 2));
    return EXIT.OK;
  }

  for (const entry of results) console.log(`${entry.hash}  ${entry.file}`);
  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* Single file edits                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Reads an existing file using `--encoding`, or returns `''` when missing.
 *
 * @param {string} file - Path of the file being processed.
 * @param {string | undefined} encoding - Character encoding for the file contents.
 * @returns {string} - Decoded file contents or `''` when missing.
 */
function readExisting(file, encoding) {
  const absolute = resolve(file);
  if (!existsSync(absolute)) return '';
  return readFileSync(absolute, { encoding: normalizeEncoding(encoding) });
}

/**
 * `write <file>` — writes the file, creating it when needed.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function writeCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  const exists = existsSync(absolute);

  if (exists && has(context.args, '--no-clobber')) {
    throw new EditError(`File already exists: ${file} (--no-clobber).`);
  }

  const before = readExisting(file, value(context.args, '--encoding'));
  return commit(context, file, before, readContent(context), exists ? 'overwritten' : 'created', {
    create: !exists,
  });
}

/**
 * `create <file>` — creates a new file, refusing to overwrite.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function createCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  const exists = existsSync(absolute);

  if (exists && !has(context.args, '--force')) {
    throw new EditError(`File already exists: ${file} (use --force to overwrite).`);
  }

  const before = readExisting(file, value(context.args, '--encoding'));
  return commit(context, file, before, readContent(context), exists ? 'overwritten' : 'created', {
    create: !exists,
  });
}

/**
 * `append <file>` — appends to a file, creating it if needed.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function appendCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const before = readExisting(file, value(context.args, '--encoding'));
  const content = readContent(context);
  const separator = before !== '' && !before.endsWith('\n') ? detectEol(before) : '';

  return commit(context, file, before, `${before}${separator}${content}`, 'appended');
}

/**
 * `prepend <file>` — inserts content at the top of a file.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function prependCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const before = readExisting(file, value(context.args, '--encoding'));
  const content = readContent(context);
  const separator = content !== '' && !content.endsWith('\n') ? detectEol(before) : '';

  return commit(context, file, before, `${content}${separator}${before}`, 'prepended');
}

/**
 * `replace <file> --pattern <p> --replacement <r>`
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function replaceCommand(context) {
  const { file, source } = readTarget(context);
  const pattern = value(context.args, '--pattern') ?? value(context.args, '--find');
  if (!pattern) throw new EditError('You must inform --pattern.');

  const replacement = unescape(
    value(context.args, '--replacement') ?? value(context.args, '--replace') ?? '',
  );
  const count = value(context.args, '--count');
  const expect = parseExpect(value(context.args, '--expect'));

  // `--first` stops after the first match, `--all` (the default) replaces every
  // one of them. `--regex` is accepted for symmetry with `--literal`.
  const limit = has(context.args, '--first') ? 1 : parseCount(count);

  const result = replaceOp(source, pattern, replacement, {
    flags: value(context.args, '--flags'),
    literal: has(context.args, '--literal'),
    count: limit,
    expect,
  });

  // `--expect 0` means "this pattern must not match": zero replacements is the
  // expected outcome, not a failure, so the "pattern not found" guard is
  // skipped. Any other count already threw inside `replace`.
  const expectedZero = expect === 0;

  if (result.replacements === 0 && !expectedZero && !has(context.args, '--allow-empty')) {
    throw new EditError(`Pattern not found: ${pattern}`);
  }

  return commit(context, file, source, result.source, `${result.replacements} replacement(s)`);
}

/**
 * `insert <file> --line <n> --content <text>`
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function insertCommand(context) {
  const { file, source } = readTarget(context);
  const line = Number(value(context.args, '--line') ?? 1);
  const content = readContent(context);

  const result = insertOp(source, {
    line,
    content,
    position: has(context.args, '--before') ? 'before' : 'after',
  });

  return commit(context, file, source, result.source, `inserted at line ${result.line}`);
}

/**
 * `delete <file> (--lines 1,2 | --range 1:5 | --matching <re>)`
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function deleteCommand(context) {
  const { file, source } = readTarget(context);
  const matching = value(context.args, '--matching') ?? value(context.args, '--find');

  if (matching) {
    const result = removeMatchingLines(source, {
      pattern: matching,
      flags: value(context.args, '--flags'),
      literal: has(context.args, '--literal'),
      invert: has(context.args, '--invert'),
    });

    return commit(context, file, source, result.source, `${result.removed} line(s) removed`);
  }

  const lines = collectLines(context, source);
  const result = removeLines(source, { lines });

  return commit(context, file, source, result.source, `${result.removed} line(s) removed`);
}

/**
 * `replace-block <file> --range 1:5 --content <text>`
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function replaceBlockCommand(context) {
  const { file, source } = readTarget(context);
  const range = value(context.args, '--range') ?? value(context.args, '--lines');
  if (!range) throw new EditError('You must inform --range.');

  const result = replaceBlock(source, { range, content: readContent(context) });

  return commit(context, file, source, result.source, `replaced lines ${result.from}-${result.to}`);
}

/**
 * `patch <file> --patch <file.diff>` — applies a unified diff.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function patchCommand(context) {
  const { file, source } = readTarget(context);
  const patchFile = value(context.args, '--patch') ?? value(context.args, '--from');
  if (!patchFile) throw new EditError('You must inform --patch <file.diff>.');

  const diff =
    patchFile === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(patchFile), 'utf8');
  const result = applyPatch(source, diff);

  return commit(context, file, source, result.source, `${result.applied} hunk(s) applied`);
}

/**
 * `transform <file> --op <name>` — applies named transforms.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function transformCommand(context) {
  const { file, source } = readTarget(context);
  const operations = values(context.args, '--op');

  if (operations.length === 0) throw new EditError('You must inform at least one --op.');

  let output = source;
  for (const operation of operations) {
    // `--op '{"op":...}'` keeps working: a JSON object is a legacy operation.
    output = operation.trimStart().startsWith('{')
      ? applyOperations(output, [JSON.parse(operation)]).source
      : applyTransform(output, operation);
  }

  return commit(context, file, source, output, `${operations.length} transform(s)`);
}

/**
 * `apply <file> --ops <file.json>` — applies a JSON list of operations.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function applyCommand(context) {
  const { file, source } = readTarget(context);
  const opsFile = value(context.args, '--ops') ?? context.args.positional[1];
  if (!opsFile) throw new EditError('You must inform --ops <file.json>.');

  const operations = JSON.parse(readFileSync(resolve(opsFile), 'utf8'));
  if (!Array.isArray(operations)) throw new EditError('--ops must contain a JSON array.');

  const result = applyOperations(source, operations);

  return commit(context, file, source, result.source, `${result.applied} operation(s)`);
}

/**
 * `bulk <plan.json>` — applies a multi file plan, all or nothing.
 *
 * The plan is a list of `{ file, content }` or `{ file, edits: [...] }`. Every
 * file is read and every edit is applied in memory first; the disk is only
 * touched once the whole plan succeeded, which is what makes it atomic.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function bulkCommand(context) {
  const planFile = context.args.positional[0] ?? value(context.args, '--plan');
  if (!planFile) throw new EditError('You must inform a plan file.');

  const plan = JSON.parse(readFileSync(resolve(planFile), 'utf8'));
  const entries = Array.isArray(plan) ? plan : plan.files;

  if (!Array.isArray(entries)) {
    throw new EditError('The plan must be an array or an object with a "files" array.');
  }

  const dryRun = has(context.args, '--dry-run');
  const check = has(context.args, '--check');
  const encoding = value(context.args, '--encoding');
  const { style } = context;
  /**
   * Group bulk edits by absolute path.
   * @type {Map<string, { file: string, absolute: string, existed: boolean, before: string, after: string }>} - Original and proposed contents for each file.
   */
  const byPath = new Map();

  // Phase 1: compute everything. A single failure aborts before any write.
  for (const entry of entries) {
    if (!entry || typeof entry.file !== 'string') {
      throw new EditError('Every plan entry needs a "file".');
    }

    const absolute = guard(context, entry.file)(entry.file);
    const previous = byPath.get(absolute);
    const existed = previous ? previous.existed : existsSync(absolute);
    const before = previous ? previous.before : readExisting(entry.file, encoding);
    const base = previous ? previous.after : before;
    const after = Array.isArray(entry.edits)
      ? applyOperations(base, entry.edits).source
      : String(entry.content ?? '');

    byPath.set(absolute, { file: entry.file, absolute, existed, before, after });
  }

  const pending = [...byPath.values()].map((entry) => ({
    ...entry,
    after: postProcess(entry.after, context, entry.absolute),
  }));

  // Phase 2: write. Reached only when every entry was computed.
  let changed = 0;
  const written = [];
  for (const entry of pending) {
    const isChanged = !entry.existed || entry.before !== entry.after;
    if (!isChanged) continue;
    changed += 1;

    if (!dryRun && !check) {
      writeFileAtomic(entry.absolute, entry.after, {
        backup: backupOption(context),
        encoding,
        createDirs: true,
      });
      written.push(entry);
    }

    if (!context.quiet && !context.json) {
      const verb = check ? 'would change' : dryRun ? 'would update' : 'updated';
      console.log(style.status(dryRun || check ? 'warning' : 'success', `${verb} ${entry.file}`));
    }
  }

  if (!dryRun && !check && written.length > 0) {
    for (const entry of written) {
      const failure = validate(context, entry.absolute);
      if (failure) {
        for (const rollback of written) {
          if (rollback.existed) {
            writeFileAtomic(rollback.absolute, rollback.before, { encoding });
          } else {
            rmSync(rollback.absolute, { force: true });
          }
        }
        throw new EditError(failure);
      }
    }

    for (const entry of written) {
      recordHistory(context, entry.absolute, entry.before, entry.after, 'bulk');
    }
  }

  if (context.json) {
    console.log(JSON.stringify({ files: pending.length, changed, dryRun, check }, null, 2));
  } else if (!context.quiet) {
    console.log(
      style.status(
        'success',
        `${changed} of ${pending.length} file(s) ${dryRun || check ? 'would change' : 'changed'}.`,
      ),
    );
  }

  if (check) return changed > 0 ? EXIT.DIFFERENT : EXIT.OK;

  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* Multi file commands                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `search <path...> --pattern <p>` — grep like search.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function searchCommand(context) {
  const pattern =
    value(context.args, '--pattern') ??
    value(context.args, '--find') ??
    context.args.positional.shift();
  if (!pattern) throw new EditError('You must inform --pattern.');

  // `--glob` is sugar for a positional filter, so `search --glob '*.js'` and
  // `search '*.js'` reach `collectFiles` the same way.
  for (const glob of values(context.args, '--glob')) context.args.positional.push(glob);

  const ignoreCase = has(context.args, '--ignore-case') || !has(context.args, '--no-ignore-case');
  const regexp = buildRegExp(pattern, {
    flags: `${value(context.args, '--flags') ?? ''}${ignoreCase ? 'i' : ''}`,
    literal: has(context.args, '--literal'),
  });

  const context_ = parseContext(value(context.args, '--context'), 0);
  const files = collectFiles(context);
  const matches = [];
  /**
   * Reuse file contents when printing search context.
   * @type {Map<string, string[]>} - Lines indexed by file path.
   */
  const cache = new Map();

  for (const file of files) {
    const lines = splitLines(readFileSync(file, 'utf8'));
    cache.set(file, lines);

    lines.forEach((line, index) => {
      if (new RegExp(regexp.source, regexp.flags).test(line)) {
        matches.push({ file, line: index + 1, text: line });
      }
    });
  }

  if (has(context.args, '--files-with-matches')) {
    const unique = [...new Set(matches.map((match) => match.file))];
    if (context.json) console.log(JSON.stringify({ pattern, files: unique }, null, 2));
    else for (const file of unique) console.log(file);
    return unique.length > 0 ? EXIT.OK : EXIT.DIFFERENT;
  }

  if (context.json) {
    console.log(JSON.stringify({ pattern, matches }, null, 2));
    return matches.length > 0 ? EXIT.OK : EXIT.DIFFERENT;
  }

  const { style } = context;
  // A line can be the trailing context of one match and the leading context of
  // the next one, so the highest line already printed per file is tracked and
  // never printed twice.
  const lastPrinted = new Map();
  const printContext = (file, lines, lineNumber) => {
    if ((lastPrinted.get(file) ?? 0) >= lineNumber) return;
    lastPrinted.set(file, lineNumber);
    console.log(style.dim(`${file}-${lineNumber}- ${lines[lineNumber - 1]}`));
  };

  for (const match of matches) {
    const lines = cache.get(match.file) ?? [];

    if (context_ > 0) {
      const from = Math.max(0, match.line - 1 - context_);
      for (let index = from; index < match.line - 1; index += 1) {
        printContext(match.file, lines, index + 1);
      }
    }

    console.log(
      `${style.cyan(`${match.file}:${match.line}`)}:${style.dim('|')} ${match.text.trim()}`,
    );
    lastPrinted.set(match.file, match.line);

    if (context_ > 0) {
      const to = Math.min(lines.length, match.line + context_);
      for (let index = match.line; index < to; index += 1) {
        printContext(match.file, lines, index + 1);
      }
    }
  }

  if (!context.quiet) {
    const total = new Set(matches.map((match) => match.file)).size;
    console.error(style.dim(`\n${matches.length} match(es) in ${total} file(s).`));
  }

  return matches.length > 0 ? EXIT.OK : EXIT.DIFFERENT;
}

/**
 * `replace-all <path...> --pattern <p> --replacement <r>`
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function replaceAllCommand(context) {
  // `replace-many <pattern> <replacement> <files...>` is the positional form of
  // `replace-all --pattern <p> --replacement <r> <files...>`.
  const positional = context.args.positional;
  // The positional form is `replace-all <pattern> <replacement> <files...>`.
  // It only applies when the pattern was NOT already given by a flag: with
  // `--find foo --replacement bar a.txt b.txt` the two positionals are the
  // files to edit, and treating them as pattern/replacement used to drop them
  // and rewrite every file of the tree.
  const positionalForm =
    !value(context.args, '--pattern') && !value(context.args, '--find') && positional.length >= 2;

  const pattern =
    value(context.args, '--pattern') ?? value(context.args, '--find') ?? positional[0];
  if (!pattern) throw new EditError('You must inform --pattern.');

  const replacement = unescape(
    value(context.args, '--replacement') ??
      value(context.args, '--replace') ??
      (positionalForm ? positional[1] : '') ??
      '',
  );

  if (positionalForm) context.args.positional = positional.slice(2);
  for (const glob of values(context.args, '--glob')) context.args.positional.push(glob);

  const files = collectFiles(context);
  const dryRun = has(context.args, '--dry-run');
  const check = has(context.args, '--check');
  const encoding = value(context.args, '--encoding');
  const showDiff = has(context.args, '--diff') && !context.json;
  const { style } = context;
  let touched = 0;
  let total = 0;

  /**
   * Stage replacements before writing files.
   * @type {Array<{ file: string, before: string, after: string, replacements: number }>} - Changed files with replacement counts and both versions.
   */
  const pending = [];
  for (const file of files) {
    const source = readFileSync(file, { encoding: normalizeEncoding(encoding) });
    const result = replaceOp(source, pattern, replacement, {
      flags: value(context.args, '--flags'),
      literal: has(context.args, '--literal'),
    });

    if (result.replacements === 0) continue;

    guard(context, file)(file);
    pending.push({
      file,
      before: source,
      after: postProcess(result.source, context, file),
      replacements: result.replacements,
    });
  }

  for (const item of pending) {
    touched += 1;
    total += item.replacements;

    if (showDiff) {
      console.log(unifiedDiff(item.before, item.after, { from: item.file, to: item.file }));
    }

    if (!dryRun && !check) {
      writeFileAtomic(item.file, item.after, {
        backup: backupOption(context),
        encoding,
      });

      const failure = validate(context, item.file);
      if (failure) {
        writeFileAtomic(item.file, item.before, { encoding });
        throw new EditError(failure);
      }

      recordHistory(
        context,
        item.file,
        item.before,
        item.after,
        `${item.replacements} replacement(s)`,
      );
    }

    if (!context.quiet && !context.json) {
      const verb = check ? 'would change' : dryRun ? 'would update' : 'updated';
      console.log(
        `${style.status(dryRun || check ? 'warning' : 'success', verb)} ${style.bold(item.file)} ${style.dim(`(${item.replacements})`)}`,
      );
    }
  }

  if (context.json) {
    console.log(JSON.stringify({ files: touched, replacements: total, dryRun, check }, null, 2));
  } else if (!context.quiet) {
    console.log(
      style.status(
        total > 0 ? 'success' : 'info',
        `${total} replacement(s) in ${touched} file(s)${dryRun || check ? ' (no write)' : ''}.`,
      ),
    );
  }

  if (check) return touched > 0 ? EXIT.DIFFERENT : EXIT.OK;
  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* File operations                                                           */
/* -------------------------------------------------------------------------- */

/**
 * `copy <source...> <target>` — copies files, creating the folders.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function copyCommand(context) {
  const [source, target] = context.args.positional;
  if (!source || !target) throw new EditError('You must inform a source and a target.');
  if (!existsSync(resolve(source))) throw new EditError(`File not found: ${source}`);

  guard(context, target)(target);

  if (has(context.args, '--no-clobber') && existsSync(target)) {
    throw new EditError(`File already exists: ${target} (--no-clobber).`);
  }

  if (has(context.args, '--dry-run')) {
    if (context.json) console.log(JSON.stringify({ source, target, copied: false, dryRun: true }));
    else console.log(context.style.status('warning', `Would copy ${source} -> ${target}`));
    return EXIT.OK;
  }

  // `copyFileSync` keeps the bytes intact, which a utf8 round trip does not.
  mkdirSync(dirname(resolve(target)), { recursive: true });
  copyFileSync(resolve(source), resolve(target));

  if (context.json) {
    console.log(JSON.stringify({ source, target, copied: true }));
  } else if (!context.quiet) {
    console.log(context.style.status('success', `Copied ${source} -> ${target}`));
  }

  return EXIT.OK;
}

/**
 * `move <source> <target>` — moves a file, creating the folders.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function moveCommand(context) {
  const [source, target] = context.args.positional;
  if (!source || !target) throw new EditError('You must inform a source and a target.');
  if (!existsSync(resolve(source))) throw new EditError(`File not found: ${source}`);

  guard(context, source)(source);
  guard(context, target)(target);

  if (has(context.args, '--no-clobber') && existsSync(target)) {
    throw new EditError(`File already exists: ${target} (--no-clobber).`);
  }

  if (has(context.args, '--dry-run')) {
    if (context.json) console.log(JSON.stringify({ source, target, moved: false, dryRun: true }));
    else console.log(context.style.status('warning', `Would move ${source} -> ${target}`));
    return EXIT.OK;
  }

  const from = resolve(source);
  const to = resolve(target);

  mkdirSync(dirname(to), { recursive: true });

  try {
    renameSync(from, to);
  } catch {
    // `rename` fails across devices, so fall back to copy + unlink.
    copyFileSync(from, to);
    rmSync(from, { force: true });
  }

  if (context.json) {
    console.log(JSON.stringify({ source, target, moved: true }));
  } else if (!context.quiet) {
    console.log(context.style.status('success', `Moved ${source} -> ${target}`));
  }

  return EXIT.OK;
}

/**
 * `true` when the path exists on disk, including broken symlinks.
 *
 * @param {string} target - Target for `pathExists`.
 * @returns {boolean} - `true` when the path exists on disk, including broken symlinks.
 */
function pathExists(target) {
  try {
    lstatSync(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * `remove <path...>` — removes files and folders.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function removeCommand(context) {
  const targets = context.args.positional.filter((entry) => !entry.startsWith('-'));
  if (targets.length === 0) throw new EditError('You must inform at least one path.');

  const results = [];
  for (const target of targets) {
    guard(context, target)(target);

    const absolute = resolve(target);
    if (!pathExists(absolute)) throw new EditError(`File not found: ${target}`);

    if (has(context.args, '--dry-run')) {
      if (context.json) results.push({ path: target, removed: false, dryRun: true });
      else console.log(context.style.status('warning', `Would remove ${target}`));
      continue;
    }

    try {
      rmSync(absolute, { recursive: has(context.args, '--recursive'), force: true });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const hint = has(context.args, '--recursive') ? '' : ' Pass --recursive to remove a folder.';
      throw new EditError(`Could not remove ${target}: ${reason}.${hint}`);
    }

    if (context.json) results.push({ path: target, removed: true });
    else if (!context.quiet) console.log(context.style.status('success', `Removed ${target}`));
  }

  if (context.json) {
    console.log(JSON.stringify(results.length === 1 ? results[0] : results));
  }

  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Expands `--lines`/`--range` into a sorted list of 1-based lines.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @param {string} source - Source text to inspect.
 * @returns {number[]} - Line numbers matching the selection.
 */
function collectLines(context, source) {
  const total = splitLines(source).length;
  const list = values(context.args, '--lines').flatMap((entry) => entry.split(','));
  const range = value(context.args, '--range');
  const lines = new Set();

  // A range is clamped to the file (`1:999` on a 3 line file is `1:3`), while
  // an explicit line number past the end is a usage error: the caller asked for
  // a line that does not exist, so silently doing nothing would hide a typo.
  const addRange = (parsed) => {
    const end = parsed.end === null ? total : Math.min(parsed.end, total);
    for (let line = parsed.start; line <= end; line += 1) lines.add(line);
  };

  for (const entry of list) {
    // `--lines 1,2`, `--lines 1:2` and `--lines 1-2` are all accepted.
    if (/:|\.\.|\+|\d-/.test(entry)) {
      addRange(parseRange(entry));
      continue;
    }

    const parsed = Number(entry);
    if (!Number.isInteger(parsed) || parsed < 1) throw new EditError(`Invalid line: ${entry}`);
    if (parsed > total) {
      throw new EditError(`Line ${parsed} is out of range (file has ${total} line(s)).`);
    }
    lines.add(parsed);
  }

  if (range) addRange(parseRange(range));

  if (lines.size === 0) {
    if (list.length > 0 || range) {
      throw new EditError(`Line range is out of range (file has ${total} line(s)).`);
    }

    throw new EditError('You must inform --lines or --range.');
  }

  return [...lines].sort((a, b) => a - b);
}

/**
 * Resolves the files matched by the positional globs.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {string[]} - Paths of the discovered files.
 */
function collectFiles(context) {
  const patterns = context.args.positional.filter((entry) => !entry.startsWith('-'));
  const files = new Set();

  // A pattern with a wildcard is a filter, anything else is a path that the
  // user pointed at. Keeping the two apart is what makes `tiny-edit search src`
  // and `tiny-edit search 'src/**/*.js'` both do the obvious thing.
  const globPatterns = patterns.filter((entry) => /[*?]/.test(entry));
  const pathGlobs = globPatterns
    .filter((entry) => entry.replace(/\\/g, '/').includes('/'))
    .map(globToRegExp);
  const nameGlobs = globPatterns
    .filter((entry) => !entry.replace(/\\/g, '/').includes('/'))
    .map(globToRegExp);
  const roots = patterns.filter((entry) => !/[*?]/.test(entry));

  const ignore = resolveIgnore(context);

  for (const root of roots) {
    const absolute = resolve(root);
    if (!existsSync(absolute)) continue;

    if (statSync(absolute).isFile()) {
      files.add(absolute);
      continue;
    }

    for (const file of walk(absolute, ignore)) files.add(file);
  }

  // A glob with no explicit root is resolved from the current folder, so
  // `tiny-edit search 'src/**/*.js'` and `tiny-edit search src` agree.
  if (roots.length === 0) {
    for (const file of walk(resolve('.'), ignore)) files.add(file);
  }

  return [...files].filter((file) => {
    if (globPatterns.length === 0) return true;
    const rel = relative(process.cwd(), file).split('\\').join('/');
    return (
      (pathGlobs.length > 0 && matchesAny(rel, pathGlobs)) ||
      (nameGlobs.length > 0 && matchesAny(basename(file), nameGlobs))
    );
  });
}

/**
 * Resolves the ignore matcher for the current command.
 *
 * `--no-ignore` disables the file entirely, `--ignore-file` points at a custom
 * one, and without either the closest `.gitignore` is used.
 *
 * @param {any} context - Parsed command arguments and execution settings.
 * @returns {(path: string, isDirectory?: boolean) => boolean} - Resolved exclusion rules.
 */
function resolveIgnore(context) {
  if (has(context.args, '--no-ignore')) return () => false;

  try {
    return loadIgnore({
      cwd: process.cwd(),
      file: value(context.args, '--ignore-file'),
    }).matcher;
  } catch (error) {
    throw new EditError(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Recursively lists the files of a folder, skipping `node_modules` and friends.
 *
 * @param {string} dir - Directory to inspect.
 * @param {string[]} [out] - Out used by `walk`.
 * @returns {string[]} - Paths collected during traversal.
 */
function walk(
  dir,
  ignore = /**
   * Allow traversal when no ignore rules apply.
   * @type {(path: string, isDirectory?: boolean) => boolean} - Default matcher that excludes nothing.
   */ (() => false),
  out = [],
) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (ALWAYS_SKIP.has(entry.name)) continue;

    const full = resolve(dir, entry.name);
    const relativePath = relative(process.cwd(), full).split('\\').join('/');

    if (ignore(relativePath, entry.isDirectory())) continue;

    if (entry.isDirectory()) walk(full, ignore, out);
    else if (entry.isFile()) out.push(full);
  }

  return out;
}

/**
 * Resolves the bounds of a `--range` value against the file size.
 *
 * @param {string} range - Range used by `rangeBounds`.
 * @param {number} total - Total used by `rangeBounds`.
 * @returns {[number, number]} - Lower and upper limits of the range.
 */
function rangeBounds(range, total) {
  const parsed = parseRange(range);
  const from = Math.max(1, parsed.start);
  const to = Math.min(total, parsed.end === null ? total : parsed.end);
  return [from, to];
}

/**
 * Prints the help message.
 *
 * @returns {void} - No return value.
 */
function printHelp() {
  console.log(`tiny-edit ${VERSION} — the file editing tool of the tiny-essentials tool belt.

Usage:
  tiny-edit [--prompt] <command> [options]
  Put --prompt first for AI instructions on stderr.

Inspect:
  view <file> [--range 1:20] [--json]     Print the file with line numbers.
  read <file>                             Print the raw content.
  info <file> [--json]                    Show size, permissions, ownership and timestamps.
  diff <file> [other] [--content <t>]     Print a unified diff.
  hash <file...> [--algorithm <name>]     Print the checksum of every file.

Edit one file:
  write <file> [--no-clobber]             Write the file from stdin/--content.
  create <file> --content <t> [--force]   Create a new file. --check previews.
  append <file> --content <t>             Append to a file (creates it).
  prepend <file> --content <t>            Insert at the top of a file.
  replace <file> --pattern <p> --replacement <r> [--literal] [--count <n>] [--expect <n>]
  insert <file> --line <n> --content <t> [--before]
  delete <file> (--lines 1,2 | --range 1:5 | --matching <re>)
  replace-block <file> --range 1:5 --content <t>
  patch <file> --patch <file.diff>        Apply a unified diff.
  transform <file> --op <name>            Apply a named transform.
  apply <file> --ops <file.json>          Apply a JSON list of operations.

Multiple files:
  comments [list|show <id>|add <text>|edit <id> <text>|delete <id>]
  tasks [list|show <id>|create|delete <id>]
  tasks add <id> <text> | tasks edit <id> <item> <text>
  tasks done|undone|remove <id> <item>
  attachments [list|add <file>|link <id>] [--comment <id>|--task <list> [--item <id>]]
  attachments show|unlink|delete <id> | attachments export <id> <file>
  history [list|show|diff] [id] [--history <dir>] [--limit <n>]
  search <glob...> --pattern <p> [--context <n>] [--files-with-matches] [--json]
  replace-all <glob...> --pattern <p> --replacement <r> [--dry-run]
  bulk <plan.json> [--dry-run]            Apply a multi file plan atomically.
  copy <source> <target>                  Copy a file, creating the folders.
  move <source> <target>                  Move a file, creating the folders.
  remove <path...> [--recursive]          Remove files and folders.

Common options:
  --content <text>      New content. Use \\n for a newline.
  --content-file <f>    Read the new content from a file.
  --stdin               Read the new content from stdin.
  --flags <flags>       Extra regular expression flags.
  --literal             Treat the pattern as a literal string.
  --expect <n>          Fail unless the pattern matched exactly n times.
  --encoding <name>     File encoding. Default: utf8.
  --eol <lf|crlf>       Rewrite the end of line.
  --ensure-newline      Ensure the file ends with a newline.
  --root <dir>          Refuse to touch anything outside this folder.
  --allow <glob>        Re-enable a path the sandbox would reject. Repeatable.
  --deny <glob>         Block a path the sandbox would accept. Repeatable.
  --no-sandbox          Disable the sandbox.
  --comments <dir>      Comment folder (default .tiny-edit-comments).
  --tasks <dir>         Task list folder (default .tiny-edit-tasks).
  --attachments <dir>   Attachment folder (default .tiny-edit-attachments).
  --title <title>       Required for tasks create.
  --description <text>  Optional description for tasks create.
  --author <name>       Author for new comments, lists and attachments.
  --env <file>          Use TinyCoder storage for collections and edit history.
  --history <dir>       Append every edit to this folder as JSON (audit log).
  --history-note <t>    Note stored with the history entry.
  --file <path>         history: only entries whose path contains this.
  --since <when>        history: only entries newer than this (1h, 7d, ISO).
  --until <when>        history: only entries older than this.
  --grep <text>         history: only entries whose note/diff contains this.
  --command <name>      history: only entries from this command.
  --content-from <f>    Read the new content from a file (- for stdin).
  --validate <cmd>      Run this command after writing. A non zero exit code
                        rolls the file back. {file} and {dir} are expanded.
  --validate-timeout <ms>  Kill the validator after this long. Default: 120000.
  --prettier            Format proposed text with project Prettier before writing.
  --no-prettier         Skip configured Prettier formatting.
  --no-validate         Skip the validator configured by .tiny-edit.json.
  --ignore-file <path>  Use this file instead of the closest .gitignore.
  --no-ignore           Walk every file, ignoring .gitignore entirely.
  --check               Exit 1 when the file would change. Writes nothing.
  --diff                Print a unified diff of the change.
  --dry-run             Do not write anything.
  --backup [suffix]     Write a backup before editing. Default suffix: .bak
  --json                Print a machine readable report.
  --quiet               Only print errors.
  --no-color            Disable ANSI colors.
  --help, -h            Show this message.
  --version, -v         Show the version.

Exit codes:
  0  success
  1  the files differ (diff, search, --check)
  2  the command could not run
`);
}
