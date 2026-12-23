#!/usr/bin/env node
/**
 * @fileoverview Generates the LLM/agent oriented documentation layer.
 *
 * The build output (`dist/`) is what a consumer actually installs, so it must be
 * possible to understand the whole package by reading files that live inside it.
 * This script reads `package.json` (the single source of truth for the public
 * API) plus the hand-written `docs/` folder and emits, inside `dist/`:
 *
 * - `llms.txt`      -> index following https://llmstxt.org/
 * - `llms-full.txt` -> every documentation file concatenated in one file
 * - `AGENTS.md`     -> usage guide written for coding agents
 * - `api.json`      -> machine readable index (entrypoints, docs, summaries)
 *
 * The generated `AGENTS.md` is the *consumer* guide. The repository root also
 * has an `AGENTS.md`, but that one explains how to maintain the project.
 *
 * `package.json#exports` is read as a map of *modules*: the extension aliases
 * that `tiny-sync-exports` adds (`./foo.js`, `./foo.mjs`, `./foo.cjs`) are
 * folded into the entrypoint they resolve to and exposed through the `aliases`
 * field, so the same module is never documented twice.
 *
 * Path convention used by every generated file:
 *
 * - Markdown links are relative to the file that contains them (`../docs/...`).
 * - Path strings inside `api.json` are relative to the **package root** and never
 *   start with `./`, so they can be resolved with `path.join(packageRoot, value)`.
 *   They are never relative to `dist/`, which would produce `dist/dist/...`.
 *
 * Usage:
 *   node build/llms.mjs [--root <dir>] [--out <dir>] [--quiet]
 *
 * @version 2.0.0
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Order used when rendering the groups. Anything not listed goes last. */
const GROUP_ORDER = ['root', 'basics', 'regexp', 'jsdoc', 'fileManager', 'libs', 'webTemplates'];

/** Files larger than this are listed but never inlined in `llms-full.txt`. */
const MAX_INLINE_BYTES = 512 * 1024;

/** Explains the path fields emitted in `api.json`. */
const PATH_LEGEND = {
  base: 'package root (no leading ./)',
  types: 'TypeScript declarations (published)',
  import: 'ESM entry point (published)',
  require: 'CommonJS entry point (published)',
  source: 'original .mjs file (repository only, not published)',
  doc: 'Markdown documentation (published)',
  aliases: 'extensioned subpaths that resolve to the same module',
};

/**
 * Human written metadata for every executable declared in `package.json#bin`.
 *
 * `package.json` only knows which file is executed, which is not enough for a
 * consumer to discover that the command exists. This table is the missing half:
 * it is rendered in `llms.txt`, `AGENTS.md` and `api.json`.
 *
 * The first entry is the featured command and is rendered first, with the full
 * example set. Add a new binary here when a new `bin` is published.
 *
 * Every command is a **maintainer** tool: it exists to help someone publish a
 * module, never to be imported by an application. That distinction is rendered
 * in every artifact, because an app developer must not be told to vendor files.
 *
 * @type {Record<string, {
 *   summary: string,
 *   usage: string,
 *   description: string,
 *   audience: string,
 *   docs?: string,
 *   examples?: { comment?: string, command: string }[],
 * }>}
 */
