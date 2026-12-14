#!/usr/bin/env node
/**
 * @fileoverview Resolves the specifier of an `import`/`export ... from` into a
 * file on disk and classifies it as internal, external or builtin.
 *
 * The resolver never runs the module, it only mimics the Node resolution
 * algorithm for the cases that matter to the tracer:
 *
 * - relative and absolute paths, with or without extension;
 * - directory imports, resolved through `index.*`;
 * - bare specifiers, resolved through `node_modules` (external);
 * - `node:` builtins (external).
 *
 * @version 1.0.0
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { isJsonObject } from '../../basics/objChecker.mjs';

/**
 * Extensions tried when the specifier has none.
 * @since — v1.30.6
 */
export const RESOLVE_EXTENSIONS = ['.mjs', '.js', '.cjs', '.mts', '.cts', '.ts', '.jsx', '.tsx'];

/**
 * Normalizes a user supplied extension list.
 *
 * Accepts `['.mjs', 'js']`, `['.mjs,js']` or `undefined` and always returns a
 * de-duplicated list where every entry starts with a dot. An empty result falls
 * back to {@link RESOLVE_EXTENSIONS}, so `--ext ""` never disables resolution.
 *
 * @param {string[] | string | undefined} extensions - File extensions to include.
 * @returns {string[]} - Normalized file extensions.
 * @since — v1.30.6
 */
export function normalizeExtensions(extensions) {
  const list = (Array.isArray(extensions) ? extensions : [extensions])
    .filter((entry) => typeof entry === 'string')
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => (entry.startsWith('.') ? entry : `.${entry}`));

  return list.length > 0 ? [...new Set(list)] : [...RESOLVE_EXTENSIONS];
}

/** `true` for a specifier that points to a Node builtin. */
const BUILTINS = new Set(builtinModules);

/**
 * Checks whether the entry is a file.
 * @param {string} value - Value to test.
 * @returns {boolean} - Whether the entry is a file.
 */
function isFile(value) {
  try {
    return statSync(value).isFile();
  } catch {
    return false;
  }
}

/**
 * Checks whether the entry is a directory.
 * @param {string} value - Value to test.
 * @returns {boolean} - Whether the entry is a directory.
 */
function isDirectory(value) {
  try {
    return statSync(value).isDirectory();
  } catch {
    return false;
  }
}

/**
 * `true` when the specifier points to a package instead of a file.
 *
 * @param {string} specifier - Module specifier to resolve.
 * @returns {boolean} - `true` when the specifier points to a package instead of a file.
 * @since — v1.30.6
 */
export function isBareSpecifier(specifier) {
  return !specifier.startsWith('.') && !isAbsolute(specifier) && !specifier.startsWith('node:');
}

/**
 * Name of the package that owns a bare specifier (`@scope/name` or `name`).
 *
 * @param {string} specifier - Module specifier to resolve.
 * @returns {string} - Package name extracted from the module specifier.
 * @since — v1.30.6
 */
export function packageName(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/**
 * `true` when the specifier is a Node builtin.
 *
 * @param {string} specifier - Module specifier to resolve.
 * @returns {boolean} - `true` when the specifier is a Node builtin.
 * @since — v1.30.6
 */
export function isBuiltin(specifier) {
  return specifier.startsWith('node:') || BUILTINS.has(specifier);
}

/**
 * Resolves a specifier relative to `fromFile`.
 *
 * @param {string} specifier - Module specifier to resolve.
 * @param {string} fromFile - From file used by `resolveSpecifier`.
 * @param {string[]} [extensions] Extensions tried when the specifier has none.
 * @returns {string | null} The absolute path or `null` when it cannot be found.
 * @since — v1.30.6
 */
export function resolveSpecifier(specifier, fromFile, extensions = RESOLVE_EXTENSIONS) {
  if (isBuiltin(specifier)) return null;
  if (!specifier.startsWith('.') && !isAbsolute(specifier)) return null;

  const base = isAbsolute(specifier) ? specifier : resolve(dirname(fromFile), specifier);
  const candidates = [base, ...extensions.map((ext) => `${base}${ext}`)];

  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }

  if (isDirectory(base)) {
    for (const ext of extensions) {
      const index = join(base, `index${ext}`);
      if (isFile(index)) return index;
    }
  }

  return null;
}

/**
 * Finds the `package.json` of the package that owns `file`, walking up until the
 * `node_modules` boundary.
 *
 * @param {string} file - Path of the file being processed.
 * @returns {string | null} - Nearest owning manifest path or `null` if none was found.
 * @since — v1.30.6
 */
