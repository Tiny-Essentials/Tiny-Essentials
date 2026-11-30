#!/usr/bin/env node
/**
 * @fileoverview Verifies that every public symbol carries a `@since` tag.
 *
 * The `@since` tag records the first release that shipped a symbol. It is the only
 * way a consumer can tell whether a helper exists in the version they have
 * installed, so it is mandatory for every exported class, function and constant.
 *
 * The command runs against the current working directory, so it can be used in any
 * project, not only inside this repository.
 *
 * Usage:
 *   tiny-check-since                     # report the symbols that are missing @since
 *   tiny-check-since --json              # machine readable report
 *   tiny-check-since --fix               # backfill the missing tags from git history
 *   tiny-check-since --fix --dry-run     # show what --fix would change
 *   tiny-check-since ./packages/api      # scan another folder
 *
 * Options:
 *   --cwd <dir>       Folder to scan. Default: the current working directory.
 *   --src <dir>       Source folder, relative to --cwd. Default: `src`, or `.`.
 *   --ext <list>      Comma separated extensions. Default: .mjs,.js,.cjs,.mts,.ts,.cts
 *   --fix             Insert the missing tags using the git history.
 *   --dry-run         With --fix, report without writing anything.
 *   --json            Print the report as JSON.
 *   --quiet           Only print errors.
 *   --no-color        Disable ANSI colors.
 *   --help, -h        Show this message.
 *   --version, -v     Show the version of this command.
 *
 * Exit codes:
 *   0 - every public symbol has a @since tag (or --fix wrote the missing ones)
 *   1 - at least one symbol is missing @since (report mode only)
 *   2 - the command could not run (not a git checkout, unreadable file, ...)
 *
 * The version of a symbol is resolved from the commit that introduced it, mapped to
 * the first release tag that contains that commit. This is the same rule described in
 * `.agents/skills/jsdoc/@since (Release Provenance)/SKILL.md`.
 *
 * @version 1.1.0
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';

/** Version of this command, printed by `--version`. */
const VERSION = '1.1.0';

const SINCE = '@since';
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

/** Matches a top-level declaration we care about. */
const DECL =
  /^(export\s+)?(default\s+)?(async\s+)?(class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/;

/**
 * Paths that never need `@since`: documentation examples are not published and
 * the re-export shims have no declaration of their own.
 */
const IGNORED_PATHS = [/[\\/]libs[\\/]tools[\\/]examples[\\/]/];

/**
 * Declarations that are not part of the public API even though they are exported.
 *
 * @type {RegExp[]}
 */
const IGNORED_DECLARATIONS = [
  // `export const sw = self;` style aliases used to satisfy the type checker.
  /^export\s+const\s+\w+\s*=\s*(self|globalThis|window)\s*;?\s*$/m,
];

/** @param {string} value */
const cmpVersion = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

/** @param {string} message */
function fail(message) {
  const error = new Error(message);
  error.code = 'ESINCECHECK';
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
  const withValue = new Set(['--cwd', '--src', '--ext']);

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
      if (IGNORED_PATHS.some((pattern) => pattern.test(full))) continue;
      out.push(full);
    }
  }
  return out;
}

/**
 * Names re-exported by the file (`export { a, b }` / `export default X`).
 *
 * @param {string} source
 * @returns {Set<string>}
 */
function reexportedNames(source) {
  const names = new Set();
  for (const match of source.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) names.add(name);
    }
  }
  for (const match of source.matchAll(/^export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/gm)) {
    names.add(match[1]);
  }
  return names;
}

/**
 * Collects the public declarations of a file and whether they already have `@since`.
 *
 * @param {string} file Absolute path.
 * @returns {Array<{ name: string, kind: string, line: number, hasSince: boolean }>}
 */
function inspectFile(file) {
  const source = readFileSync(file, 'utf8');
  const lines = source.split(EOL);
  const reexported = reexportedNames(source);
  const found = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || /^\s/.test(line)) continue;
    const match = line.match(DECL);
    if (!match) continue;

    const isExport = Boolean(match[1]);
    const kind = match[4];
    const name = match[5];
    if (!isExport && kind !== 'class' && !reexported.has(name)) continue;
    if (IGNORED_DECLARATIONS.some((pattern) => pattern.test(line))) continue;

    // Walk up over blank lines to the JSDoc block, if any.
    let cursor = i - 1;
    while (cursor >= 0 && lines[cursor].trim() === '') cursor -= 1;

    let hasSince = false;
    if (cursor >= 0 && lines[cursor].trim().endsWith('*/')) {
      let start = cursor;
      while (start >= 0 && !lines[start].includes('/*')) start -= 1;
      hasSince = lines
        .slice(start, cursor + 1)
        .join('\n')
        .includes(SINCE);
    }

    found.push({ name, kind, line: i + 1, hasSince });
  }

  return found;
}