const CLI_METADATA = {
  'tiny-essentials-fork': {
    summary: 'Generate ESM files from selected modules, exports or standalone static methods.',
    usage: 'npx tiny-essentials-fork [--no-color] [--out-dir=path] <target> [target ...]',
    description:
      'Install @babel/parser, @babel/traverse, @babel/generator and @babel/types for extraction. ' +
      'Use paths relative to `dist/v1/` without extensions. The CLI writes modules and `LICENSE` ' +
      'to `./vendor/tiny-essentials` by default, overwriting matching files. Preview with ' +
      '`fork` from `tiny-essentials/bin/fork`. Use `--no-color` for plain text and `--help` for examples.',
    audience:
      'Only for developers **publishing a module or library** that must ship without a runtime ' +
      'dependency on this package. If you are building an application, import the module normally ' +
      'and ignore this command.',
    docs: 'docs/TinyFork.md',
    examples: [
      {
        comment: 'Copy a whole module and trace relative imports',
        command: 'npx tiny-essentials-fork basics/array',
      },
      {
        comment: 'Copy only two functions out of a module',
        command: 'npx tiny-essentials-fork basics/array/multiplyArrayBlocks,diffArrayList',
      },
      {
        comment: 'Pull a static method out of a class as a standalone function',
        command: 'npx tiny-essentials-fork libs/array/TinyArrayComparator/generateHash',
      },
      {
        comment: 'Pick the output folder',
        command: 'npx tiny-essentials-fork --out-dir=src/assets/tiny-modules basics/array',
      },
    ],
  },
  'tiny-coder': {
    summary: 'Manage local coding conversations and capture file or JSDoc context.',
    usage:
      'npx tiny-coder [--prompt] --env <file> list | create <title> | show <id> | read <id> <file> | jsdoc <id> <file>',
    description:
      'Select an existing settings file. List chats before creating one. Use the returned UUID for show, read and jsdoc. Both file commands append tool messages. No provider is contacted.',
    audience:
      'Parse stdout as JSON on success. Put --prompt first for instructions on stderr. Keep transcripts private and require host approval for model tools.',
    docs: 'docs/v1/coder/TinyCoder.md',
    examples: [
      {
        comment: 'Inspect conversations',
        command: 'npx tiny-coder --prompt --env .env.coder list',
      },
      { comment: 'Start a review', command: 'npx tiny-coder --env .env.coder create "Review sum"' },
    ],
  },
  'tiny-edit': {
    summary:
      'Inspect files, preview edits with `--dry-run`, and manage comments, task lists and attachments.',
    usage: 'npx tiny-edit <command> [arguments] [options]',
    description:
      'For JS and TS, locate the exact symbol with tiny-jsdoc first. Put --prompt before the command for guidance on stderr. Check existing changes and project configuration. Read the target with `view`. ' +
      'Preview a unique text replacement with `--literal --expect 1 --dry-run --diff`. ' +
      'Review every hunk, then remove `--dry-run` and apply once. Read back the file, ' +
      'inspect the resulting diff and run relevant tests. ' +
      'For comments and task lists, set `comments` and `tasks` in `.tiny-edit.json` or pass ' +
      '`--comments <dir>` and `--tasks <dir>`. Use full IDs from saved records. ' +
      'Preview deletions with `--dry-run`. Use `tasks remove <list> <item>` for one item ' +
      'and `tasks delete <list>` for the entire file. Verify with `show` or `list`. ' +
      'Use `attachments list --json` with optional `--comment <id>` or `--task <list>`. ' +
      'Set `attachments` in `.tiny-edit.json` or pass `--attachments <dir>`. ' +
      'Use `attachments add <file>` for a standalone copy. To attach it, pass `--comment <id>` ' +
      'or `--task <list> [--item <id>]` on add or `attachments link <id>`. ' +
      'Use the saved `record.id`. Deleting a parent preserves both the file and target IDs. ' +
      'Use `unlink` to detach, `export` to copy to a new path and `delete` to remove the copy. ' +
      'In JavaScript, import `comments`, `tasks` and `attachments` from `tiny-essentials/bin/edit`. ' +
      'All three factories preview mutations unless passed `{ write: true }`.',
    audience:
      'For agents, check replacement totals even on success with `replace-all`. ' +
      'Use `--dry-run` for `copy`, `move` and `remove`. These commands can write with `--check`.',
    docs: 'docs/v1/bin/Edit.md',
    examples: [
      {
        comment: 'Read the target with line numbers',
        command: 'npx tiny-edit view src/app.mjs --range 1:40 --json',
      },
      {
        comment: 'List project comments with their IDs',
        command: 'npx tiny-edit comments list --json',
      },
      {
        comment: 'Read task lists and their item IDs',
        command: 'npx tiny-edit tasks list --json',
      },
      {
        comment: 'List standalone and linked attachments with their IDs',
        command: 'npx tiny-edit attachments list --json',
      },
      {
        comment: 'Preview exactly one substitution',
        command:
          "npx tiny-edit replace src/app.mjs --literal --expect 1 --pattern 'const timeout = 1000;' --replacement 'const timeout = 5000;' --dry-run --diff",
      },
    ],
  },
  'tiny-browse': {
    summary:
      'Find an import or guide by symbol, command, alias, path or summary with `npx tiny-browse shuffleArray --exact --json`.',
    usage:
      'npx tiny-browse [query] [--group name] [--exact] [--limit n] [--offset n] [--json] [--no-color]',
    description:
      'Search the installed package’s `dist/api.json`. Use `--exact` for a known symbol or subpath. ' +
      'If an executable name has no match, run `npx tiny-browse --group bin` to find its API. ' +
      'Use `matches[].specifier` for imports and `matches[].doc` for package-relative guides. ' +
      'In Node.js, import `browse` from `tiny-essentials/bin/browse` for the same report.',
    audience:
      'Parse JSON on exit 0. Check `version` and `total` before paging with `--limit` and `--offset`. On exit 2, inspect stderr.',
    docs: 'docs/v1/bin/Browse.md',
    examples: [
      {
        comment: 'Locate an exported function',
        command: 'npx tiny-browse shuffleArray --exact --json',
      },
      {
        comment: 'List command APIs without terminal colors',
        command: 'npx tiny-browse --group bin --no-color',
      },
    ],
  },
  'tiny-verify-hash': {
    summary: 'Compare included files in a reference directory and a target directory.',
    usage: 'npx tiny-verify-hash <referenceDir> <targetDir> [options]',
    description:
      'Pass the reference first and the target second. Start with `--json --no-diff`. ' +
      'Parse stdout on exit 0 (match) or 1 (differences). On exit 2 inspect stderr. ' +
      'Check `summary.total` and `files[].status`. `missing-in-dist` means absent from the target. ' +
      'Omit `--no-diff` for details. Text diffs run from target to reference.',
    audience:
      'For build comparisons, report exclusions. The walk skips build directories, symlinks ' +
      'and special files. Add `--include-min-js` to include minified JavaScript.',
    docs: 'docs/v1/bin/VerifyHash.md',
    examples: [
      {
        comment: 'Compare a reference clone with the local build',
        command: 'npx tiny-verify-hash ../clone/dist ./dist',
      },
      {
        comment: 'Machine readable report',
        command: 'npx tiny-verify-hash ../clone/dist ./dist --json --no-diff',
      },
    ],
  },
  'tiny-check-exports': {
    summary: 'Check export targets after building. Use `--cwd . --json` for automation.',
    usage: 'npx tiny-check-exports [dir] [--cwd <dir>] [--package <file>] [--json] [--quiet]',
    description:
      'After building, select the package with `--cwd` and request `--json`. Parse stdout on ' +
      'exit 0 or 1. On exit 2, inspect stderr. Verify `packageJson` and `results` before reporting ' +
      'coverage. Empty or null-only results check no files. A wildcard needs just one match.',
    audience:
      'Useful in **any** project that publishes a `package.json#exports` map. Run it after the ' +
      'build to catch a path that was renamed or never emitted.',
    docs: 'docs/v1/bin/CheckExports.md',
    examples: [
      { comment: 'Validate the current project', command: 'npx tiny-check-exports' },
      { comment: 'Validate another folder', command: 'npx tiny-check-exports ./packages/api' },
      { comment: 'Machine readable report', command: 'npx tiny-check-exports --cwd . --json' },
    ],
  },
  'tiny-sync-exports': {
    summary: 'Expand `build/exports.json` into `package.json#exports`, adding the aliases.',
    usage:
      'npx tiny-sync-exports [dir] [--source file] [--package file] [--stdout | --check] [--quiet]',
    description:
      'Merges `$include` files and directories (recursive, sorted `.json` files) before aliasing. ' +
      'Preview with `--stdout` and parse JSON only on exit 0. Run `--check` separately ' +
      'because preview skips the manifest. Check exits 0 for a match and 1 for a difference ' +
      'including formatting. On exit 2, inspect stderr.',
    audience:
      'For reviews, stop after preview and check. For requested updates, edit the source maps, ' +
      'preview again, sync, inspect the manifest diff and rerun `--check`.',
    docs: 'docs/v1/bin/SyncExports.md',
    examples: [
      { comment: 'Preview the expanded map', command: 'npx tiny-sync-exports --stdout' },
      { comment: 'Check the manifest separately', command: 'npx tiny-sync-exports --check' },
      { comment: 'Apply a requested update', command: 'npx tiny-sync-exports' },
    ],
  },
  'tiny-check-since': {
    summary:
      'Check JSDoc tags and Markdown release lines. Use `--markdown-format` for custom templates.',
    usage:
      'npx tiny-check-since [dir] [--markdown-format <text>] [--members] [--fix] [--dry-run] [--json]',
    description:
      'Choose a source directory in a Git work tree. Include `--members` for methods. ' +
      'Parse JSON stdout on exit 0 or 1 and inspect stderr on exit 2. Verify `missing` against the source. ' +
      'For requested fixes, preview with `--fix --dry-run --json` and check versions, `skipped` and `unresolved`.' +
      ' For Markdown, the checker follows renames to find the first release of each document. ' +
      'It defaults to an HTML comment. Use one line with exactly one `{version}` (the number without v). ' +
      'Keep `--markdown-format` (`markdownFormat` in JavaScript) consistent to avoid duplicate lines.',
    audience:
      'For a review, stop before writing. Apply the verified command once without `--dry-run`, ' +
      'inspect the diff and rerun the report. An empty selection can pass. Existing versions are not validated.',
    docs: 'docs/v1/bin/CheckSince.md',
    examples: [
      { comment: 'Report missing tags', command: 'npx tiny-check-since src --members --json' },
      {
        comment: 'Preview changes',
        command: 'npx tiny-check-since src --members --fix --dry-run --json',
      },
      {
        comment: 'Preview a fix for Markdown guides using a visible release line',
        command:
          "npx tiny-check-since docs --kind markdown --markdown-format '**Since v{version}**' --fix --dry-run --json",
      },
    ],
  },
  'tiny-remove-since': {
    summary:
      'Remove standalone `@since` lines from JSDoc and matching Markdown release lines (`--markdown-format`). Preview with `--dry-run` before writing.',
    usage: 'npx tiny-remove-since [dir] [--markdown-format <text>] [--dry-run] [--quiet]',
    description:
      'Writes by default. Start with an explicit directory and `--dry-run --no-color`. ' +
      'Check file paths and counts against the source. Exit 0 includes zero matches. ' +
      'On exit 2, inspect stderr and check for partial edits. There is no JSON mode. ' +
      'Unknown options such as `--file` can be ignored.' +
      ' Markdown defaults to an HTML comment. Match the original template with `--markdown-format` ' +
      '(`markdownFormat` in JavaScript). Use one line with exactly one `{version}` (the number without v).',
    audience:
      'Stop after preview for reviews. Only for requested removals, repeat the verified command ' +
      'without `--dry-run`, inspect the diff and preview again. A later checker run may not restore every tag.',
    docs: 'docs/v1/bin/RemoveSince.md',
    examples: [
      {
        comment: 'Preview removal from Widget methods',
        command: 'npx tiny-remove-since src --in Widget --kind method --dry-run --no-color',
      },
      {
        comment: 'Preview removal from Markdown guides using a visible release line',
        command:
          "npx tiny-remove-since docs --kind markdown --markdown-format '**Since v{version}**' --dry-run --no-color",
      },
    ],
  },
  'tiny-jsdoc': {
    summary:
      'Inspect JSDoc blocks, find undocumented declarations and preview tag edits or reordering.',
    usage: 'npx tiny-jsdoc [path...] <command> [arguments] [options]',
    description:
      'Put --prompt before the path for guidance on stderr. After tiny-edit changes a signature, refresh list and check each parameter against the new declaration. Choose one implementation file. For directly exported functions use `--kind function --top-level --modifier export`. ' +
      'For direct methods of a top-level class use `--kind method --in Calculator --depth 1` with the actual class name. ' +
      'Keep the same selection for preview and verification. Read the declaration and inspect `list --json` for existing blocks ' +
      'or `coverage --no-jsdoc --json` for missing documentation. Verify the path, scope and match count ' +
      'on stdout. A successful exit can include zero matches. Preview edits without `--fix`. ' +
      'For requested edits, repeat the verified command once with `--fix`, then re-query and inspect the diff.',
    audience:
      'Use `order --json` before moving tags. Indexes start at zero per block. Source lines start at one. ' +
      'Use a single file with `add --line`. The `describe` command ignores block filters. ' +
      'Quote text and use `\\n` for line breaks. Save JSON such as `{"set":["param={string} query - Search text."]}` ' +
      'in a temporary directory. Preview with `--ops "$work/search.json"`. Check each parameter name and type after editing. Follow the project’s release policy.',
    docs: 'docs/v1/bin/JsDoc-Manager.md',
    examples: [
      {
        comment: 'Find missing blocks for directly exported functions',
        command:
          'npx tiny-jsdoc src/math.mjs coverage --no-jsdoc --kind function --top-level --modifier export --json',
      },
      {
        comment: 'Check one method of a top-level class',
        command:
          "npx tiny-jsdoc src/math.mjs coverage --no-jsdoc --kind method --in Calculator --depth 1 --name '/^add$/' --json",
      },
      {
        comment: 'Inspect a declaration by anchored name (substitute the real file and name)',
        command: "npx tiny-jsdoc src/math.mjs list --name '/^sum$/' --json",
      },
      {
        comment: 'Read tag positions before a move or swap',
        command: "npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --json",
      },
      {
        comment: 'Preview a stable priority order',
        command: "npx tiny-jsdoc src/math.mjs order --name '/^sum$/' --priority param,returns",
      },
      {
        comment: 'Fail the build when a recognized declaration is undocumented',
        command: 'npx tiny-jsdoc src coverage --check',
      },
    ],
  },
  'tiny-trace-usage': {
    summary: 'Trace static dependencies. Add --follow-external to inspect installed packages.',
    usage: 'npx tiny-trace-usage <file...> [--function <name>] [--follow-external] [options]',
    description:
      'Start with an explicit entry file and an exact top-level name. The tracer reads source ' +
      'without executing it. By default, traversal stops at package imports. Use --follow-external ' +
      'with text, full JSON or JSON trees, or pass followExternal: true to traceUsage(). ' +
      'Search separately for callers.',
    audience:
      'For AI agents, check the exit code before parsing JSON stdout. Keep stderr separate. ' +
      'Use --json for source and ranges or --json --tree for nested dependencies grouped by file. ' +
      'Tree nodes contain name, type, file and tree. Verify unresolved imports before editing. ' +
      'Check files[] for package declarations. The internal file count excludes package files. ' +
      'An incomplete graph cannot prove that code is unused.',
    docs: 'docs/v1/bin/TraceUsage.md',
    examples: [
      {
        comment: 'Trace all top-level declarations',
        command: 'npx tiny-trace-usage src/index.mjs',
      },
      {
        comment: 'Trace one declaration and its dependencies',
        command: 'npx tiny-trace-usage src/index.mjs --function example1',
      },
      {
        comment: 'Machine readable report',
        command: 'npx tiny-trace-usage src/index.mjs -f example1 --json',
      },
      {
        comment: 'Inspect installed package dependencies in a text report',
        command:
          'npx tiny-trace-usage src/index.mjs -f example1 --follow-external --only files,imports',
      },
      {
        comment: 'Trace typed dependencies grouped by file',
        command: 'npx tiny-trace-usage src/index.mjs -f example1 --json --tree',
      },
    ],
  },
};

