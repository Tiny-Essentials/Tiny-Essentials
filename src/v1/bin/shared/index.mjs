#!/usr/bin/env node
/**
 * @fileoverview Entry point of the internal helpers shared by the binaries.
 *
 * Nothing here is published: the folder is not listed in `package.json#exports`
 * and it is not a binary. It exists so that `tiny-jsdoc`, `tiny-check-since`,
 * `tiny-remove-since` and `tiny-trace-usage` stop carrying their own copy of
 * the same four helpers.
 *
 * @version 1.0.0
 */

export { DEFAULT_EXTENSIONS, SKIP_DIRECTORIES, parseExtensions, walk } from './files.mjs';

export { computeLineStarts, createLineLocator, lineOfOffset } from './lines.mjs';

export {
  KIND_ALIASES,
  filterQuery,
  isEmptyQuery,
  matchesName,
  matchesQuery,
  normalizeKind,
  normalizeKinds,
} from './query.mjs';