/**
 * Creates a `git` runner bound to a directory.
 *
 * @param {string} cwd
 */
function createGit(cwd) {
  return (args) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
}

/**
 * Resolves the release that introduced a declaration.
 *
 * @param {object} context
 * @param {(args: string[]) => string} context.git
 * @param {string} context.root
 * @param {string} context.fallbackVersion
 * @param {Map<string, string|null>} context.tagCache
 * @param {string} file Absolute path.
 * @param {string} kind
 * @param {string} name
 * @returns {string|null}
 */
function resolveVersion(context, file, kind, name) {
  const { git, root, fallbackVersion, tagCache } = context;
  const rel = relative(root, file);

  const firstTagFor = (commit) => {
    if (tagCache.has(commit)) return tagCache.get(commit);
    let tags = [];
    try {
      tags = git(['tag', '--contains', commit])
        .trim()
        .split('\n')
        .filter((tag) => /^v?\d+\.\d+\.\d+$/.test(tag))
        .map((tag) => tag.replace(/^v/, ''))
        .sort(cmpVersion);
    } catch {
      tags = [];
    }
    const result = tags[0] || null;
    tagCache.set(commit, result);
    return result;
  };

  let commits = [];
  try {
    commits = git(['log', '--follow', '--reverse', '--format=%H', `-S${kind} ${name}`, '--', rel])
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    commits = [];
  }

  if (commits.length === 0) {
    try {
      commits = git(['log', '--follow', '--diff-filter=A', '--format=%H', '--', rel])
        .trim()
        .split('\n')
        .filter(Boolean);
    } catch {
      return null;
    }
  }

  // A file that was never committed is brand new: it ships in the next release.
  return (commits.length > 0 ? firstTagFor(commits[0]) : null) || fallbackVersion;
}

/**
 * Inserts `@since — vX.Y.Z` in the JSDoc block right above `lineNumber` (1-based).
 *
 * The `lines` array is mutated in place. Callers must apply the insertions of a
 * file from the bottom up, otherwise the line numbers of the remaining symbols
 * become stale after the first splice.
 *
 * @param {string[]} lines
 * @param {number} lineNumber
 * @param {string} version
 * @returns {boolean} `true` when the tag was inserted.
 */
function insertSince(lines, lineNumber, version) {
  let cursor = lineNumber - 2;
  while (cursor >= 0 && lines[cursor].trim() === '') cursor -= 1;
  if (cursor < 0 || !lines[cursor].trim().endsWith('*/')) return false;

  let start = cursor;
  while (start >= 0 && !lines[start].includes('/*')) start -= 1;
  if (start < 0) return false;

  const indent = lines[start].match(/^[ \t]*/)[0];
  const singleLine = start === cursor;

  if (singleLine) {
    const inner = lines[start]
      .trim()
      .replace(/^\/\*\*?/, '')
      .replace(/\*\/$/, '')
      .trim();
    lines.splice(
      start,
      1,
      `${indent}/**`,
      ...(inner ? [`${indent} * ${inner}`] : []),
      `${indent} * ${SINCE} \u2014 v${version}`,
      `${indent} */`,
    );
  } else {
    lines.splice(cursor, 0, `${indent} * ${SINCE} \u2014 v${version}`);
  }

  return true;
}

/**
 * Reads the version used for symbols that are not committed yet.
 *
 * @param {string} root
 * @param {(args: string[]) => string} git
 * @returns {string}
 */
function readFallbackVersion(root, git) {
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
      if (typeof version === 'string' && version) return version;
    } catch {
      // Fall through to the git tag below.
    }
  }

  try {
    const tag = git(['describe', '--tags', '--abbrev=0']).trim();
    if (tag) return tag.replace(/^v/, '');
  } catch {
    // No tag yet, fall back to 0.0.0.
  }

  return '0.0.0';
}