/**
 * Merges `package.json#bin` with {@link CLI_METADATA}.
 *
 * The featured command (the first key of `CLI_METADATA`) always comes first, so
 * the most useful binary is the one a reader sees. Unknown binaries are kept and
 * rendered with the information that `package.json` alone can provide.
 *
 * @param {Record<string, string>} [bin] - The `bin` field of `package.json`.
 * @param {(absolutePath: string) => string} toLink - Builds a link relative to the output dir.
 * @param {(absolutePath: string) => boolean} exists - File existence check.
 * @param {string} root - Absolute repository root.
 * @returns {Array<{ name: string, target: string, summary: string, usage: string, description: string, docs: string|null, docsLink: string|null, examples: { comment: string, command: string }[] }>} The binaries, featured first.
 */
function resolveBins(bin, toLink, exists, root) {
  const featured = Object.keys(CLI_METADATA);
  const names = Object.keys(bin || {}).sort((a, b) => {
    const rankA = featured.indexOf(a);
    const rankB = featured.indexOf(b);
    return (
      (rankA === -1 ? Number.MAX_SAFE_INTEGER : rankA) -
        (rankB === -1 ? Number.MAX_SAFE_INTEGER : rankB) || a.localeCompare(b)
    );
  });

  return names.map((name) => {
    const target = bin[name];
    const meta = CLI_METADATA[name] || {};
    const docsPath = meta.docs ? join(root, meta.docs) : null;
    const hasDocs = !!docsPath && exists(docsPath);

    return {
      name,
      target,
      summary: meta.summary || `Runs \`${target}\`.`,
      usage: meta.usage || `npx ${name}`,
      description: meta.description || `Runs \`${target}\`.`,
      audience: meta.audience || null,
      docs: hasDocs ? meta.docs : null,
      docsLink: hasDocs ? toLink(docsPath) : null,
      examples: meta.examples || [],
    };
  });
}

