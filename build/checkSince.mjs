#!/usr/bin/env node
/**
 * @fileoverview Verifies that every public symbol under `src/` carries a `@since` tag.
 *
 * The `@since` tag records the first release that shipped a symbol. It is the only
 * way a consumer can tell whether a helper exists in the version they have installed,
 * so it is mandatory for every exported class, function and constant.
 *
 * Usage:
 *   node build/checkSince.mjs            # report the symbols that are missing @since
 *   node build/checkSince.mjs --json     # machine readable report
 *   node build/checkSince.mjs --fix      # backfill the missing tags from git history
 *   node build/checkSince.mjs --fix --dry-run
 *
 * Exit codes:
 *   0 - every public symbol has a @since tag (or --fix wrote the missing ones)
 *   1 - at least one symbol is missing @since (report mode only)
 *   2 - the script could not run (not a git checkout, unreadable file, ...)
 *
 * The version of a symbol is resolved from the commit that introduced it, mapped to
 * the first release tag that contains that commit. This is the same rule described in
 * `.agents/skills/jsdoc/@since (Release Provenance)/SKILL.md`.
 *
 * @version 1.0.0
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const SINCE = '@since';
const EOL = '\n';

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

/** @param {string} dir @param {string[]} out */
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.mjs')) {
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

/** @param {string} command @param {string[]} args */
function git(command, args) {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

/** @type {Map<string, string>} */
const tagCache = new Map();

/**
 * First release tag that contains the given commit.
 *
 * @param {string} commit
 * @returns {string|null}
 */
function firstTagFor(commit) {
  if (tagCache.has(commit)) return tagCache.get(commit);
  let tags = [];
  try {
    tags = git('git', ['tag', '--contains', commit])
      .trim()
      .split('\n')
      .filter((tag) => /^\d+\.\d+\.\d+$/.test(tag))
      .sort(cmpVersion);
  } catch {
    tags = [];
  }
  const result = tags[0] || null;
  tagCache.set(commit, result);
  return result;
}

/** Version currently declared in package.json, used for brand new files. */
const CURRENT_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

/**
 * Resolves the release that introduced a declaration.
 *
 * @param {string} file Absolute path.
 * @param {string} kind
 * @param {string} name
 * @returns {string|null}
 */
function resolveVersion(file, kind, name) {
  const rel = relative(ROOT, file);
  let commits = [];
  try {
    commits = git('git', [
      'log',
      '--follow',
      '--reverse',
      '--format=%H',
      `-S${kind} ${name}`,
      '--',
      rel,
    ])
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    commits = [];
  }

  if (commits.length === 0) {
    try {
      commits = git('git', ['log', '--follow', '--diff-filter=A', '--format=%H', '--', rel])
        .trim()
        .split('\n')
        .filter(Boolean);
    } catch {
      return null;
    }
  }

  // A file that was never committed is brand new: it ships in the next release.
  return (commits.length > 0 ? firstTagFor(commits[0]) : null) || CURRENT_VERSION;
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

function main() {
  const args = new Set(process.argv.slice(2));
  const asJson = args.has('--json');
  const fix = args.has('--fix');
  const dryRun = args.has('--dry-run');

  const files = walk(SRC);
  const missing = [];

  for (const file of files) {
    for (const symbol of inspectFile(file)) {
      if (!symbol.hasSince) missing.push({ file, ...symbol });
    }
  }

  if (missing.length === 0) {
    if (asJson) console.log(JSON.stringify({ ok: true, missing: [] }, null, 2));
    else console.log(`OK: every public symbol in src/ has a @since tag (${files.length} files).`);
    return 0;
  }

  if (!fix) {
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            missing: missing.map((entry) => ({
              file: relative(ROOT, entry.file),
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
        console.error(`${relative(ROOT, entry.file)}:${entry.line}  ${entry.kind} ${entry.name}`);
      }
      console.error(`\n${missing.length} public symbol(s) without @since.`);
      console.error('Run `node build/checkSince.mjs --fix` to backfill them from git history.');
    }
    return 1;
  }

  // Group by file: the line numbers of a file are only valid until the first
  // insertion, so every file is edited once, from the bottom up.
  /** @type {Map<string, typeof missing>} */
  const byFile = new Map();
  for (const entry of missing) {
    if (!byFile.has(entry.file)) byFile.set(entry.file, []);
    byFile.get(entry.file).push(entry);
  }

  let written = 0;
  const unresolved = [];

  for (const [file, entries] of byFile) {
    const source = readFileSync(file, 'utf8');
    const eol = source.includes('\r\n') ? '\r\n' : EOL;
    const lines = source.split(eol);
    let changed = false;

    const ordered = [...entries].sort((a, b) => b.line - a.line);
    for (const entry of ordered) {
      const version = resolveVersion(entry.file, entry.kind, entry.name);
      if (!version) {
        unresolved.push(entry);
        continue;
      }
      if (insertSince(lines, entry.line, version)) changed = true;
      console.log(
        `${dryRun ? 'would add' : 'added'} @since \u2014 v${version}  ${relative(ROOT, entry.file)}:${entry.line} (${entry.name})`,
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
      console.error(`  ${relative(ROOT, entry.file)}:${entry.line}  ${entry.name}`);
    }
    return 1;
  }

  if (!dryRun) console.log(`\n${written} file(s) updated.`);
  return 0;
}

try {
  process.exit(main());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
