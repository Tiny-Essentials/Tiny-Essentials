#!/usr/bin/env node
/**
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

import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

import { DEFAULT_CONTEXT, EXIT, VERSION } from './constants.mjs';
import { readSource, writeFileAtomic } from './io.mjs';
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
  '--history',
  '--history-note',
  '--limit',
  '--file',
  '--since',
  '--until',
  '--grep',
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
 * @param {string[]} argv
 * @returns {number}
 * @since — v1.30.9
 */
export function run(argv) {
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

  try {
    return dispatch(alias(args.command), context);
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
 * @param {string} command
 * @returns {string}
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
 * @param {string} command
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {(target: string) => string}
 */
function guard(context) {
  const config = configFor(context);
  const sandbox = config.sandbox ?? {};
  const { root } = resolveRoot(
    pick(value(context.args, '--root'), sandbox.root),
    sandbox.root ? configDir(context) : undefined,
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
 * @param {any} context
 * @returns {any}
 */
function configFor(context) {
  if (context.config === undefined) {
    context.config = readConfig(process.cwd())?.config ?? {};
  }

  return context.config;
}

/**
 * Folder the config was read from, used to resolve a relative `sandbox.root`.
 *
 * @param {any} context
 * @returns {string}
 */
function configDir(context) {
  return context.configPath ? dirname(context.configPath) : process.cwd();
}

/**
 * Reads the file informed as the first positional argument.
 *
 * @param {any} context
 * @returns {{ file: string, source: string }}
 */
function readTarget(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  return { file, source: readSource(file, { encoding: value(context.args, '--encoding') }) };
}

/**
 * Reads the new content from `--content`, `--content-file` or stdin.
 *
 * @param {any} context
 * @returns {string}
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
 * @param {string} value
 * @returns {string}
 */
function unescape(value) {
  return value.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\r/g, '\r');
}

/**
 * Applies the post-processing options shared by every write.
 *
 * @param {string} source
 * @param {any} context
 * @returns {string}
 */
function postProcess(source, context) {
  let output = source;
  const eol = value(context.args, '--eol');

  if (eol) {
    const target = eol.toLowerCase() === 'crlf' ? '\r\n' : '\n';
    output = output.replace(/\r\n|\r|\n/g, '\n').replace(/\n/g, target);
  }

  if (has(context.args, '--ensure-newline') && output !== '' && !output.endsWith('\n')) {
    output += '\n';
  }

  return output;
}

/**
 * Writes the result, honouring `--dry-run`, `--check`, `--diff` and `--backup`.
 *
 * @param {any} context
 * @param {string} file
 * @param {string} before
 * @param {string} after
 * @param {string} summary
 * @returns {number}
 */
function commit(context, file, before, after, summary) {
  guard(context)(file);

  const { style, json, quiet } = context;
  const output = postProcess(after, context);
  const changed = before !== output;
  const dryRun = has(context.args, '--dry-run');
  const check = has(context.args, '--check');

  if (has(context.args, '--diff') && changed) {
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
    writeFileAtomic(file, output, {
      backup: has(context.args, '--backup') ? (value(context.args, '--backup') ?? true) : false,
      encoding: value(context.args, '--encoding'),
      createDirs: has(context.args, '--create-dirs'),
    });

    // The validator runs against the file that is already on disk, so a tool
    // that reads the file (tsc, eslint, ...) sees exactly what the user would.
    const failure = validate(context, file);
    if (failure) {
      writeFileAtomic(file, before, { encoding: value(context.args, '--encoding') });
      throw new EditError(failure);
    }
  }

  // The history is written after the file is on disk and after the validator
  // accepted it, so a rolled back edit is never recorded as a change.
  const historyFile = recordHistory(context, file, before, output, summary);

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
 * Appends the edit to the history folder, when `--history` is in use.
 *
 * The history is best effort on purpose: a read only folder must not make an
 * otherwise valid edit fail, so a failure is reported on stderr and the edit is
 * kept.
 *
 * @param {any} context
 * @param {string} file
 * @param {string} before
 * @param {string} after
 * @param {string} summary
 * @returns {string | null} Path of the entry that was written, if any.
 */
function recordHistory(context, file, before, after, summary) {
  const dir = resolveHistoryDir(value(context.args, '--history') ?? configFor(context).history);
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
 * @param {any} context
 * @returns {number}
 */
function historyCommand(context) {
  const dir = resolveHistoryDir(value(context.args, '--history') ?? DEFAULT_HISTORY_DIR);
  const [action = 'list', id] = context.args.positional;
  const { style } = context;
  const limit = Number(value(context.args, '--limit')) || undefined;

  // The filters are what turns the history into a memory: an agent asks for the
  // edits of a file, or of the last hour, instead of reading the whole folder.
  const entries = filterHistory(readHistory(dir), {
    file: value(context.args, '--file'),
    since: value(context.args, '--since'),
    until: value(context.args, '--until'),
    grep: value(context.args, '--grep'),
    command: value(context.args, '--command'),
    limit,
  });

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
        `${style.cyan(entry.timestamp)}  ${style.bold(entry.relativePath)}  ${style.dim(entry.command)}  ${style.green(`+${stats.after?.lines ?? 0}`)} ${style.red(`-${stats.before?.lines ?? 0}`)}${entry.note ? `  ${entry.note}` : ''}`,
      );
    }

    return EXIT.OK;
  }

  const entry = entries.find(
    (candidate) => candidate.id === id || candidate.id.startsWith(id ?? ''),
  );
  if (!entry) throw new EditError(`History entry not found: ${id ?? ''}`);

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
 * @param {any} context
 * @param {string} file
 * @returns {string | null} The failure message, or `null` when the file is valid.
 */
function validate(context, file) {
  if (has(context.args, '--no-validate')) return null;

  const template = value(context.args, '--validate') ?? configFor(context).validate;
  if (!template) return null;

  const timeout = Number(
    value(context.args, '--validate-timeout') ?? configFor(context).validateTimeout,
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
 * @param {any} context
 * @returns {number}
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

  console.log(output.join('\n'));
  return EXIT.OK;
}

/**
 * `read <file>` — prints the raw content.
 *
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
 */
function infoCommand(context) {
  const { file, source } = readTarget(context);
  const stats = statSync(resolve(file));
  const info = {
    file: resolve(file),
    bytes: stats.size,
    lines: countLines(source),
    characters: source.length,
    eol: source.includes('\r\n') ? 'CRLF' : 'LF',
    trailingNewline: /\n$/.test(source),
    mode: `0${(stats.mode & 0o777).toString(8)}`,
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
  console.log(`  ${style.cyan('modified')}    ${info.modified}`);

  return EXIT.OK;
}

/**
 * `diff <file> [other]` — prints a unified diff.
 *
 * @param {any} context
 * @returns {number}
 */
function diffCommand(context) {
  const [first, second] = context.args.positional;
  if (!first) throw new EditError('You must inform a file.');

  const before = readSource(first);
  const after = second ? readSource(second) : readContent(context);
  const diff = unifiedDiff(before, after, {
    from: first,
    to: second ?? `${first} (new)`,
    context: Number(value(context.args, '--context') ?? DEFAULT_CONTEXT),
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
 * @param {any} context
 * @returns {number}
 */
function hashCommand(context) {
  const algorithm = value(context.args, '--algorithm') ?? 'sha256';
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
 * `write <file>` — writes the file, creating it when needed.
 *
 * @param {any} context
 * @returns {number}
 */
function writeCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  const exists = existsSync(absolute);

  if (exists && has(context.args, '--no-clobber')) {
    throw new EditError(`File already exists: ${file} (--no-clobber).`);
  }

  const before = exists ? readFileSync(absolute, 'utf8') : '';
  return commit(context, file, before, readContent(context), exists ? 'overwritten' : 'created');
}

/**
 * `create <file>` — creates a new file, refusing to overwrite.
 *
 * @param {any} context
 * @returns {number}
 */
function createCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  if (existsSync(absolute) && !has(context.args, '--force')) {
    throw new EditError(`File already exists: ${file} (use --force to overwrite).`);
  }

  const content = readContent(context);
  const { style, json } = context;

  if (has(context.args, '--dry-run')) {
    if (json) console.log(JSON.stringify({ file: absolute, created: false, dryRun: true }));
    else console.log(style.status('warning', `Would create ${file}`));
    return EXIT.OK;
  }

  writeFileAtomic(absolute, postProcess(content, context), {
    encoding: value(context.args, '--encoding'),
    createDirs: true,
  });

  if (json) console.log(JSON.stringify({ file: absolute, created: true, bytes: content.length }));
  else if (!context.quiet) console.log(style.status('success', `Created ${style.bold(file)}`));

  return EXIT.OK;
}

/**
 * `append <file>` — appends to a file, creating it if needed.
 *
 * @param {any} context
 * @returns {number}
 */
function appendCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  const before = existsSync(absolute) ? readFileSync(absolute, 'utf8') : '';
  const content = readContent(context);
  const separator = before !== '' && !before.endsWith('\n') ? '\n' : '';

  return commit(context, file, before, `${before}${separator}${content}`, 'appended');
}

/**
 * `prepend <file>` — inserts content at the top of a file.
 *
 * @param {any} context
 * @returns {number}
 */
function prependCommand(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  const absolute = resolve(file);
  const before = existsSync(absolute) ? readFileSync(absolute, 'utf8') : '';
  const content = readContent(context);
  const separator = content !== '' && !content.endsWith('\n') ? '\n' : '';

  return commit(context, file, before, `${content}${separator}${before}`, 'prepended');
}

/**
 * `replace <file> --pattern <p> --replacement <r>`
 *
 * @param {any} context
 * @returns {number}
 */
function replaceCommand(context) {
  const { file, source } = readTarget(context);
  const pattern = value(context.args, '--pattern') ?? value(context.args, '--find');
  if (!pattern) throw new EditError('You must inform --pattern.');

  const replacement = unescape(
    value(context.args, '--replacement') ?? value(context.args, '--replace') ?? '',
  );
  const count = value(context.args, '--count');
  const expect = value(context.args, '--expect');

  // `--first` stops after the first match, `--all` (the default) replaces every
  // one of them. `--regex` is accepted for symmetry with `--literal`.
  const limit = has(context.args, '--first') ? 1 : count === undefined ? undefined : Number(count);

  const result = replaceOp(source, pattern, replacement, {
    flags: value(context.args, '--flags'),
    literal: has(context.args, '--literal'),
    count: limit,
    expect: expect === undefined ? undefined : Number(expect),
  });

  if (result.replacements === 0 && !has(context.args, '--allow-empty')) {
    throw new EditError(`Pattern not found: ${pattern}`);
  }

  return commit(context, file, source, result.source, `${result.replacements} replacement(s)`);
}

/**
 * `insert <file> --line <n> --content <text>`
 *
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
 * @param {any} context
 * @returns {number}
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
  const { style } = context;
  const pending = [];

  // Phase 1: compute everything. A single failure aborts before any write.
  for (const entry of entries) {
    if (!entry || typeof entry.file !== 'string') {
      throw new EditError('Every plan entry needs a "file".');
    }

    const absolute = resolve(entry.file);
    const before = existsSync(absolute) ? readFileSync(absolute, 'utf8') : '';
    const after = Array.isArray(entry.edits)
      ? applyOperations(before, entry.edits).source
      : String(entry.content ?? '');

    pending.push({ file: entry.file, absolute, before, after });
  }

  // Phase 2: write. Reached only when every entry was computed.
  let changed = 0;
  for (const entry of pending) {
    if (entry.before === entry.after) continue;
    changed += 1;

    if (!dryRun) {
      writeFileAtomic(entry.absolute, entry.after, {
        backup: has(context.args, '--backup'),
        createDirs: true,
      });
    }

    if (!context.quiet) {
      const verb = dryRun ? 'would update' : 'updated';
      console.log(style.status(dryRun ? 'warning' : 'success', `${verb} ${entry.file}`));
    }
  }

  if (context.json) {
    console.log(JSON.stringify({ files: pending.length, changed, dryRun }, null, 2));
  } else if (!context.quiet) {
    console.log(
      style.status(
        'success',
        `${changed} of ${pending.length} file(s) ${dryRun ? 'would change' : 'changed'}.`,
      ),
    );
  }

  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* Multi file commands                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `search <path...> --pattern <p>` — grep like search.
 *
 * @param {any} context
 * @returns {number}
 */
function searchCommand(context) {
  const pattern = value(context.args, '--pattern') ?? context.args.positional.shift();
  if (!pattern) throw new EditError('You must inform --pattern.');

  // `--glob` is sugar for a positional filter, so `search --glob '*.js'` and
  // `search '*.js'` reach `collectFiles` the same way.
  for (const glob of values(context.args, '--glob')) context.args.positional.push(glob);

  const ignoreCase = has(context.args, '--ignore-case') || !has(context.args, '--no-ignore-case');
  const regexp = buildRegExp(pattern, {
    flags: `${value(context.args, '--flags') ?? ''}${ignoreCase ? 'i' : ''}`,
    literal: has(context.args, '--literal'),
  });

  const before = Number(value(context.args, '--context') ?? 0);
  const files = collectFiles(context);
  const matches = [];

  for (const file of files) {
    const lines = splitLines(readFileSync(file, 'utf8'));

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
  for (const match of matches) {
    if (before > 0) {
      const lines = splitLines(readFileSync(match.file, 'utf8'));
      const from = Math.max(0, match.line - 1 - before);
      for (let index = from; index < match.line - 1; index += 1) {
        console.log(style.dim(`${match.file}-${index + 1}- ${lines[index]}`));
      }
    }

    console.log(
      `${style.cyan(`${match.file}:${match.line}`)}:${style.dim('|')} ${match.text.trim()}`,
    );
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
 * @param {any} context
 * @returns {number}
 */
function replaceAllCommand(context) {
  // `replace-many <pattern> <replacement> <files...>` is the positional form of
  // `replace-all --pattern <p> --replacement <r> <files...>`.
  const positional = context.args.positional;
  const positionalForm = !value(context.args, '--pattern') && positional.length >= 2;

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

  const files = collectFiles(context);
  const dryRun = has(context.args, '--dry-run');
  const check = has(context.args, '--check');
  const { style } = context;
  let touched = 0;
  let total = 0;

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const result = replaceOp(source, pattern, replacement, {
      flags: value(context.args, '--flags'),
      literal: has(context.args, '--literal'),
    });

    if (result.replacements === 0) continue;

    touched += 1;
    total += result.replacements;

    if (!dryRun && !check) {
      writeFileAtomic(file, result.source, { backup: has(context.args, '--backup') });
    }

    if (!context.quiet) {
      const verb = check ? 'would change' : dryRun ? 'would update' : 'updated';
      console.log(
        `${style.status(dryRun || check ? 'warning' : 'success', verb)} ${style.bold(file)} ${style.dim(`(${result.replacements})`)}`,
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
 * @param {any} context
 * @returns {number}
 */
function copyCommand(context) {
  const [source, target] = context.args.positional;
  if (!source || !target) throw new EditError('You must inform a source and a target.');

  guard(context)(target);

  if (has(context.args, '--no-clobber') && existsSync(target)) {
    throw new EditError(`File already exists: ${target} (--no-clobber).`);
  }

  if (has(context.args, '--dry-run')) {
    console.log(context.style.status('warning', `Would copy ${source} -> ${target}`));
    return EXIT.OK;
  }

  writeFileAtomic(target, readFileSync(resolve(source), 'utf8'), { createDirs: true });
  if (!context.quiet) {
    console.log(context.style.status('success', `Copied ${source} -> ${target}`));
  }

  return EXIT.OK;
}

/**
 * `move <source> <target>` — moves a file, creating the folders.
 *
 * @param {any} context
 * @returns {number}
 */
function moveCommand(context) {
  const [source, target] = context.args.positional;
  if (!source || !target) throw new EditError('You must inform a source and a target.');

  guard(context)(source);
  guard(context)(target);

  if (has(context.args, '--no-clobber') && existsSync(target)) {
    throw new EditError(`File already exists: ${target} (--no-clobber).`);
  }

  if (has(context.args, '--dry-run')) {
    console.log(context.style.status('warning', `Would move ${source} -> ${target}`));
    return EXIT.OK;
  }

  writeFileAtomic(target, readFileSync(resolve(source), 'utf8'), { createDirs: true });
  rmSync(resolve(source), { force: true });

  if (!context.quiet) {
    console.log(context.style.status('success', `Moved ${source} -> ${target}`));
  }

  return EXIT.OK;
}

/**
 * `remove <path...>` — removes files and folders.
 *
 * @param {any} context
 * @returns {number}
 */
function removeCommand(context) {
  const targets = context.args.positional.filter((entry) => !entry.startsWith('-'));
  if (targets.length === 0) throw new EditError('You must inform at least one path.');

  for (const target of targets) {
    guard(context)(target);

    const absolute = resolve(target);
    if (!existsSync(absolute)) throw new EditError(`File not found: ${target}`);

    if (has(context.args, '--dry-run')) {
      console.log(context.style.status('warning', `Would remove ${target}`));
      continue;
    }

    rmSync(absolute, { recursive: has(context.args, '--recursive'), force: true });
    if (!context.quiet) console.log(context.style.status('success', `Removed ${target}`));
  }

  return EXIT.OK;
}

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Expands `--lines`/`--range` into a sorted list of 1-based lines.
 *
 * @param {any} context
 * @param {string} source
 * @returns {number[]}
 */
function collectLines(context, source) {
  const total = splitLines(source).length;
  const list = values(context.args, '--lines').flatMap((entry) => entry.split(','));
  const range = value(context.args, '--range');
  const lines = new Set();

  for (const entry of list) {
    // `--lines 1,2` and `--lines 1:2` are both accepted.
    if (entry.includes(':')) {
      const parsed = parseRange(entry);
      const end = parsed.end === null ? total : parsed.end;
      for (let line = parsed.start; line <= end; line += 1) lines.add(line);
      continue;
    }

    const parsed = Number(entry);
    if (!Number.isInteger(parsed) || parsed < 1) throw new EditError(`Invalid line: ${entry}`);
    lines.add(parsed);
  }

  if (range) {
    const parsed = parseRange(range);
    const end = parsed.end === null ? total : parsed.end;
    for (let line = parsed.start; line <= end; line += 1) lines.add(line);
  }

  if (lines.size === 0) throw new EditError('You must inform --lines or --range.');

  return [...lines].sort((a, b) => a - b);
}

/**
 * Resolves the files matched by the positional globs.
 *
 * @param {any} context
 * @returns {string[]}
 */
function collectFiles(context) {
  const patterns = context.args.positional.filter((entry) => !entry.startsWith('-'));
  const files = new Set();

  // A pattern with a wildcard is a filter, anything else is a path that the
  // user pointed at. Keeping the two apart is what makes `tiny-edit search src`
  // and `tiny-edit search 'src/**/*.js'` both do the obvious thing.
  const globs = patterns.filter((entry) => /[*?]/.test(entry)).map(globToRegExp);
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

  return [...files].filter((file) =>
    matchesAny(relative(process.cwd(), file).split('\\').join('/'), globs),
  );
}

/**
 * Resolves the ignore matcher for the current command.
 *
 * `--no-ignore` disables the file entirely, `--ignore-file` points at a custom
 * one, and without either the closest `.gitignore` is used.
 *
 * @param {any} context
 * @returns {(path: string, isDirectory?: boolean) => boolean}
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
 * @param {string} dir
 * @param {string[]} [out]
 * @returns {string[]}
 */
function walk(
  dir,
  ignore = /** @type {(path: string, isDirectory?: boolean) => boolean} */ (() => false),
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
 * @param {string} range
 * @param {number} total
 * @returns {[number, number]}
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
 * @returns {void}
 */
function printHelp() {
  console.log(`tiny-edit ${VERSION} — the file editing tool of the tiny-essentials tool belt.

Usage:
  tiny-edit <command> [options]

Inspect:
  view <file> [--range 1:20] [--json]     Print the file with line numbers.
  read <file>                             Print the raw content.
  info <file> [--json]                    Print statistics about the file.
  diff <file> [other] [--content <t>]     Print a unified diff.
  hash <file...> [--algorithm <name>]     Print the checksum of every file.

Edit one file:
  write <file> [--no-clobber]             Write the file from stdin/--content.
  create <file> --content <t> [--force]   Create a new file.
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