/**
 * Formats a byte count using binary units.
 *
 * @param {number} bytes - The value in bytes.
 * @returns {string} A human readable size, e.g. `12.3 kB`.
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  const units = ['B', 'kB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Collapses whitespace and trims a string to a single readable line.
 *
 * @param {string} value - The raw text.
 * @param {number} [maxLength=280] - Maximum length before the text is cut.
 * @returns {string} The normalized text.
 */
function toOneLine(value, maxLength = 280) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  if (lastStop > maxLength * 0.5) return cut.slice(0, lastStop + 1).trim();
  return `${cut.trimEnd()}…`;
}

/**
 * Escapes the characters that would break a Markdown table cell.
 *
 * @param {string} value - The raw cell content.
 * @returns {string} The escaped content.
 */
function escapeCell(value) {
  return String(value || '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/**
 * Converts a path to the POSIX separators used by every generated file.
 *
 * @param {string} value - The path to normalize.
 * @returns {string} The POSIX path.
 */
function toPosix(value) {
  return value.split(sep).join(posix.sep);
}

/**
 * Normalizes a `package.json` path into the format used by `api.json`.
 *
 * Every path is relative to the package root and never starts with `./`, so it
 * can be passed straight to `path.join(packageRoot, value)` without producing
 * `dist/dist/...` or `././dist/...`.
 *
 * @param {string|null|undefined} value - The raw path from `package.json`.
 * @returns {string|null} The normalized path, or `null`.
 */
function normalizePath(value) {
  if (!value) return null;
  return value.replace(/^\.\//, '');
}

/**
 * Recursively lists files inside a directory.
 *
 * @param {string} dir - Absolute directory path.
 * @param {string[]} [extensions] - Optional extension allow list.
 * @returns {string[]} Absolute file paths.
 */
function listFiles(dir, extensions) {
  if (!existsSync(dir)) return [];
  const output = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      output.push(...listFiles(fullPath, extensions));
    } else if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
      output.push(fullPath);
    }
  }
  return output;
}