export function findPackageJson(file) {
  let current = dirname(file);

  for (;;) {
    const candidate = join(current, 'package.json');
    if (isFile(candidate)) return candidate;

    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Reads the `name` field of a `package.json`.
 *
 * @param {string} packageJson - Package json used by `readPackageName`.
 * @returns {string | null} - The `name` field of a `package.json`.
 * @since — v1.30.6
 */
export function readPackageName(packageJson) {
  try {
    const data = JSON.parse(readFileSync(packageJson, 'utf8'));
    return typeof data.name === 'string' ? data.name : null;
  } catch {
    return null;
  }
}

/**
 * `true` when the path lives inside a `node_modules` folder.
 *
 * @param {string} file - Path of the file being processed.
 * @returns {boolean} - `true` when the path lives inside a `node_modules` folder.
 * @since — v1.30.6
 */
export function isNodeModulePath(file) {
  return file.split(/[\\/]/).includes('node_modules');
}

/**
 * Look for explicit ESM entries before falling back to Node's require resolver.
 * Resolution reads manifests only and never loads package code.
 * @param {string} specifier
 * @param {string} fromFile
 * @param {string[]} extensions
 * @returns {string | null}
 */
function resolvePackage(specifier, fromFile, extensions) {
  const lookup = createRequire(fromFile).resolve;
  const name = packageName(specifier);
  const key = '.' + specifier.slice(name.length);
  try {
    for (const directory of lookup.paths(specifier) ?? []) {
      const folder = join(directory, name);
      if (!isDirectory(folder)) continue;
      const manifest = join(folder, 'package.json');
      const pkg = isFile(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : {};
      let entry = pkg.exports?.[key] ?? (key === '.' ? pkg.exports : undefined);
      while (isJsonObject(entry)) entry = entry.node ?? entry.import ?? entry.default;
      if (pkg.exports == null) {
        entry = key === '.' ? (pkg.module ?? pkg.main ?? './index') : key;
        if (entry && !entry.startsWith('.')) entry = './' + entry;
      }
      if (entry?.startsWith('./') && !entry.split('/').includes('..')) {
        const file = resolveSpecifier(entry, manifest, extensions);
        if (file) return file;
      }
      break;
    }
    return lookup(specifier);
  } catch {
    return null;
  }
}

/**
 * Describes how a specifier should be reported.
 *
 * @typedef {Object} ResolvedImport
 * @property {string} specifier The raw specifier, as written in the source.
 * @property {'internal' | 'external' | 'builtin' | 'unresolved'} kind
 * @property {string | null} file Absolute path when the target exists on disk.
 * @property {string} display Path used by the report.
 */

/**
 * Resolves a specifier and returns everything the report needs to describe it.
 *
 * @param {string} specifier - Module specifier to resolve.
 * @param {string} fromFile - From file used by `describeSpecifier`.
 * @param {string[]} [extensions] Extensions tried when the specifier has none.
 * @param {boolean} [followExternal] Resolve bare imports from the importing file.
 * @returns {ResolvedImport} - Description of the module reference.
 * @since — v1.30.6
 */
export function describeSpecifier(
  specifier,
  fromFile,
  extensions = RESOLVE_EXTENSIONS,
  followExternal = false,
) {
  if (isBuiltin(specifier)) {
    return {
      specifier,
      kind: 'builtin',
      file: null,
      display: `@node:${specifier.replace(/^node:/, '')}`,
    };
  }

  if (isBareSpecifier(specifier)) {
    const name = packageName(specifier);
    const file = followExternal ? resolvePackage(specifier, fromFile, extensions) : null;
    return { specifier, kind: 'external', file, display: `@node_modules/${name}` };
  }

  const file = resolveSpecifier(specifier, fromFile, extensions);

  if (!file) {
    return { specifier, kind: 'unresolved', file: null, display: specifier };
  }

  if (isNodeModulePath(file)) {
    const packageJson = findPackageJson(file);
    const name = packageJson ? readPackageName(packageJson) : null;
    return {
      specifier,
      kind: 'external',
      file,
      display: `@node_modules/${name ?? packageName(specifier)}`,
    };
  }

  return { specifier, kind: 'internal', file, display: file };
}

/**
 * `true` when the file exists and can be read as a module.
 *
 * @param {string} file - Path of the file being processed.
 * @returns {boolean} - `true` when the file exists and can be read as a module.
 * @since — v1.30.6
 */
export function exists(file) {
  return existsSync(file);
}

/**
 * Extension of a file, used to decide whether it can be parsed.
 *
 * @param {string} file - Path of the file being processed.
 * @returns {string} - File extension extracted from the path.
 * @since — v1.30.6
 */
export function extensionOf(file) {
  return extname(file);
}
