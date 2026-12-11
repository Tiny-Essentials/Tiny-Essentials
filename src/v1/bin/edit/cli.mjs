#!/usr/bin/env node
/**
 * @fileoverview Implementation of the `tiny-edit` commands.
 *
 * The module is a thin layer on top of `ops.mjs`: it parses the arguments,
 * reads the input, calls the pure operation and writes the result. Keeping the
 * commands dumb is what makes `apply` (many operations, one write) and
 * `replace-all` (many files, one report) trivial to express.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';

import { DEFAULT_CONTEXT, EXIT, VERSION } from './constants.mjs';
import { readSource, writeFileAtomic } from './io.mjs';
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
];

/** Folders that `search` and `replace-all` never enter. */
const SKIP_DIRECTORIES = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.cache',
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
    args = parseArgs(argv, { booleanFlags: BOOLEAN_FLAGS });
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
    return dispatch(args.command, context);
  } catch (error) {
    if (error instanceof EditError) {
      console.error(style.status('error', error.message));
      return EXIT.ERROR;
    }
    throw error;
  }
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
    case 'replace':
      return replaceCommand(context);
    case 'insert':
      return insertCommand(context);
    case 'delete':
      return deleteCommand(context);
    case 'splice':
    case 'replace-block':
      return replaceBlockCommand(context);
    case 'transform':
      return transformCommand(context);
    case 'create':
      return createCommand(context);
    case 'append':
      return appendCommand(context);
    case 'apply':
      return applyCommand(context);
    case 'search':
      return searchCommand(context);
    case 'replace-all':
      return replaceAllCommand(context);
    default:
      throw new EditError(`Unknown command: ${command}. Run with --help to see the commands.`);
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Reads the file informed as the first positional argument.
 *
 * @param {any} context
 * @returns {{ file: string, source: string }}
 */
