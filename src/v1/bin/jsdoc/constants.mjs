#!/usr/bin/env node
/**
 * @fileoverview Shared constants for the JSDoc manager.
 *
 * Everything here is data: the regexes that recognise a declaration, the folders
 * that are never scanned and the tags that take a name. Keeping them in one place
 * makes the rest of the tool read like prose.
 *
 * @version 1.0.0
 */

/**
 * Version of the command, printed by `--version`.
 * @since — v1.30.3
 */
export const VERSION = '1.0.0';

/**
 * `true` while the command is published as a beta.
 *
 * A beta build prints a warning on every run and exposes `--beta`, so a script
 * can detect it, but it never changes the exit code: the tool is safe to use,
 * the flag only tells the user that the interface may still change.
 * @since — v1.30.3
 */
export const BETA = true;

/**
 * Suffix appended to the version, e.g. `1.0.0-beta`.
 * @since — v1.30.3
 */
export const VERSION_SUFFIX = BETA ? '-beta' : '';

// The file discovery constants live in `../shared/fileDefaults.mjs` so that every
// binary in `src/v1/bin` agrees on them. Re-exported here for compatibility.
export { DEFAULT_EXTENSIONS, SKIP_DIRECTORIES } from '../shared/fileDefaults.mjs';

/**
 * Matches a top-level declaration we care about.
 * @since — v1.30.3
 */
export const DECL =
  /^(export\s+)?(default\s+)?(?:declare\s+)?(?:abstract\s+)?(async\s+)?(class|function|const|let|var|interface|type)(?:\s*\*\s*|\s+)([A-Za-z_$][\w$]*)/;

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
 * @since — v1.30.3
 */
export const MEMBER =
  /^([ \t]+)(?:(?:public|private|protected|abstract|override)\s+)*(?:(static)\s+)?(?:(async)\s+)?(?:(get|set)\s+)?(\*)?\s*(#?[A-Za-z_$][\w$]*)\s*(?:<[^>]+>\s*)?(\(|=|;)/;

/**
 * Tags whose first token after the type is a name.
 *
 * Used by the parser to split `@param {string} value - description` into
 * `{ type: 'string', name: 'value', description: 'description' }` instead of
 * treating the name as part of the description.
 * @since — v1.30.3
 */
export const NAMED_TAGS = new Set([
  'param',
  'arg',
  'argument',
  'property',
  'prop',
  'template',
  'typedef',
  'callback',
  'event',
  'fires',
  'emits',
  'this',
  'satisfies',
  'name',
  'alias',
  'borrows',
  'lends',
  'mixes',
  'mixin',
  'requires',
  'module',
  'memberof',
  'extends',
  'augments',
  'class',
  'constructor',
  'function',
  'func',
  'method',
  'var',
  'constant',
  'const',
  'let',
  'type',
  'enum',
  'namespace',
  'interface',
  'implements',
  'author',
  'license',
  'copyright',
  'todo',
  'file',
  'fileoverview',
  'exports',
  'default',
  'readonly',
  'abstract',
  'virtual',
  'override',
  'sealed',
  'static',
  'async',
  'generator',
  'global',
  'ignore',
  'inner',
  'instance',
  'kind',
  'listens',
  'package',
  'private',
  'protected',
  'public',
  'summary',
  'variation',
  'see',
  'link',
  'example',
]);

/**
 * Tags that carry a version, in the order they are read.
 * @since — v1.30.3
 */
export const VERSION_TAGS = ['since', 'version'];

/**
 * Default tag order used when a block is created from scratch.
 * @since — v1.30.3
 */
export const DEFAULT_TAG_ORDER = [
  'template',
  'typedef',
  'callback',
  'param',
  'returns',
  'throws',
  'yields',
  'example',
  'see',
  'since',
  'deprecated',
];
