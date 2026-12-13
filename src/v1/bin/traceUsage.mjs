#!/usr/bin/env node
/**
 * @fileoverview Traces static dependencies of top-level JavaScript declarations.
 *
 *   Supply at least one file. Use -f with an exact name to follow dependencies.
 *   For callers, search references separately. Verify results against the source.
 *
 * Usage:
 *   tiny-trace-usage <file...>                       # all top-level declarations
 *   tiny-trace-usage <file> --function <name>        # a single function
 *   tiny-trace-usage <file> --function <a> --function <b>
 *   tiny-trace-usage <file> --only files,imports     # pick the sections
 *   tiny-trace-usage <file> --json                   # machine readable report
 *
 * Options:
 *   --function, -f <name>  Exact name to trace. Repeatable. Default: every
 *                          top-level declaration of the given files.
 *   --only <list>          Comma separated sections to print. Default excludes source.
 *                          Values: files, counts, imports, externals, builtins, source.
 *   --hide <list>          Comma separated sections to hide.
 *   --ext <list>           Extensions tried when an import has no extension.
 *                          Comma separated. Default: .mjs,.js,.cjs,.mts,.cts,.ts,.jsx,.tsx
 *   --kind <kind>          Only declarations of this kind (repeatable, comma
 *                          separated, aliases accepted).
 *   --not-kind <kind>      Exclude this kind (repeatable).
 *   --name <pattern>       Substring or /regex/ matched against the name.
 *   --in <name>            Match the declaration name exactly, ignoring case.
 *   --modifier <name>      The declaration must carry this modifier.
 *   --source               Also print the source of every detected item.
 *   --no-ranges            Do not print the line range of each declaration.
 *   --json                 Print JSON with source and ranges. Parse stdout only.
 *   --quiet                Suppress reports, including JSON.
 *   --no-color             Disable ANSI colors.
 *   --cwd <dir>            Base for displayed paths only. Inputs use the working directory.
 *   --help, -h             Show this message.
 *   --version, -v          Show the version of this command.
 *
 * Exit codes:
 *   0 - the trace finished
 *   1 - a requested name was absent from all entry files
 *   2 - the command could not run (missing file, invalid section, ...)
 * @version 1.0.0
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { BETA, VERSION, VERSION_SUFFIX } from './traceUsage/constants.mjs';
import {
  SECTIONS,
  createPainter,
  renderReport,
  resolveSections,
  toJson,
} from './traceUsage/report.mjs';
import { normalizeExtensions } from './traceUsage/resolver.mjs';
import { matchesQuery } from './shared/query.mjs';
import { trace } from './traceUsage/tracer.mjs';

/** @param {string} message */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ETRACEUSAGE';
  throw error;
}

/**
 * Parses `--flag value` and `--flag=value` into a plain object.
 *
 * @param {string[]} argv
 * @returns {{
 *   flags: Set<string>,
 *   values: Map<string, string[]>,
 *   positional: string[],
 * }}
 */
function parseArgs(argv) {
  const flags = new Set();
  const values = new Map();
  const positional = [];
  const withValue = new Set([
    '--function',
    '-f',
    '--only',
    '--hide',
    '--ext',
    '--cwd',
    '--kind',
    '--not-kind',
    '--name',
    '--in',
    '--modifier',
  ]);

  const push = (name, value) => {
    if (!values.has(name)) values.set(name, []);
    values.get(name).push(value);
  };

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
      push(name, value);
      continue;
    }

    flags.add(name);
  }

  return { flags, values, positional };
}

/**
 * @param {Map<string, string[]>} values
 * @param {string} name
 * @returns {string[]}
 */
function list(values, name) {
  return (values.get(name) ?? []).flatMap((entry) =>
    entry
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean),
  );
}

/**
 * Prints the file level JSDoc block as the `--help` output.
 *
 * @returns {void}
 */