/**
 * Extracts the exported symbol names from a source file.
 *
 * @param {string|null} filePath - Absolute path to the source file.
 * @param {Set<string>} [seen] Files already visited through wildcard re-exports.
 * @returns {string[]} The exported symbol names.
 */
function readSymbols(filePath, seen = new Set()) {
  if (!filePath || seen.has(filePath) || !existsSync(filePath)) return [];
  seen.add(filePath);

  let source = '';
  try {
    source = readFileSync(filePath, 'utf8');
  } catch {
    return [];
  }

  const symbols = new Set();
  const commandApi = filePath.includes(join('v1', 'bin') + sep);
  const exportedRegex = commandApi
    ? /^export\s+(?:default\s+)?(?:async\s+)?(?:class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/gm
    : /export\s+(?:default\s+)?(?:abstract\s+)?(?:class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  let match = exportedRegex.exec(source);
  while (match) {
    symbols.add(match[1]);
    match = exportedRegex.exec(source);
  }

  // Include named re-exports from the command API barrels.
  if (commandApi) {
    for (const match of source.matchAll(/^export\s+\*\s+from ['"](\.\/[^'"]+)['"]/gm)) {
      const target = resolve(filePath, '..', match[1]);
      for (const name of readSymbols(target, seen)) symbols.add(name);
    }
    for (const match of source.matchAll(/^export\s*\{([^}]+)\}/gm)) {
      for (const item of match[1].split(',')) {
        const name = item
          .trim()
          .split(/\s+as\s+/)
          .pop();
        if (name && name !== 'default') symbols.add(name);
      }
    }
  }
  if (symbols.size) return [...symbols];

  // Fall back to the top level declarations when the file has no `export` keyword
  // (the barrel modules re-export them, so they are still public).
  const declaredRegex =
    /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|function)\s+([A-Za-z_$][\w$]*)/gm;
  let declared = declaredRegex.exec(source);
  while (declared) {
    symbols.add(declared[1]);
    declared = declaredRegex.exec(source);
  }

  return [...symbols];
}

/**
 * Extracts a short summary from a Markdown documentation file.
 *
 * @param {string|null} filePath - Absolute path to the Markdown file.
 * @returns {string} A single line summary, or an empty string.
 */