/**
 * Resolves the folder that will be scanned.
 *
 * @param {{ flags: Set<string>, values: Map<string, string>, positional: string[] }} args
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
 * @param {string} root
 * @param {Map<string, string>} values
 * @returns {string}
 */
function resolveSourceDir(root, values) {
  const explicit = values.get('--src');
  if (explicit) {
    const dir = isAbsolute(explicit) ? explicit : join(root, explicit);
    if (!existsSync(dir)) fail(`Source folder not found: ${dir}`);
    return dir;
  }

  const src = join(root, 'src');
  return existsSync(src) && statSync(src).isDirectory() ? src : root;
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

  const asJson = args.flags.has('--json');
  const fix = args.flags.has('--fix');
  const dryRun = args.flags.has('--dry-run');
  const quiet = args.flags.has('--quiet');
  const log = (...values) => {
    if (!quiet) console.log(...values);
  };

  const root = resolveRoot(args);
  const sourceDir = resolveSourceDir(root, args.values);

  const git = createGit(root);
  try {
    git(['rev-parse', '--is-inside-work-tree']);
  } catch {
    fail(`${root} is not inside a git repository.`);
  }

  const extensions = new Set(
    (args.values.get('--ext') || DEFAULT_EXTENSIONS.join(','))
      .split(',')
      .map((ext) => ext.trim())
      .filter(Boolean)
      .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`)),
  );

  const files = walk(sourceDir, extensions);
  const missing = [];

  for (const file of files) {
    for (const symbol of inspectFile(file)) {
      if (!symbol.hasSince) missing.push({ file, ...symbol });
    }
  }

  if (missing.length === 0) {
    if (asJson) console.log(JSON.stringify({ ok: true, missing: [] }, null, 2));
    else
      log(
        `OK: every public symbol in ${relative(process.cwd(), sourceDir) || '.'} has a @since tag (${files.length} files).`,
      );
    return 0;
  }

  if (!fix) {
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            missing: missing.map((entry) => ({
              file: relative(root, entry.file),
              line: entry.line,
              symbol: entry.name,
              kind: entry.kind,
            })),
          },
          null,
          2,
        ),
      );
    } else {
      for (const entry of missing) {
        console.error(`${relative(root, entry.file)}:${entry.line}  ${entry.kind} ${entry.name}`);
      }
      console.error(`\n${missing.length} public symbol(s) without @since.`);
      console.error('Run with --fix to backfill them from git history.');
    }
    return 1;
  }

  const context = {
    git,
    root,
    fallbackVersion: readFallbackVersion(root, git),
    tagCache: new Map(),
  };

  // Group by file: the line numbers of a file are only valid until the first
  // insertion, so every file is edited once, from the bottom up.
  /** @type {Map<string, typeof missing>} */
  const byFile = new Map();
  for (const entry of missing) {
    if (!byFile.has(entry.file)) byFile.set(entry.file, []);
    byFile.get(entry.file).push(entry);
  }

  let written = 0;
  let skipped = 0;
  const unresolved = [];

  for (const [file, entries] of byFile) {
    const source = readFileSync(file, 'utf8');
    const eol = source.includes('\r\n') ? '\r\n' : EOL;
    const lines = source.split(eol);
    let changed = false;

    const ordered = [...entries].sort((a, b) => b.line - a.line);
    for (const entry of ordered) {
      const version = resolveVersion(context, entry.file, entry.kind, entry.name);
      if (!version) {
        unresolved.push(entry);
        continue;
      }
      if (!insertSince(lines, entry.line, version)) {
        skipped += 1;
        continue;
      }
      changed = true;
      log(
        `${dryRun ? 'would add' : 'added'} @since \u2014 v${version}  ${relative(root, entry.file)}:${entry.line} (${entry.name})`,
      );
    }

    if (changed && !dryRun) {
      writeFileSync(file, lines.join(eol));
      written += 1;
    }
  }

  if (unresolved.length > 0) {
    console.error('\nCould not resolve a version for:');
    for (const entry of unresolved) {
      console.error(`  ${relative(root, entry.file)}:${entry.line}  ${entry.name}`);
    }
    return 1;
  }

  if (skipped > 0) {
    console.error(
      `\n${skipped} symbol(s) were skipped because they have no JSDoc block to extend.`,
    );
  }

  if (!dryRun) log(`\n${written} file(s) updated.`);
  return 0;
}

try {
  process.exit(main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