function printHelp() {
  const text = readFileSync(new URL(import.meta.url), 'utf8');
  const match = text.match(/\/\*\*([\s\S]*?)\*\//);
  const body = (match ? match[1] : '')
    .split('\n')
    .map((line) => line.replace(/^ \* ?/, ''))
    // The block is a real JSDoc comment, so the help has to drop the tags that
    // document the file itself instead of the command line.
    .filter((line) => !line.startsWith('@version'))
    .map((line) => line.replace(/^@fileoverview\s?/, ''))
    .join('\n')
    .trim();
  console.log(body);
}

/**
 * Runs the command line interface and returns the process exit code.
 *
 * @returns {number} `0` on success or `1` for missing names. Invalid inputs throw.
 */
function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.flags.has('--help') || args.flags.has('-h')) {
    printHelp();
    return 0;
  }

  if (args.flags.has('--version') || args.flags.has('-v')) {
    console.log(`${VERSION}${VERSION_SUFFIX}`);
    return 0;
  }

  // The command is published as a beta: say so on every run, but never change
  // the exit code because of it.
  if (BETA && !args.flags.has('--quiet')) {
    const paint = createPainter(!args.flags.has('--no-color') && !process.env.NO_COLOR);
    console.error(
      `${paint('yellow', 'beta')} ${paint('dim', `— tiny-trace-usage ${VERSION}${VERSION_SUFFIX}, the interface may change.`)}`,
    );
  }

  if (args.positional.length === 0) {
    fail('You must inform at least one file.\n\n  tiny-trace-usage <file...> [--function <name>]');
  }

  const cwd = resolve(process.cwd(), args.values.get('--cwd')?.[0] ?? '.');
  const files = args.positional.map((file) => resolve(process.cwd(), file));

  for (const file of files) {
    if (!existsSync(file)) fail(`File not found: ${file}`);
    if (!statSync(file).isFile()) fail(`Not a file: ${file}`);
  }

  const functions = list(args.values, '--function').concat(list(args.values, '-f'));
  const only = list(args.values, '--only');
  const hide = new Set(list(args.values, '--hide'));

  // A typo in `--only`/`--hide` would silently print nothing, so an unknown
  // section is a usage error instead of an empty report.
  for (const section of [...only, ...hide]) {
    if (!SECTIONS.includes(section)) {
      fail(`Unknown section: ${section}\n\n  Valid sections: ${SECTIONS.join(', ')}`);
    }
  }

  const sections = resolveSections(only);

  // The source dump is opt-in: it is the only section that is not printed by
  // default. `--only source` and `--source` both enable it.
  if (args.flags.has('--source')) sections.add('source');
  else if (only.length === 0) sections.delete('source');

  for (const section of hide) sections.delete(section);

  const extensions = normalizeExtensions(list(args.values, '--ext'));
  const result = trace(files, functions, { extensions });

  // The same query language as `tiny-jsdoc`, applied to the declarations the
  // trace reached. A declaration without a filter is kept.
  const query = {
    kind: list(args.values, '--kind'),
    notKind: list(args.values, '--not-kind'),
    name: args.values.get('--name')?.[0],
    in: list(args.values, '--in'),
    modifier: list(args.values, '--modifier'),
  };

  const hasQuery = Boolean(
    query.kind.length ||
    query.notKind.length ||
    query.name ||
    query.in.length ||
    query.modifier.length,
  );

  if (hasQuery) {
    // The tracer only reports top-level declarations, so a declaration has no
    // enclosing scope to match against. `--in <name>` therefore keeps the
    // declarations whose own name is one of the requested scopes, which is the
    // only useful meaning of the flag for a flat list.
    const scopes = query.in.map((entry) => entry.toLowerCase());
    const inScope = (declaration) =>
      scopes.length === 0 || scopes.includes(declaration.name.toLowerCase());
    const rest = { ...query, in: undefined };

    for (const node of result.files) {
      node.declarations = node.declarations.filter((declaration) => {
        if (!inScope(declaration)) return false;

        return matchesQuery(
          {
            name: declaration.name,
            kind: declaration.kind,
            file: node.file,
            line: declaration.startLine,
            modifiers: declaration.modifiers ?? (declaration.exported ? ['export'] : []),
            scope: [],
            depth: 0,
          },
          rest,
        );
      });
    }

    result.files = result.files.filter((node) => node.declarations.length > 0);
    result.internalCount = result.files.length;
  }

  if (result.missing.length) {
    console.error(`No function matched: ${result.missing.join(', ')}`);
    return 1;
  }

  if (args.flags.has('--quiet')) return 0;
  if (args.flags.has('--json')) {
    console.log(JSON.stringify(toJson(result, cwd), null, 2));
    return 0;
  }

  const paint = createPainter(!args.flags.has('--no-color') && !process.env.NO_COLOR);
  const output = renderReport(result, cwd, {
    color: !args.flags.has('--no-color') && !process.env.NO_COLOR,
    sections,
    showRanges: !args.flags.has('--no-ranges'),
  });

  if (output) console.log(output);
  else console.log(paint('dim', 'Nothing to report.'));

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