function readTarget(context) {
  const file = context.args.positional[0];
  if (!file) throw new EditError('You must inform a file.');

  return { file, source: readSource(file) };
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

  const file = value(context.args, '--content-file');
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
 * Writes the result, honouring `--dry-run` and `--backup`.
 *
 * @param {any} context
 * @param {string} file
 * @param {string} before
 * @param {string} after
 * @param {string} summary
 * @returns {number}
 */
function commit(context, file, before, after, summary) {
  const { style, json, quiet } = context;

  if (before === after) {
    if (json) console.log(JSON.stringify({ file, changed: false, summary }));
    else if (!quiet) console.log(style.status('info', `No change: ${file}`));
    return EXIT.OK;
  }

  const dryRun = has(context.args, '--dry-run');

  if (!dryRun) {
    writeFileAtomic(file, after, { backup: has(context.args, '--backup') });
  }

  if (json) {
    console.log(
      JSON.stringify({
        file: resolve(file),
        changed: true,
        dryRun,
        summary,
        diff: unifiedDiff(before, after, { from: file, to: file }),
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
  const range = value(context.args, '--range');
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
  process.stdout.write(source);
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

/* -------------------------------------------------------------------------- */
/* Single file edits                                                          */
/* -------------------------------------------------------------------------- */

/**
 * `replace <file> --pattern <p> --replacement <r>`
 *
 * @param {any} context
 * @returns {number}
 */
function replaceCommand(context) {
  const { file, source } = readTarget(context);
  const pattern = value(context.args, '--pattern');
  if (!pattern) throw new EditError('You must inform --pattern.');

  const replacement = unescape(value(context.args, '--replacement') ?? '');
  const count = value(context.args, '--count');
  const result = replaceOp(source, pattern, replacement, {
    flags: value(context.args, '--flags'),
    literal: has(context.args, '--literal'),
    count: count === undefined ? undefined : Number(count),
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
  const matching = value(context.args, '--matching');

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
 * `transform <file> --op <json>` — applies one or more operations.
 *
 * @param {any} context
 * @returns {number}
 */
function transformCommand(context) {
  const { file, source } = readTarget(context);
  const operations = values(context.args, '--op').map((entry) => JSON.parse(entry));

  if (operations.length === 0) throw new EditError('You must inform at least one --op.');

  const result = applyOperations(source, operations);

  return commit(context, file, source, result.source, `${result.applied} operation(s)`);
}

/**
 * `create <file> --content <text>` — creates a new file, refusing to overwrite.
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

  writeFileAtomic(absolute, content);

  if (json) console.log(JSON.stringify({ file: absolute, created: true, bytes: content.length }));
  else if (!context.quiet) console.log(style.status('success', `Created ${style.bold(file)}`));

  return EXIT.OK;
}

/**
 * `append <file> --content <text>` — appends to a file, creating it if needed.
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
 * `apply <file> --ops <file.json>` — applies a JSON list of operations.
 *
 * @param {any} context
 * @returns {number}
 */
function applyCommand(context) {
  const { file, source } = readTarget(context);
  const opsFile = value(context.args, '--ops');
  if (!opsFile) throw new EditError('You must inform --ops <file.json>.');

  const operations = JSON.parse(readFileSync(resolve(opsFile), 'utf8'));
  if (!Array.isArray(operations)) throw new EditError('--ops must contain a JSON array.');

  const result = applyOperations(source, operations);

  return commit(context, file, source, result.source, `${result.applied} operation(s)`);
}

/* -------------------------------------------------------------------------- */
/* Multi file commands                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `search <glob...> --pattern <p>` — grep like search.
 *
 * @param {any} context
 * @returns {number}
 */
function searchCommand(context) {
  const pattern = value(context.args, '--pattern');
  if (!pattern) throw new EditError('You must inform --pattern.');

  const regexp = buildRegExp(pattern, {
    flags: `${value(context.args, '--flags') ?? ''}${has(context.args, '--no-ignore-case') ? '' : 'i'}`,
    literal: has(context.args, '--literal'),
  });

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

  if (context.json) {
    console.log(JSON.stringify({ pattern, matches }, null, 2));
    return matches.length > 0 ? EXIT.OK : EXIT.DIFFERENT;
  }

  const { style } = context;
  for (const match of matches) {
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
 * `replace-all <glob...> --pattern <p> --replacement <r>`
 *
 * @param {any} context
 * @returns {number}
 */
function replaceAllCommand(context) {
  const pattern = value(context.args, '--pattern');
  if (!pattern) throw new EditError('You must inform --pattern.');

  const replacement = unescape(value(context.args, '--replacement') ?? '');
  const files = collectFiles(context);
  const dryRun = has(context.args, '--dry-run');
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

    if (!dryRun) writeFileAtomic(file, result.source, { backup: has(context.args, '--backup') });

    if (!context.quiet) {
      console.log(
        `${style.status(dryRun ? 'warning' : 'success', dryRun ? 'would update' : 'updated')} ${style.bold(file)} ${style.dim(`(${result.replacements})`)}`,
      );
    }
  }

  if (context.json) {
    console.log(JSON.stringify({ files: touched, replacements: total, dryRun }, null, 2));
  } else if (!context.quiet) {
    console.log(
      style.status(
        total > 0 ? 'success' : 'info',
        `${total} replacement(s) in ${touched} file(s)${dryRun ? ' (dry run)' : ''}.`,
      ),
    );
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

  for (const root of roots) {
    const absolute = resolve(root);
    if (!existsSync(absolute)) continue;

    if (statSync(absolute).isFile()) {
      files.add(absolute);
      continue;
    }

    for (const file of walk(absolute)) files.add(file);
  }

  // A glob with no explicit root is resolved from the current folder, so
  // `tiny-edit search 'src/**/*.js'` and `tiny-edit search src` agree.
  if (roots.length === 0) {
    for (const file of walk(resolve('.'))) files.add(file);
  }

  return [...files].filter((file) =>
    matchesAny(relative(process.cwd(), file).split('\\').join('/'), globs),
  );
}

/**
 * Recursively lists the files of a folder, skipping `node_modules` and friends.
 *
 * @param {string} dir
 * @param {string[]} [out]
 * @returns {string[]}
 */
function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry.name)) continue;
    const full = resolve(dir, entry.name);

    if (entry.isDirectory()) walk(full, out);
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

Edit one file:
  create <file> --content <t> [--force]   Create a new file.
  append <file> --content <t>             Append to a file (creates it).
  replace <file> --pattern <p> --replacement <r> [--literal] [--count <n>]
  insert <file> --line <n> --content <t> [--before]
  delete <file> (--lines 1,2 | --range 1:5 | --matching <re>)
  replace-block <file> --range 1:5 --content <t>
  transform <file> --op '<json>' [--op '<json>']
  apply <file> --ops <file.json>

Multiple files:
  search <glob...> --pattern <p> [--json]
  replace-all <glob...> --pattern <p> --replacement <r> [--dry-run]

Common options:
  --content <text>      New content. Use \\n for a newline.
  --content-file <f>    Read the new content from a file.
  --stdin               Read the new content from stdin.
  --flags <flags>       Extra regular expression flags.
  --literal             Treat the pattern as a literal string.
  --dry-run             Do not write anything.
  --backup              Write a .bak copy before editing.
  --json                Print a machine readable report.
  --quiet               Only print errors.
  --no-color            Disable ANSI colors.
  --help, -h            Show this message.
  --version, -v         Show the version.

Exit codes:
  0  success
  1  the files differ (diff, search)
  2  the command could not run
`);
}
