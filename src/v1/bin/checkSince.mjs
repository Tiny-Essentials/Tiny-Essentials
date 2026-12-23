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
 *   tiny-check-since <dir>               # report the symbols that are missing @since
 *   tiny-check-since <dir> --json        # machine readable report
 *   tiny-check-since <dir> --fix         # backfill the missing tags from git history
 *   tiny-check-since <dir> --fix --dry-run  # show what --fix would change
 *   tiny-check-since <dir> --members     # also check class methods and accessors
 *
 * The folder defaults to the current working directory.
 *
 * Options:
 *   --cwd <dir>       Folder to scan. Default: the current working directory.
 *   --src <dir>       Only scan this sub folder of --cwd.
 *   --ext <list>      Comma separated extensions. Default: .mjs,.js,.cjs,.mts,.ts,.cts,.md,.markdown
 *   Markdown          One HTML release comment after the title (--kind markdown).
 *   --markdown-format <text>  Markdown only. Example: "**Since v{version}**"
 *   --members         Also check the functions declared inside every class: methods,
 *                     static methods and get/set accessors, private (#name) included.
 *                     Class fields are ignored. Off by default so existing projects
 *                     keep passing while they are migrated.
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
 * Class members follow one extra rule: a member can never be older than the class
 * that owns it. When the member and the class were introduced by the same commit
 * (or when the member is older than the class, which happens after a rename) the
 * class version wins. A member that does not belong to any release yet receives the
 * version being prepared, exactly like a top-level symbol.
 *
 * @version 1.2.1
 */

import { observe, binEvents } from './BinEvents.mjs';

/**
 * EventEmitter for checkSince plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.checkSince;
import { isMarkdown, markdownHeader, validateMarkdownFormat } from './shared/markdownSince.mjs';
import { createProgress } from './shared/progress.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';

import { isEmptyQuery, matchesQuery } from './shared/query.mjs';
import { createStyle } from './shared/style.mjs';

/** Version of this command, printed by `--version`. */
const VERSION = '1.2.1';

/**
 * Shared state used to resolve the release that introduced a symbol.
 *
 * @typedef {Object} SinceContext
 * @property {(args: string[], cwd?: string) => string} git Runs `git` with the given arguments.
 * @property {string} root Repository root.
 * @property {string} fallbackVersion Version used when git has no answer.
 * @property {Map<string, string|null>} tagCache Cache of `commit -> first tag`.
 * @property {Map<string, string|null>} commitCache Cache of `file::needle -> commit`.
 */

const SINCE = '@since';

/**
 * Opt-in marker that forces a `@since` on the declaration right below it, even
 * when the declaration would not be picked by the rules above (not exported,
 * private, a class field, ...).
 */
const FORCE = '@force-tiny-check-since';

/**
 * `true` when `text` contains a real `@force-tiny-check-since` directive.
 *
 * The marker has to be the first thing in the comment line (`// @force-...`,
 * `* @force-...`, `/* @force-... *\/`), so a mention in the middle of a
 * sentence — like the one in the `SymbolInfo` typedef — is not mistaken for a
 * real opt in.
 *
 * @param {string} text - Text for `hasForceDirective`.
 * @returns {boolean} - `true` when `text` contains a real `@force-tiny-check-since` directive.
 */
function hasForceDirective(text) {
  return text.split('\n').some((line) => {
    const body = line
      .trim()
      .replace(/^\/\*+/, '')
      .replace(/^\/\//, '')
      .replace(/^\*+/, '')
      .trim();

    return body === FORCE || body.startsWith(`${FORCE} `) || body.startsWith(`${FORCE}\t`);
  });
}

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

/** Matches a top-level declaration we care about. */
const DECL =
  /^(export\s+)?(default\s+)?(async\s+)?(class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/;

/**
 * Matches `class X extends Y`, capturing the parent class name.
 *
 * A class that extends another one is only reachable when the parent is, so the
 * chain has to be followed to know whether the child is part of the public API.
 */
const EXTENDS = /^class\s+([A-Za-z_$][\w$]*)\s+extends\s+([A-Za-z_$][\w$]*)/;

/**
 * Matches a class member declaration.
 *
 * 1. indentation
 * 2. `static`
 * 3. `async`
 * 4. `get` / `set`
 * 5. `*` (generator)
 * 6. member name
 * 7. terminator: `(`, `=` or `;`
 */
const MEMBER =
  /^([ \t]+)(?:(static)\s+)?(?:(async)\s+)?(?:(get|set)\s+)?(\*)?\s*(#?[A-Za-z_$][\w$]*)\s*(\(|=|;)/;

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

/**
 * Compares the numeric components of two versions.
 * @param {string} a - First input for `cmpVersion`.
 * @param {string} b - Second input for `cmpVersion`.
 */
const cmpVersion = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

/**
 * Throws an error with the supplied diagnostic.
 * @param {string} message - Message for `fail`.
 */
function fail(message) {
  const error = /** @type {NodeJS.ErrnoException} */ (new Error(message));
  error.code = 'ESINCECHECK';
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
      if (IGNORED_PATHS.some((pattern) => pattern.test(full))) continue;
      out.push(full);
    }
  }
  return out;
}

/**
 * Names the file exports, either inline (`export class X`) or through a barrel
 * (`export { a, b }` / `export default X`).
 *
 * @param {string} source - Source text to inspect.
 * @returns {Set<string>} - Names exposed by the module.
 */
function exportedNames(source) {
  const names = new Set();

  for (const match of source.matchAll(
    /^export\s+(?:default\s+)?(?:async\s+)?(?:class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(match[1]);
  }

  for (const match of source.matchAll(/^export\s*\{([^}]*)\}(?!\s*from\b)/gm)) {
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .shift()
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
 * Replaces the contents of comments, strings, template literals and regular
 * expressions with spaces, keeping every offset and every newline in place.
 *
 * Brace counting and member detection then become a matter of walking the result.
 *
 * @param {string} source - Source text to inspect.
 * @returns {string} - Source with non-code regions masked.
 */
function stripNonCode(source) {
  const out = source.split('');
  const length = source.length;

  const blank = (from, to) => {
    for (let i = from; i < to && i < length; i += 1) {
      if (out[i] !== '\n') out[i] = ' ';
    }
  };

  const isRegexStart = (index) => {
    let cursor = index - 1;
    while (cursor >= 0 && /\s/.test(source[cursor])) cursor -= 1;
    if (cursor < 0) return true;
    if ('(,=:[!&|?{};+-*%~^<>'.includes(source[cursor])) return true;
    const before = source.slice(Math.max(0, cursor - 10), cursor + 1);
    return /(?:^|[^\w$])(?:return|typeof|instanceof|in|of|new|delete|void|case|do|else|yield|await)$/.test(
      before,
    );
  };

  /**
   * Skips a template literal starting at `start` (the opening backtick) and
   * returns the index just past the closing one.
   *
   * `${ ... }` is scanned recursively so a template nested in a substitution
   * (`` `a${b ? `c` : ''}d` ``) does not close the outer literal, which would
   * leak the rest of the file into the code stream and desynchronise the brace
   * counter.
   *
   * @param {number} start - Start used by `skipTemplate`.
   * @returns {number} - Offset after the template literal.
   */
  const skipTemplate = (start) => {
    let cursor = start + 1;

    while (cursor < length) {
      const current = source[cursor];

      if (current === '\\') {
        cursor += 2;
        continue;
      }

      if (current === '`') return cursor + 1;

      if (current === '$' && source[cursor + 1] === '{') {
        cursor = skipExpression(cursor + 2);
        continue;
      }

      cursor += 1;
    }

    return cursor;
  };

  /**
   * Skips the inside of a `${ ... }` substitution, returning the index just past
   * the closing brace.
   *
   * @param {number} start - Start used by `skipExpression`.
   * @returns {number} - Offset after the expression.
   */
  function skipExpression(start) {
    let cursor = start;
    let depth = 0;

    while (cursor < length) {
      const current = source[cursor];

      if (current === '\\') {
        cursor += 2;
        continue;
      }

      if (current === '`') {
        cursor = skipTemplate(cursor);
        continue;
      }

      if (current === '{') {
        depth += 1;
      } else if (current === '}') {
        if (depth === 0) return cursor + 1;
        depth -= 1;
      }

      cursor += 1;
    }

    return cursor;
  }

  let i = 0;
  while (i < length) {
    const char = source[i];
    const next = source[i + 1];

    if (char === '/' && next === '/') {
      let end = i;
      while (end < length && source[end] !== '\n') end += 1;
      blank(i, end);
      i = end;
      continue;
    }

    if (char === '/' && next === '*') {
      let end = i + 2;
      while (end < length && !(source[end] === '*' && source[end + 1] === '/')) end += 1;
      blank(i, Math.min(end + 2, length));
      i = end + 2;
      continue;
    }

    // A template literal is scanned by `skipTemplate`, which understands the
    // nested `${ ... }` substitutions and the templates inside them.
    if (char === '`') {
      const end = skipTemplate(i);
      blank(i + 1, Math.max(i + 1, end - 1));
      i = end;
      continue;
    }

    if (char === '"' || char === "'") {
      let end = i + 1;
      while (end < length) {
        if (source[end] === '\\') {
          end += 2;
          continue;
        }
        if (source[end] === char) {
          end += 1;
          break;
        }
        if (source[end] === '\n') break;
        end += 1;
      }
      blank(i + 1, Math.max(i + 1, end - 1));
      i = end;
      continue;
    }

    if (char === '/' && isRegexStart(i)) {
      let end = i + 1;
      let inClass = false;
      while (end < length) {
        const current = source[end];
        if (current === '\\') {
          end += 2;
          continue;
        }
        if (current === '\n') break;
        if (current === '[') inClass = true;
        else if (current === ']') inClass = false;
        else if (current === '/' && !inClass) {
          end += 1;
          break;
        }
        end += 1;
      }
      blank(i + 1, Math.max(i + 1, end - 1));
      i = end;
      continue;
    }

    i += 1;
  }

  return out.join('');
}

/**
 * Offsets where every line of `source` starts.
 *
 * @param {string} source - Source text to inspect.
 * @returns {number[]} - Offsets at which each source line begins.
 */
function computeLineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

/**
 * 0-based line index of an absolute offset.
 *
 * @param {number[]} starts - Starts used by `lineOfOffset`.
 * @param {number} offset - Starting offset in the input.
 * @returns {number} - Line number containing the offset.
 */
function lineOfOffset(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * Finds the `{ ... }` that makes up a class body, starting at `from`.
 *
 * @param {string} stripped - Source with non-code regions masked.
 * @param {number} from - From used by `findClassBody`.
 * @returns {{ open: number, close: number } | null} - The result.
 */
function findClassBody(stripped, from) {
  let index = from;
  while (index < stripped.length && stripped[index] !== '{') {
    if (stripped[index] === ';') return null;
    index += 1;
  }
  if (index >= stripped.length) return null;

  const open = index;
  let depth = 0;
  for (let cursor = open; cursor < stripped.length; cursor += 1) {
    if (stripped[cursor] === '{') depth += 1;
    else if (stripped[cursor] === '}') {
      depth -= 1;
      if (depth === 0) return { open, close: cursor };
    }
  }

  return null;
}

/**
 * Locate a standalone comment opener, ignoring delimiters quoted in JSDoc prose.
 * @param {string[]} lines - Lines of source text.
 * @param {number} end - End used by `blockStartAbove`.
 * @returns {number} Opening line or -1 when the block cannot be identified.
 */
function blockStartAbove(lines, end) {
  for (let i = end; i >= 0; i -= 1) {
    if (i !== end && lines[i].includes('*/')) break;
    if (lines[i].trimStart().startsWith('/*')) return i;
  }
  return -1;
}

/**
 * `true` when the declaration at `index` is preceded by a `force check`
 * marker.
 *
 * The whole comment region above the declaration is inspected, so the marker can
 * live in a `//` line, in a block comment, inside the JSDoc of the declaration or
 * in a comment placed between the JSDoc and the declaration.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} index - Source position of the declaration to inspect.
 * @returns {boolean} - `true` when the declaration at `index` is preceded by a `force check` marker.
 */
function isForced(lines, index) {
  let cursor = index - 1;

  while (cursor >= 0) {
    const trimmed = lines[cursor].trim();

    if (trimmed === '') {
      cursor -= 1;
      continue;
    }

    // `// @force-tiny-check-since`, possibly above the JSDoc block.
    if (trimmed.startsWith('//')) {
      if (hasForceDirective(trimmed)) return true;
      cursor -= 1;
      continue;
    }

    // A block comment: check it and keep walking up, the marker may be in a
    // comment that sits above the JSDoc of the declaration.
    if (trimmed.endsWith('*/')) {
      const start = blockStartAbove(lines, cursor);
      if (start < 0) return false;
      if (hasForceDirective(lines.slice(start, cursor + 1).join('\n'))) return true;
      cursor = start - 1;
      continue;
    }

    return false;
  }

  return false;
}

/**
 * Finds the JSDoc block that documents the declaration at `index`.
 *
 * Blank lines and `//` comments between the block and the declaration are
 * skipped, so a `force check` placed below the JSDoc does not
 * hide it (and does not make `--fix` create a second block either).
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} index - Source position of the declaration to inspect.
 * @returns {{ start: number, end: number } | null} - The JSDoc block that documents the declaration at `index`.
 */
function findJsdocAbove(lines, index) {
  let cursor = index - 1;

  while (cursor >= 0) {
    const trimmed = lines[cursor].trim();
    if (trimmed === '' || trimmed.startsWith('//')) {
      cursor -= 1;
      continue;
    }
    break;
  }

  if (cursor < 0 || !lines[cursor].trim().endsWith('*/')) return null;

  const start = blockStartAbove(lines, cursor);
  if (start < 0) return null;

  return { start, end: cursor };
}

/**
 * `true` when the JSDoc block right above `index` already has a `@since` tag.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} index - Source position of the declaration to inspect.
 * @returns {boolean} - `true` when the JSDoc block right above `index` already has a `@since` tag.
 */
function hasSinceAbove(lines, index) {
  const block = findJsdocAbove(lines, index);
  if (!block) return false;

  // The tag has to start the line, otherwise a mention of `@since` in the
  // description (this file documents the tag) would be read as a real one.
  return lines
    .slice(block.start, block.end + 1)
    .some((line) => /^[ \t]*\*?[ \t]*@since\b/.test(line));
}

/**
 * Modifiers carried by a declaration, used by `--modifier`.
 *
 * The list is read from the declaration line itself, so it never disagrees with
 * the source: `export async function a() {}` is `['export', 'async']`.
 *
 * @param {string} line - Line being processed.
 * @returns {string[]} - Declaration modifiers.
 */
function modifiersOf(line) {
  /** @type {string[]} */
  const modifiers = [];

  if (/^\s*export\b/.test(line)) modifiers.push('export');
  if (/^\s*(?:export\s+)?default\b/.test(line)) modifiers.push('default');
  if (/\basync\s/.test(line)) modifiers.push('async');
  if (/^\s*static\b/.test(line)) modifiers.push('static');
  if (/^\s*get\s/.test(line)) modifiers.push('get');
  if (/^\s*set\s/.test(line)) modifiers.push('set');
  if (/^\s*(?:static\s+)?\*/.test(line) || /function\s*\*/.test(line)) {
    modifiers.push('generator');
  }
  if (/(^|[^\w$])#/.test(line)) modifiers.push('private');

  return modifiers;
}

/**
 * Reads the JSDoc block that documents the declaration at `index`.
 *
 * Only what the `--has-jsdoc`, `--has-description` and `--tag-*` filters need is
 * returned: whether the block exists, its description and its tags. A block that
 * only contains tags has an empty description, which is exactly what
 * `--no-description` is looking for.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} index - Source position of the declaration to inspect.
 * @returns {{ hasJsdoc: boolean, description: string, tags: Array<{ tag: string, description: string }> }} - The JSDoc block that documents the declaration at `index`.
 */
function jsdocInfoAbove(lines, index) {
  const block = findJsdocAbove(lines, index);
  if (!block) return { hasJsdoc: false, description: '', tags: [] };

  const body = lines.slice(block.start, block.end + 1);
  const description = [];
  /** @type {Array<{ tag: string, description: string }>} */
  const tags = [];
  /** @type {{ tag: string, description: string } | null} */
  let current = null;

  for (const raw of body) {
    const line = raw
      .replace(/^\s*\/?\*+\/?/, '')
      .replace(/\*\/$/, '')
      .trim();

    if (line.startsWith('@')) {
      const match = line.match(/^@([\w$-]+)\s*([\s\S]*)$/);
      current = {
        tag: match ? match[1] : line.slice(1),
        description: match ? match[2].trim() : '',
      };
      tags.push(current);
      continue;
    }

    if (current) {
      if (line) current.description = `${current.description} ${line}`.trim();
    } else if (line) {
      description.push(line);
    }
  }

  return { hasJsdoc: true, description: description.join(' ').trim(), tags };
}

/**
 * The string used to find the commit that introduced a member.
 *
 * @param {string} kind - Kind used by `memberNeedle`.
 * @param {string} name - Name for `memberNeedle`.
 * @returns {string} - Search string for the member declaration.
 */
function memberNeedle(kind, name) {
  if (kind === 'getter') return `get ${name}`;
  if (kind === 'setter') return `set ${name}`;
  if (kind === 'field') return `${name} =`;
  return `${name}(`;
}

/**
 * A public declaration found by {@link inspectFile}.
 *
 * @typedef {Object} SymbolInfo
 * @property {string} name Name of the declaration.
 * @property {string} kind `class`, `function`, `const`, `method`, `get`, `set`...
 * @property {number} line 1-based line of the declaration.
 * @property {boolean} hasSince `true` when the block above already has `@since`.
 * @property {string|null} parent Name of the class that owns the member.
 * @property {string} needle Text used to find the commit that introduced it.
 * @property {string[]} [modifiers] `export`, `async`, `static`, ... used by `--modifier`.
 * @property {boolean} [hasJsdoc] `true` when the declaration has a JSDoc block.
 * @property {string} [description] Description of the JSDoc block, tags excluded.
 * @property {Array<{ tag: string, description: string }>} [tags] Tags of the block.
 * @property {boolean} [forced] `true` when `@force-tiny-check-since` opted in.
 */

/**
 * Collects the members declared directly inside a class body.
 *
 * @param {Object} options - Configuration for `inspectMembers`.
 * @param {string[]} options.lines - Lines of source text.
 * @param {string[]} options.strippedLines - Stripped lines used by `inspectMembers`.
 * @param {{ open: number, close: number }} options.body - Body used by `inspectMembers`.
 * @param {string} options.className - Class name used by `inspectMembers`.
 * @param {(offset: number) => number} options.lineOf - Line of used by `inspectMembers`.
 * @returns {SymbolInfo[]} - The members declared directly inside a class body.
 */
function inspectMembers({ lines, strippedLines, body, className, lineOf }) {
  const members = [];
  const first = lineOf(body.open) + 1;
  const last = lineOf(body.close);
  let depth = 0;

  for (let index = first; index < last; index += 1) {
    const stripped = strippedLines[index] ?? '';

    if (depth === 0) {
      const match = stripped.match(MEMBER);
      if (match) {
        const name = match[6];
        const accessor = match[4];
        const terminator = match[7];

        const forced = isForced(lines, index);

        // Only functions carry `@since`: fields have no body to document and a
        // class property is an implementation detail, not a callable member.
        // `@force-tiny-check-since` overrides that and documents the field too.
        if ((terminator === '(' && name !== 'constructor') || forced) {
          const kind = accessor || (terminator === '(' ? 'method' : 'field');
          members.push({
            name,
            kind,
            line: index + 1,
            hasSince: hasSinceAbove(lines, index),
            parent: className,
            needle: memberNeedle(kind, name),
            modifiers: modifiersOf(lines[index]),
            ...jsdocInfoAbove(lines, index),
            forced,
          });
        }
      }
    }

    for (const char of stripped) {
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
    }
  }

  return members;
}

/**
 * Names that are part of the public API of a file.
 *
 * A name is reachable when it is exported, or when it is a class connected to an
 * exported class through the `extends` chain, in either direction:
 *
 * ```js
 * class A extends B {} // public: A is public because B is
 * class B extends C {} // public: B is public because C is
 * export { C, A };     // C is exported, so A and B are public too
 * ```
 *
 * Only classes are propagated: a `const` that happens to be used as a parent is
 * an alias, not a declaration of this file. Everything else is private to the
 * module and does not need a `@since`.
 *
 * @param {Set<string>} exported - Exported used by `reachableNames`.
 * @param {Map<string, string>} parents Class name -> parent class name.
 * @param {Set<string>} classes Every class declared in the file.
 * @returns {Set<string>} - Names reachable from the selected declaration.
 */
function reachableNames(exported, parents, classes) {
  const reachable = new Set(exported);

  let changed = true;
  while (changed) {
    changed = false;
    for (const [child, parent] of parents) {
      if (reachable.has(child) === reachable.has(parent)) continue;

      const missing = reachable.has(child) ? parent : child;
      if (!classes.has(missing)) continue;

      reachable.add(missing);
      changed = true;
    }
  }

  return reachable;
}

/**
 * Collects the public declarations of a file and whether they already have `@since`.
 *
 * @param {string} file Absolute path.
 * @param {{ members?: boolean, markdownFormat?: string }} [options] - Configuration for `inspectFile`.
 * @returns {SymbolInfo[]} - The public declarations of a file and whether they already have `@since`.
 * @since — v1.30.0
 */
export function inspectFile(file, options = {}) {
  return observe('checkSince', 'inspectFile', Array.from(arguments), () => {
    const source = readFileSync(file, 'utf8');
    if (isMarkdown(file))
      return [
        markdownHeader(file, source.replace(/^\uFEFF/, '').split(/\r?\n/), options.markdownFormat)
          .symbol,
      ];
    const lines = source.split(EOL);
    const found = [];

    const stripped = stripNonCode(source);
    const strippedLines = stripped.split(EOL);
    const starts = options.members ? computeLineStarts(source) : null;

    // First pass: every top-level declaration, so the `extends` chain can be
    // resolved before deciding what is public.
    const declarations = [];
    const parents = new Map();
    const classes = new Set();

    for (let i = 0; i < lines.length; i += 1) {
      const line = strippedLines[i];
      if (!line || /^\s/.test(line)) continue;
      const match = line.match(DECL);
      if (!match) continue;
      if (IGNORED_DECLARATIONS.some((pattern) => pattern.test(line))) continue;

      const kind = match[4];
      const name = match[5];
      declarations.push({ index: i, kind, name });

      if (kind !== 'class') continue;

      classes.add(name);

      const extended = line.match(EXTENDS);
      if (extended) parents.set(extended[1], extended[2]);
    }

    const reachable = reachableNames(exportedNames(stripped), parents, classes);

    // Second pass: keep only what the module actually publishes, plus whatever the
    // author explicitly opted into with `@force-tiny-check-since`.
    for (const { index, kind, name } of declarations) {
      const forced = isForced(lines, index);
      if (!reachable.has(name) && !forced) continue;

      found.push({
        name,
        kind,
        line: index + 1,
        hasSince: hasSinceAbove(lines, index),
        parent: null,
        needle: `${kind} ${name}`,
        modifiers: modifiersOf(lines[index]),
        ...jsdocInfoAbove(lines, index),
        forced,
      });

      if (kind !== 'class' || !starts) continue;

      const body = findClassBody(stripped, starts[index]);
      if (!body) continue;

      found.push(
        ...inspectMembers({
          lines,
          strippedLines,
          body,
          className: name,
          lineOf: (offset) => lineOfOffset(starts, offset),
        }),
      );
    }

    return found;
  });
}

/**
 * Creates a `git` runner bound to a directory.
 *
 * @param {string} cwd - Working directory for relative paths.
 */
function createGit(cwd) {
  /**
   * Runs Git with the supplied arguments and working directory.
   * @param {string[]} args - Args for `run`.
   * @param {string} [override] Directory to run in, instead of the default.
   * @returns {string} - Standard output from Git.
   */
  const run = (args, override) =>
    execFileSync('git', args, {
      cwd: override || cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });

  return run;
}

/**
 * First release tag that contains `commit`, cached per commit.
 *
 * @param {SinceContext} context - Repository and release information used to resolve versions.
 * @param {string} commit - Commit used by `firstTagFor`.
 * @returns {string|null} - First release tag containing the commit.
 */
function firstTagFor(context, commit) {
  const { git, tagCache } = context;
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
}

/**
 * Commits that added or removed `needle`, oldest first.
 *
 * `--follow` is required so a renamed file keeps its history, but it cannot be
 * combined with `--reverse`: git silently returns an empty history when both are
 * present. The order is therefore reversed in memory instead.
 *
 * @param {(args: string[]) => string} git - Git used by `pickaxeCommits`.
 * @param {string} rel Path of the file, relative to the repository root.
 * @param {string} needle Text passed to `-S`.
 * @returns {string[]} Commit hashes, oldest first.
 */
function pickaxeCommits(git, rel, needle) {
  const run = (follow) => {
    const args = ['log'];
    if (follow) args.push('--follow');
    // Match complete declaration names, including identifiers containing dollars.
    const declaration = /^(class|function|const|let|var) ([\w$]+)$/.exec(needle);
    if (declaration) {
      const name = declaration[2].replaceAll('$', '[$]');
      const pattern = `(^|[^[:alnum:]_$])${declaration[1]}[[:space:]]+${name}([^[:alnum:]_$]|$)`;
      args.push('--pickaxe-regex', `-S${pattern}`);
    } else {
      args.push(`-S${needle}`);
    }
    args.push('--format=%H', '--', rel);

    return git(args).trim().split('\n').filter(Boolean);
  };

  for (const follow of [true, false]) {
    try {
      const commits = run(follow);
      if (commits.length > 0) return commits.reverse();
    } catch {
      // Try the next strategy.
    }
  }

  return [];
}

/**
 * Resolves the release that introduced a declaration.
 *
 * @param {SinceContext} context - Repository and release information used to resolve versions.
 * @param {string} file Absolute path.
 * @param {string} kind - Kind used by `resolveVersion`.
 * @param {string} name - Name for `resolveVersion`.
 * @returns {string|null} - Resolved release version if known.
 */
function resolveVersion(context, file, kind, name) {
  const { git, root, fallbackVersion } = context;
  const rel = relative(root, file);

  if (kind === 'markdown') {
    try {
      const commit = git(['log', '--follow', '--diff-filter=A', '--format=%H', '--', rel])
        .trim()
        .split('\n')
        .at(-1);
      return (commit && firstTagFor(context, commit)) || fallbackVersion;
    } catch {
      // A newly initialized repository has no HEAD yet.
      return fallbackVersion;
    }
  }

  // A new declaration can be added to a file that shipped years ago.
  const commits = pickaxeCommits(git, rel, `${kind} ${name}`);
  return (commits.length > 0 ? firstTagFor(context, commits[0]) : null) || fallbackVersion;
}

/**
 * Resolves the release that introduced a class member.
 *
 * A member can never be older than the class that owns it, so the class version is
 * used as a floor. When the member and the class were introduced by the same commit
 * the class version is returned unchanged.
 *
 * A member that does not belong to any release yet (uncommitted, or committed but
 * not tagged) is part of the version being prepared, so it receives the fallback
 * version — the same rule applied to top-level symbols.
 *
 * @param {SinceContext} context - Repository and release information used to resolve versions.
 * @param {string} file Absolute path.
 * @param {{ name: string, parent: string, needle: string }} entry - Entry for `resolveMemberVersion`.
 * @param {string|null} classVersion - Class version used by `resolveMemberVersion`.
 * @returns {string|null} - First known release containing the member.
 */
function resolveMemberVersion(context, file, entry, classVersion) {
  const { git, root, fallbackVersion, commitCache } = context;
  const rel = relative(root, file);
  const fallback = classVersion || fallbackVersion;

  const firstCommitFor = (needle) => {
    const key = `${rel}::${needle}`;
    if (commitCache.has(key)) return commitCache.get(key);

    const commit = pickaxeCommits(git, rel, needle)[0] || null;

    commitCache.set(key, commit);
    return commit;
  };

  const memberCommit = firstCommitFor(entry.needle);

  // A member without a commit is brand new: it does not belong to any published
  // release yet, so it ships with the version being prepared — exactly like a
  // brand new top-level symbol.
  if (!memberCommit) return fallbackVersion;

  const classCommit = entry.parent ? firstCommitFor(`class ${entry.parent}`) : null;

  // The member was born with the class (or the history is not conclusive):
  // it inherits the class version.
  if (!classCommit || memberCommit === classCommit) return fallback;

  const memberVersion = firstTagFor(context, memberCommit);

  // The commit exists but no release contains it yet: the member is part of the
  // version being prepared.
  if (!memberVersion) return fallbackVersion;

  // A member can never predate its class.
  if (classVersion && cmpVersion(memberVersion, classVersion) <= 0) return classVersion;

  return memberVersion;
}

/**
 * Inserts `@since — vX.Y.Z` in the JSDoc block right above `lineNumber` (1-based).
 *
 * The `lines` array is mutated in place. Callers must apply the insertions of a
 * file from the bottom up, otherwise the line numbers of the remaining symbols
 * become stale after the first splice.
 *
 * @param {string[]} lines - Lines of source text.
 * @param {number} lineNumber - Line number used by `insertSince`.
 * @param {string} version - Version used by `insertSince`.
 * @param {{ create?: boolean }} [options] When `create` is `true` a new JSDoc block is
 *   written for declarations that do not have one yet.
 * @returns {boolean} `true` when the tag was inserted.
 */
function insertSince(lines, lineNumber, version, options = {}) {
  const { create = false } = options;

  const block = findJsdocAbove(lines, lineNumber - 1);

  if (!block) {
    if (!create) return false;

    const target = lines[lineNumber - 1] ?? '';
    const indent = target.match(/^[ \t]*/)[0];
    lines.splice(
      lineNumber - 1,
      0,
      `${indent}/**`,
      `${indent} * ${SINCE} — v${version}`,
      `${indent} */`,
    );
    return true;
  }

  const start = block.start;
  const cursor = block.end;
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
 * Absolute path of the repository root, or `null` when `dir` is not inside one.
 *
 * @param {(args: string[], cwd?: string) => string} git - Git used by `readGitRoot`.
 * @param {string} dir - Directory to inspect.
 * @returns {string | null} - Repository root or `null` outside a Git repository.
 */
function readGitRoot(git, dir) {
  try {
    const root = git(['rev-parse', '--show-toplevel'], dir).trim();
    return root ? resolve(root) : null;
  } catch {
    return null;
  }
}

/**
 * Finds the closest `package.json` between `dir` and the repository root.
 *
 * The walk stops at the git root on purpose: a `package.json` above the
 * repository belongs to another project and would give the wrong version.
 *
 * @param {string} dir - Directory to inspect.
 * @param {string | null} stopAt - Stop at used by `findPackageJson`.
 * @returns {string | null} - Nearest owning manifest path or `null` if none was found.
 */
function findPackageJson(dir, stopAt) {
  let current = resolve(dir);

  for (;;) {
    const candidate = join(current, 'package.json');
    if (existsSync(candidate)) return candidate;

    if (stopAt && current === stopAt) return null;

    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Reads the version used for symbols that are not committed yet.
 *
 * The version in `package.json` always wins over the last git tag: the tag is
 * the release that already shipped, while the manifest is the release being
 * prepared. A symbol that is not committed yet belongs to the latter.
 *
 * The search walks up from `root` and stops at the git root, so a stray
 * `package.json` above the repository is never picked up. When there is no
 * manifest, or none of them declares a version, the last tag is used and
 * `0.0.0` is the final fallback.
 *
 * @param {string} root - Root directory for path resolution.
 * @param {(args: string[]) => string} git - Git used by `readFallbackVersion`.
 * @returns {string} - The version used for symbols that are not committed yet.
 */
function readFallbackVersion(root, git) {
  const gitRoot = readGitRoot(git, root);
  const pkgPath = findPackageJson(root, gitRoot);

  if (pkgPath) {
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
 * Formats a declaration name with its parent and kind.
 * @param {{ parent: string|null, kind: string, name: string }} entry - Entry for `describe`.
 */
function describe(entry) {
  return entry.parent
    ? `${entry.parent}.${entry.name} (${entry.kind})`
    : `${entry.kind} ${entry.name}`;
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
 * @typedef {Object} CheckSinceOptions
 * @property {(update: import('./shared/progress.mjs').ProgressUpdate) => void} [onProgress] Receive percentage changes.
 * @property {string} [cwd] Project root.
 * @property {string} [src] Directory relative to cwd.
 * @property {string[]} [extensions] Source extensions.
 * @property {string} [markdownFormat] Markdown release line with one {version} placeholder.
 * @property {import('./shared/query.mjs').Query} [query] Symbol filters.
 * @property {boolean} [write] Apply changes to disk. Defaults to preview.
 * @property {boolean} [members] Include class members.
 * @property {boolean} [fix] Resolve missing versions from Git before applying or previewing.
 */

/**
 * @typedef {{file:string, line:number, symbol:string, parent:string|null}} SinceLocation
 * @typedef {{progress:import('./shared/progress.mjs').ProgressUpdate[], ok:boolean, missing:Array<SinceLocation & {kind:string}>}} SinceReport
 * @typedef {{progress:import('./shared/progress.mjs').ProgressUpdate[], ok:boolean, dryRun:boolean, changes:Array<SinceLocation & {version:string}>, skipped:number, unresolved:SinceLocation[]}} SinceFixReport
 */

/**
 * Finds undocumented release versions. Writing requires both fix and write.
 * @param {CheckSinceOptions} [options] - Configuration for `checkSince`.
 * @returns {SinceReport | SinceFixReport} - Undocumented release versions.
 * @since — v1.30.9
 */
export function checkSince(options = {}) {
  return observe('checkSince', 'checkSince', Array.from(arguments), (context) => {
    return scanSince(options, createProgress(context, options.onProgress)).report;
  });
}

export default checkSince;

/**
 * Scans declarations for missing release information.
 * @param {CheckSinceOptions} options - Configuration for `scanSince`.
 * @param {ReturnType<typeof createProgress>} progress Progress reporter.
 * @param {(total: number) => void} [onStart] Called before looking up release versions.
 * @param {(entry: SymbolInfo, file: string, version: string) => void} [onChange] Report each insertion immediately.
 */
function scanSince(
  {
    cwd = '.',
    src = '',
    extensions: ext = DEFAULT_EXTENSIONS,
    markdownFormat,
    query = {},
    members = false,
    fix = false,
    write = false,
  },
  progress,
  onStart,
  onChange,
) {
  const dryRun = write !== true;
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
        // Every symbol reported by this command is missing `@since`, so the
        // JSDoc filters are answered from the block that *is* there, if any.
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
  const git = createGit(root);
  let insideWorkTree;
  try {
    insideWorkTree = git(['rev-parse', '--is-inside-work-tree']).trim();
  } catch (error) {
    if (error.code === 'ENOENT') fail('Git executable not found. Check your PATH.');
    if (error.code === 'EACCES' || error.code === 'EPERM') {
      fail(`Permission denied running Git in ${root} (${error.code}).`);
    }
    const detail = error.stderr?.trim() || error.message;
    fail(`Git failed in ${root}: ${detail}`);
  }
  if (insideWorkTree !== 'true') fail(`${root} is not inside a Git working tree.`);

  const files = walk(sourceDir, extensions);
  /** @type {Array<SymbolInfo & {file:string}>} */
  const missing = [];

  let scanned = 0;
  progress.update('check', scanned, files.length);
  for (const file of files) {
    for (const symbol of inspectFile(file, { members, markdownFormat })) {
      if (symbol.hasSince) continue;
      if (!keep(symbol, file)) continue;
      missing.push({ file, ...symbol });
    }
    scanned += 1;
    progress.update('check', scanned, files.length);
  }

  const location = (entry) => ({
    file: relative(root, entry.file),
    line: entry.line,
    symbol: entry.name,
    parent: entry.parent,
  });
  const base = {
    missing,
    files,
    root,
    sourceDir,
    written: 0,
    skipped: 0,
    unresolved: [],
  };
  if (!fix)
    return {
      ...base,
      report: {
        progress: progress.history,
        ok: missing.length === 0,
        missing: missing.map((entry) => ({ ...location(entry), kind: entry.kind })),
      },
    };
  if (!missing.length)
    return {
      ...base,
      report: {
        progress: progress.history,
        ok: true,
        dryRun,
        changes: [],
        skipped: 0,
        unresolved: [],
      },
    };
  onStart?.(missing.length);
  const context = {
    git,
    root,
    fallbackVersion: readFallbackVersion(root, git),
    tagCache: new Map(),
    commitCache: new Map(),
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
  /** @type {SinceFixReport['changes']} */
  const changes = [];

  let resolved = 0;
  for (const [file, entries] of byFile) {
    const source = readFileSync(file, 'utf8');
    const eol = source.includes('\r\n') ? '\r\n' : EOL;
    const bom = isMarkdown(file) && source.startsWith('\uFEFF') ? '\uFEFF' : '';
    const lines = source.slice(bom.length).split(eol);
    let changed = false;

    const ordered = [...entries].sort((a, b) => b.line - a.line);
    for (const entry of ordered) {
      progress.update('resolve', resolved, missing.length);
      resolved += 1;
      const version = entry.parent
        ? resolveMemberVersion(
            context,
            entry.file,
            entry,
            resolveVersion(context, entry.file, 'class', entry.parent),
          )
        : resolveVersion(context, entry.file, entry.kind, entry.name);

      if (!version) {
        unresolved.push(entry);
        continue;
      }
      const create = Boolean(entry.parent) || Boolean(entry.forced);
      if (entry.kind === 'markdown') {
        const { insert, symbol } = markdownHeader(file, lines, markdownFormat);
        const marker =
          markdownFormat?.replace('{version}', () => version) ?? `<!-- ${SINCE} — v${version} -->`;
        if (symbol.description) lines.splice(insert, 0, '', marker);
        else lines.splice(insert, 0, marker, '');
      } else if (!insertSince(lines, entry.line, version, { create })) {
        skipped += 1;
        continue;
      }
      changed = true;
      const change = { ...location(entry), version };
      changes.push(change);
      progress.clear();
      onChange?.(entry, change.file, version);
    }

    if (changed && !dryRun) {
      writeFileSync(file, bom + lines.join(eol));
      written += 1;
    }
  }

  progress.update('resolve', resolved, missing.length);
  return {
    ...base,
    written,
    skipped,
    unresolved,
    report: {
      progress: progress.history,
      ok: !unresolved.length,
      dryRun,
      changes,
      skipped,
      unresolved: unresolved.map(location),
    },
  };
}

/**
 * Runs the command line interface and returns the process exit code.
 *
 * @param {import('./BinEvents.mjs').Invocation} context Active CLI invocation.
 * @returns {number} `0` when every symbol is documented, `1` when something is missing.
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

  const asJson = args.flags.has('--json');
  const fix = args.flags.has('--fix');
  const dryRun = args.flags.has('--dry-run');
  const quiet = args.flags.has('--quiet');
  if (!quiet && !asJson) {
    process.once('exit', () => {
      console.log(`Total time: ${process.uptime().toFixed(3)} s`);
    });
  }
  const members = args.flags.has('--members') || args.flags.has('--class-members');

  // The same query language as `tiny-jsdoc`, applied to the symbols that are
  // about to be reported or written.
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

  // `--no-color` wins; otherwise `createStyle` also honours `NO_COLOR` and the
  // fact that stdout is not a TTY, so a piped report stays plain text.
  const progress = createProgress(
    context,
    undefined,
    asJson ? 'json' : quiet ? 'silent' : 'terminal',
  );
  const style = createStyle(args.flags.has('--no-color') ? false : undefined);
  const log = (...values) => {
    if (!quiet && !asJson) console.log(...values);
  };

  const extensions = (args.values.get('--ext') || DEFAULT_EXTENSIONS.join(',')).split(',');
  const { root, sourceDir, files, missing, report, written, unresolved, skipped } = scanSince(
    {
      cwd: args.values.get('--cwd') || args.positional[0],
      src: args.values.get('--src'),
      extensions,
      markdownFormat: args.values.get('--markdown-format'),
      query,
      members,
      fix,
      write: !dryRun,
    },
    progress,
    (total) => log(style.dim(`Resolving release versions for ${total} public symbol(s)...`)),
    (entry, file, version) => {
      log(
        `${style.status(dryRun ? 'warning' : 'success', dryRun ? 'would add' : 'added')} ${style.bold(`@since \u2014 v${version}`)}  ${style.cyan(`${file}:${entry.line}`)} ${style.dim(`(${describe(entry)})`)}`,
      );
    },
  );
  if (asJson) {
    const { progress: history, ...fields } = report;
    progress.finish({ ...fields, durationMs: Math.round(process.uptime() * 1000) });
    return report.ok ? 0 : 1;
  }
  if (!missing.length) {
    log(
      style.status(
        'success',
        `every public symbol in ${style.cyan(relative(process.cwd(), sourceDir) || '.')} has a ${style.bold('@since')} tag ${style.dim(`(${files.length} files)`)}`,
      ),
    );
    return 0;
  }

  if (!fix) {
    for (const entry of missing) {
      console.error(
        `${style.dim(`${relative(root, entry.file)}:${entry.line}`)}  ${style.yellow(describe(entry))}`,
      );
    }
    console.error(
      `\n${style.status('error', `${style.bold(String(missing.length))} public symbol(s) without ${style.bold('@since')}.`)}`,
    );
    console.error(style.dim('Run with --fix to backfill them from git history.'));
    return 1;
  }

  if (unresolved.length > 0) {
    console.error(`\n${style.status('error', 'Could not resolve a version for:')}`);
    for (const entry of unresolved) {
      console.error(
        `  ${style.cyan(`${relative(root, entry.file)}:${entry.line}`)}  ${style.yellow(describe(entry))}`,
      );
    }
    return 1;
  }

  if (skipped > 0) {
    console.error(
      `\n${style.status('warning', `${skipped} symbol(s) were skipped because they have no JSDoc block to extend.`)}`,
    );
  }

  if (!dryRun) {
    log(`\n${style.status('success', `${style.bold(String(written))} file(s) updated.`)}`);
  }
  return 0;
}

if (isMain(import.meta) && canRun('tiny-check-since')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  try {
    process.exitCode = observe('checkSince', 'cli', process.argv.slice(2), main);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