function readDocSummary(filePath) {
  if (!filePath || !existsSync(filePath)) return '';

  let source = '';
  try {
    source = readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }

  const withoutCode = source.replace(/```[\s\S]*?```/g, '');
  const paragraph = [];

  for (const rawLine of withoutCode.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      if (paragraph.length) break;
      continue;
    }
    // Keep the release note added by the documentation scripts out of search summaries.
    if (!paragraph.length && /^> 🏷️ \*\*Since v\S+\*\*$/.test(line)) continue;
    // Skip headings, badges, HTML comments and horizontal rules.
    if (/^(#{1,6}\s|\[!\[|<!--|={3,}$|-{3,}$)/.test(line)) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(line);
  }

  const text = paragraph.join(' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  return toOneLine(text, 240);
}

/**
 * Resolves the documentation file that belongs to a public entrypoint.
 *
 * @param {string} docsRoot - Absolute path to `docs/v1`.
 * @param {string} subpath - The export subpath, e.g. `./libs/utils/TinyCloner`.
 * @returns {string|null} The absolute doc path, when it exists.
 */
function resolveDocFile(docsRoot, subpath) {
  if (subpath === '.') {
    const readme = join(docsRoot, 'README.md');
    return existsSync(readme) ? readme : null;
  }
  if (subpath === './coder/Browser') return join(docsRoot, 'coder/TinyCoder.md');
  if (subpath.startsWith('./bin/')) {
    const name = subpath.slice(6).replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
    const command = name === 'fork' ? 'tiny-essentials-fork' : 'tiny-' + name;
    const doc = CLI_METADATA[command]?.docs;
    if (doc) {
      const file = join(docsRoot, '../..', doc);
      if (existsSync(file)) return file;
    }
  }
  const candidate = join(docsRoot, `${subpath.replace(/^\.\//, '')}.md`);
  return existsSync(candidate) ? candidate : null;
}

/**
 * Builds the group name used to organize an entrypoint in the generated docs.
 *
 * @param {string} subpath - The export subpath.
 * @returns {string} The group name.
 */
function resolveGroup(subpath) {
  if (subpath === '.') return 'root';
  const parts = subpath.replace(/^\.\//, '').split('/');
  if (parts[0] === 'libs' && parts.length > 2) return `libs/${parts[1]}`;
  return parts[0];
}

/**
 * Generates the LLM oriented documentation artifacts.
 *
 * @param {Object} [options] - Generator options.
 * @param {string} [options.root] - Repository root. Defaults to `process.cwd()`.
 * @param {string} [options.out] - Output directory. Defaults to `<root>/dist`.
 * @param {boolean} [options.quiet] - Disables the console output.
 * @returns {{ files: string[], entrypoints: number, docs: number }} A summary.
 */
export function buildLlmDocs(options = {}) {
  const root = resolve(options.root || process.cwd());
  const outDir = resolve(options.out || join(root, 'dist'));
  const log = options.quiet ? () => {} : (message) => console.log(message);

  const pkgPath = join(root, 'package.json');
  if (!existsSync(pkgPath)) {
    throw new Error(`package.json not found at "${pkgPath}".`);
  }

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const docsRoot = join(root, 'docs', 'v1');
  const generatedAt = new Date().toISOString();

  mkdirSync(outDir, { recursive: true });

  /**
   * Converts an absolute path into a Markdown link relative to the output dir.
   *
   * `docs/` is published as a sibling of `dist/`, so a link such as
   * `../docs/v1/README.md` is valid inside the published package and must be
   * kept as-is. Links are only dropped when they would escape the package root.
   *
   * @param {string} absolutePath - The file the link points to.
   * @returns {string} A POSIX relative link, always starting with `./` or `../`.
   */
  const toLink = (absolutePath) => {
    const link = toPosix(relative(outDir, absolutePath));
    return link.startsWith('.') ? link : `./${link}`;
  };

  // -------------------------------------------------------------------
  // 1. Collect every public entrypoint declared in package.json#exports
  // -------------------------------------------------------------------
  /** @type {Map<string, any>} */
  const entrypoints = new Map();
  const assets = [];
  const exportMap = pkg.exports || {};

  /**
   * Returns the canonical subpath when `subpath` is an extension alias.
   *
   * `tiny-sync-exports` duplicates every entry that declares `types` with the
   * extension that matches its runtime (`.js`, `.mjs` or `.cjs`). Those keys
   * are not new modules: they resolve to the same file as the key without the
   * extension, so they are folded into the canonical entry instead of being
   * rendered twice.
   *
   * @param {string} subpath - The export key.
   * @returns {string|null} The canonical subpath, or `null` when not an alias.
   */
  const resolveAliasOf = (subpath) => {
    const match = subpath.match(/^(.*)\.(?:m|c)?js$/);
    if (!match) return null;
    return Object.prototype.hasOwnProperty.call(exportMap, match[1]) ? match[1] : null;
  };

  for (const [subpath, target] of Object.entries(exportMap)) {
    if (subpath.includes('*')) {
      assets.push({ subpath, target });
      continue;
    }

    if (resolveAliasOf(subpath)) continue;

    const normalized =
      typeof target === 'string'
        ? { types: null, import: normalizePath(target), require: normalizePath(target) }
        : {
            types: normalizePath(target.types),
            import: normalizePath(target.import),
            require: normalizePath(target.require),
          };

    const importTarget = normalized.import || normalized.require || '';
    const sourcePath = importTarget ? join(root, importTarget.replace(/^dist\//, 'src/')) : null;
    const sourceFile = sourcePath && existsSync(sourcePath) ? sourcePath : null;
    const docFile = resolveDocFile(docsRoot, subpath);

    entrypoints.set(subpath, {
      subpath,
      specifier: subpath === '.' ? pkg.name : `${pkg.name}${subpath.slice(1)}`,
      group: resolveGroup(subpath),
      types: normalized.types,
      import: normalized.import,
      require: normalized.require,
      source: sourceFile ? toPosix(relative(root, sourceFile)) : null,
      doc: docFile ? toPosix(relative(root, docFile)) : null,
      docLink: docFile ? toLink(docFile) : null,
      summary: readDocSummary(docFile),
      symbols: readSymbols(sourceFile),
      aliases: [],
    });
  }

  // Fold every alias into the entry it resolves to, preserving the order the
  // keys appear in `package.json`.
  for (const subpath of Object.keys(exportMap)) {
    const canonical = resolveAliasOf(subpath);
    if (!canonical) continue;
    const entry = entrypoints.get(canonical);
    if (entry) entry.aliases.push(subpath);
  }

  const sorted = [...entrypoints.values()].sort((a, b) => {
    const groupA = GROUP_ORDER.indexOf(a.group.split('/')[0]);
    const groupB = GROUP_ORDER.indexOf(b.group.split('/')[0]);
    const rankA = groupA === -1 ? Number.MAX_SAFE_INTEGER : groupA;
    const rankB = groupB === -1 ? Number.MAX_SAFE_INTEGER : groupB;
    if (rankA !== rankB) return rankA - rankB;
    if (a.group !== b.group) return a.group.localeCompare(b.group);
    return a.subpath.localeCompare(b.subpath);
  });

  /** @type {Map<string, typeof sorted>} */
  const groups = new Map();
  for (const entry of sorted) {
    if (!groups.has(entry.group)) groups.set(entry.group, []);
    groups.get(entry.group).push(entry);
  }

  const docFiles = listFiles(docsRoot, ['.md']).sort();
  const written = [];

  /**
   * Writes a file inside the output directory and records its path.
   *
   * @param {string} fileName - File name relative to the output directory.
   * @param {string} content - File content.
   * @returns {void}
   */
  const emit = (fileName, content) => {
    const target = join(outDir, fileName);
    mkdirSync(resolve(target, '..'), { recursive: true });
    writeFileSync(target, content, 'utf8');
    written.push(fileName);
  };

  const bins = resolveBins(pkg.bin, toLink, existsSync, root);

  // -------------------------------------------------------------------
  // 2. llms.txt — the index
  // -------------------------------------------------------------------
  const llms = [];
  llms.push(`# ${pkg.name}`, '');
  llms.push(
    '> **This is the published package.** The files here describe how to *use*',
    `> \`${pkg.name}\`. To change the library itself, read \`AGENTS.md\` in the`,
    '> repository root instead.',
    '>',
    `> ${toOneLine(pkg.description, 400)}`,
    '',
  );
  llms.push(
    `Version ${pkg.version} · ${sorted.length} entrypoints · ` +
      `${docFiles.length} documentation files · generated ${generatedAt}`,
    '',
  );
  llms.push(
    'Every module below is importable on its own. Prefer the deepest subpath that',
    'solves the problem: it keeps the consumer bundle small and the types precise.',
    '',
  );
  llms.push('## Start here', '');
  llms.push('- [AGENTS.md](./AGENTS.md): how to use this package (read first)');
  llms.push('- [api.json](./api.json): machine readable index of every entrypoint');
  llms.push('- [llms-full.txt](./llms-full.txt): every documentation file in one file');
  const docsReadme = join(docsRoot, 'README.md');
  const docsExports = join(docsRoot, 'Exports.md');
  if (existsSync(docsReadme)) {
    llms.push(`- [Documentation home](${toLink(docsReadme)}): full documentation index`);
  }
  if (existsSync(docsExports)) {
    llms.push(`- [Exports map](${toLink(docsExports)}): every public subpath`);
  }
  llms.push('');

  if (bins.length) {
    llms.push('## Command line', '');
    llms.push(
      'This package also ships executable commands. They run with `npx` and do not need to be',
      'installed globally.',
      '',
      '`tiny-essentials-fork` is only for people **publishing a module or library**. The other',
      'commands are general purpose and work the same in an application or in a library.',
      '',
    );
    for (const bin of bins) {
      const label = bin.docsLink ? `[\`${bin.name}\`](${bin.docsLink})` : `\`${bin.name}\``;
      llms.push(`- ${label}: ${bin.summary}`);
    }
    llms.push('');
  }

  for (const [group, entries] of groups) {
    llms.push(`## ${group === 'root' ? 'Root entrypoints' : group}`, '');
    for (const entry of entries) {
      const label = entry.subpath === '.' ? pkg.name : entry.subpath.replace(/^\.\//, '');
      const name = entry.docLink ? `[\`${label}\`](${entry.docLink})` : `\`${label}\``;
      const alias = entry.aliases.length
        ? ` (also ${entry.aliases.map((item) => `\`${pkg.name}${item.slice(1)}\``).join(', ')})`
        : '';
      llms.push(entry.summary ? `- ${name}: ${entry.summary}${alias}` : `- ${name}${alias}`);
    }
    llms.push('');
  }

  if (assets.length) {
    llms.push('## Assets', '');
    for (const asset of assets) {
      llms.push(`- \`${asset.subpath}\`: wildcard export`);
    }
    llms.push('');
  }

  emit('llms.txt', `${llms.join('\n')}\n`);

  // -------------------------------------------------------------------
  // 3. api.json — machine readable index
  // -------------------------------------------------------------------
  const api = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license || null,
    repository: pkg.repository?.url || pkg.repository || null,
    homepage: pkg.homepage || null,
    generatedAt,
    paths: PATH_LEGEND,
    entrypoints: Object.fromEntries(
      sorted.map((entry) => [
        entry.subpath,
        {
          specifier: entry.specifier,
          group: entry.group,
          summary: entry.summary || null,
          symbols: entry.symbols,
          types: entry.types,
          import: entry.import,
          require: entry.require,
          source: entry.source,
          doc: entry.doc,
          aliases: entry.aliases,
        },
      ]),
    ),
    bins: Object.fromEntries(
      bins.map((bin) => [
        bin.name,
        {
          target: bin.target,
          summary: bin.summary,
          usage: bin.usage,
          description: bin.description,
          audience: bin.audience,
          docs: bin.docs,
          examples: bin.examples,
        },
      ]),
    ),
    assets: assets.map((asset) => asset.subpath),
    docs: {
      index: existsSync(join(docsRoot, 'README.md')) ? 'docs/v1/README.md' : null,
      exports: existsSync(join(docsRoot, 'Exports.md')) ? 'docs/v1/Exports.md' : null,
      files: docFiles.map((file) => toPosix(relative(root, file))),
    },
  };
  emit('api.json', `${JSON.stringify(api, null, 2)}\n`);

  // -------------------------------------------------------------------
  // 4. AGENTS.md — the guide an agent reads before writing code
  // -------------------------------------------------------------------
  const rootEntry = api.entrypoints['.'];
  const agents = [];
  agents.push(`# ${pkg.name} — agent guide`, '');
  agents.push(`> ${toOneLine(pkg.description, 400)}`, '');
  agents.push(
    `This file is generated by \`build/llms.mjs\` for **${pkg.name}@${pkg.version}**.`,
    'It describes the published package. Read it before writing code that imports it.',
    '',
    '> **Looking for how to modify the library?** This is the *consumer* guide.',
    '> The repository root has a different `AGENTS.md` that explains how to work',
    '> on the source, run the build and add a new module.',
    '',
  );

  agents.push('## 1. Install', '');
  agents.push('```bash', `npm install ${pkg.name}`, '```', '');
  agents.push(
    'The package ships ESM (`.mjs`), CommonJS (`.cjs`) and TypeScript declarations',
    '(`.d.mts`). Both `import` and `require` are supported through the `exports` map.',
    '',
  );

  agents.push('## 2. Import rules', '');
  agents.push(
    'Always import from the deepest subpath that exposes what you need. The root',
    'entrypoint re-exports everything and defeats tree-shaking.',
    '',
  );
  agents.push('```js');
  agents.push('// ❌ pulls the whole library');
  agents.push(`import { TinyCloner } from '${pkg.name}';`);
  agents.push('');
  agents.push('// ✅ only the module you need');
  agents.push(`import TinyCloner from '${pkg.name}/libs/utils/TinyCloner';`);
  agents.push('```', '');
  agents.push(
    'Named exports live in the barrel modules (`' + pkg.name + '/basics`,',
    `\`${pkg.name}/regexp\`, \`${pkg.name}/fileManager\`). Everything else is a`,
    'default export of a single class or function.',
    '',
  );

  const aliased = sorted.filter((entry) => entry.aliases.length);
  if (aliased.length) {
    agents.push('## 3. Extension aliases', '');
    agents.push(
      'Every entrypoint below is also published with the extension that matches its',
      'runtime, so a `NodeNext` consumer can write the specifier it would write for a',
      'local file. Both spellings resolve to the same module:',
      '',
      '| Import | Also available as |',
      '| :----- | :---------------- |',
    );
    for (const entry of aliased) {
      const aliases = entry.aliases.map((item) => `\`${item}\``).join(', ');
      agents.push(`| \`${entry.specifier}\` | ${aliases} |`);
    }
    agents.push('');
  }

  agents.push('## 4. Entrypoints', '');
  agents.push('| Import | Symbols | Summary |');
  agents.push('| :----- | :------ | :------ |');
  for (const entry of sorted) {
    const symbols = entry.symbols.length ? entry.symbols.slice(0, 3).join(', ') : '—';
    const summary = escapeCell(entry.summary || '—');
    agents.push(`| \`${entry.specifier}\` | \`${escapeCell(symbols)}\` | ${summary} |`);
  }
  agents.push('');

  let section = 5;
  if (bins.length) {
    agents.push(`## ${section}. Command line`, '');
    agents.push(
      'The package ships executable commands. Run them with `npx`, no global install',
      'required.',
      '',
      '> `tiny-essentials-fork` is only for people **publishing a module or library**;',
      '> an application should import the package normally and ignore it. The other',
      '> commands are general purpose.',
      '',
      'For JS/TS, [choose a command](../docs/v1/README.md#choosing-a-command) and [pair source and JSDoc edits](../docs/v1/bin/Edit.md#pair-source-edits-with-jsdoc).',
      'Select one declaration, inspect its body, preview the source diff, then refresh the JSDoc selection after applying it. Review documentation before --fix. Verify both changes and run tests.',
      '',
      '```bash',
      "npx tiny-jsdoc --prompt src/math.ts list --name '/^next$/' --json",
      'npx tiny-edit --prompt view src/math.ts --json',
      "npx tiny-edit replace src/math.ts --literal --expect 1 --pattern 'return x + 1;' --replacement 'return x + 2;' --dry-run --diff",
      '```',
      '',
    );

    for (const bin of bins) {
      const title = bin.docsLink ? `[\`${bin.name}\`](${bin.docsLink})` : `\`${bin.name}\``;
      agents.push(`### ${title}`, '');
      agents.push(bin.description, '');
      if (bin.audience) agents.push(`> ${bin.audience}`, '');
      agents.push('```bash', bin.usage, '```', '');
      if (bin.examples.length) {
        for (const example of bin.examples) {
          if (example.comment) agents.push(`- ${example.comment}`);
          agents.push('', '```bash', example.command, '```', '');
        }
      }
      agents.push(`Entry point: \`${bin.target}\``, '');
    }

    section += 1;
  }

  agents.push(`## ${section}. Where the code lives`, '');
  agents.push(
    'Every subpath maps to a file inside this package. Paths in `api.json` are',
    'relative to the **package root** (never to `dist/`):',
    '',
    '| Field | Points to |',
    '| :---- | :-------- |',
    ...Object.entries(PATH_LEGEND)
      .filter(([key]) => key !== 'base')
      .map(([key, value]) => `| \`${key}\` | ${value} |`),
    '',
    '```json',
    JSON.stringify({ entrypoints: { '.': rootEntry } }, null, 2),
    '```',
    '',
  );
  agents.push('---', '');
  agents.push(`Generated on ${generatedAt}. Regenerate with \`npm run docs:llm\`.`);
  agents.push('');
  emit('AGENTS.md', `${agents.join('\n')}\n`);

  // -------------------------------------------------------------------
  // 5. llms-full.txt — every documentation file in a single stream
  // -------------------------------------------------------------------
  const full = [];
  full.push(`# ${pkg.name} — full documentation`);
  full.push('');
  full.push(toOneLine(pkg.description, 500));
  full.push('');
  full.push(`Version ${pkg.version} · generated ${generatedAt}`);
  full.push('');

  for (const file of docFiles) {
    const stats = statSync(file);
    full.push('');
    full.push('='.repeat(78));
    full.push(`FILE: ${toPosix(relative(root, file))}`);
    full.push('='.repeat(78));
    full.push('');
    if (stats.size > MAX_INLINE_BYTES) {
      full.push(`[skipped: ${formatBytes(stats.size)} exceeds the inline limit]`);
      full.push('');
      continue;
    }
    full.push(readFileSync(file, 'utf8').trimEnd());
    full.push('');
  }
  emit('llms-full.txt', `${full.join('\n')}\n`);

  const totalBytes = written.reduce((total, file) => {
    const target = join(outDir, file);
    return total + (existsSync(target) && statSync(target).isFile() ? statSync(target).size : 0);
  }, 0);

  log(
    `[llms] ${written.length} artifact(s) written to ${toPosix(relative(process.cwd(), outDir)) || '.'} ` +
      `(${formatBytes(totalBytes)}): ${written.join(', ')}`,
  );

  return { files: written, entrypoints: sorted.length, docs: docFiles.length };
}

/**
 * Minimal CLI wrapper.
 *
 * @returns {void}
 */
function main() {
  const args = process.argv.slice(2);
  const options = { quiet: false };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--root') options.root = args[(index += 1)];
    else if (arg === '--out') options.out = args[(index += 1)];
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node build/llms.mjs [--root <dir>] [--out <dir>] [--quiet]');
      return;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  buildLlmDocs(options);
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  try {
    main();
  } catch (error) {
    console.error(`[llms] ${error.message}`);
    process.exit(1);
  }
}
