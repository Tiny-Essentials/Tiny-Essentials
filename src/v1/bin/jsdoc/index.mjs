#!/usr/bin/env node
/**
 * @fileoverview Public entry point of the JSDoc manager.
 *
 * ```js
 * import { JsdocManager, load, parseSource } from 'tiny-essentials/bin/jsdoc';
 *
 * const manager = await load(['src']);
 * console.log(manager.query({ tag: ['param'] }).length);
 * ```
 *
 * The named exports are the building blocks, so a consumer can use only the part
 * it needs:
 *
 * ```js
 * import { parseFile, matches, renderBlock } from 'tiny-essentials/bin/jsdoc';
 * ```
 *
 * @version 1.0.0
 */

import { binEvents } from '../BinEvents.mjs';

/**
 * EventEmitter for jsdoc plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.jsdoc;
export { JsdocManager, load, parseSource } from './api.mjs';
export { default } from './api.mjs';

// Parser -------------------------------------------------------------------
export { findBlocks, parseBlock, parseFile, parseTag, tagValue, tagsOf } from './parser.mjs';

// Query engine -------------------------------------------------------------
export {
  filterDeclarations,
  filterFiles,
  isEmptyQuery,
  kindOf,
  kindsOf,
  matches,
  matchesDeclaration,
  nameOf,
  normalizeKinds,
  parseTagFilters,
  scopeOf,
} from './filter.mjs';

// Declaration classifier ---------------------------------------------------
export {
  DECLARATION_KINDS,
  KIND_ALIASES,
  classifyDeclaration,
  classifyDeclarationKinds,
  classifyLine,
  classifyLineKinds,
  declarationModifiers,
  declarationName,
  describeDeclaration,
  kindFromTags,
  nextDeclarationLine,
  normalizeKind,
  readDeclaration,
} from './declaration.mjs';

// Lexical scope ------------------------------------------------------------
export {
  ScopeIndex,
  buildScopeIndex,
  classifyHeader,
  clearScopeCache,
  getScopeIndex,
} from './scope.mjs';

export { fixBlock, fixSource, looksLikeProse } from './describe.mjs';

// Writer -------------------------------------------------------------------
export {
  addTemplate,
  applyTagOperations,
  escapeRegExp,
  hasTemplate,
  insertBefore,
  isTemplateUsed,
  removeBlock,
  removeTemplate,
  renameTemplates,
  renderBlock,
  renderTag,
  replaceBlock,
  setDescription,
  sortTags,
  templateNames,
  typeExpressions,
} from './writer.mjs';

// Coverage -----------------------------------------------------------------
export { collectDeclarations, summarize } from './coverage.mjs';

// File discovery -----------------------------------------------------------
export { display, globToRegExp, isGlob, parseExtensions, resolveFiles, walk } from './files.mjs';

// Version helpers ----------------------------------------------------------
export { compareVersions, parseVersion, satisfies } from './version.mjs';

// Output -------------------------------------------------------------------
export {
  blockLocation,
  blockSnippet,
  createColors,
  formatMatches,
  formatSummary,
  lineRange,
  location,
  progressBar,
  toJson,
} from './report.mjs';

// Constants ----------------------------------------------------------------
export {
  BETA,
  DECL,
  DEFAULT_EXTENSIONS,
  DEFAULT_TAG_ORDER,
  MEMBER,
  NAMED_TAGS,
  SKIP_DIRECTORIES,
  VERSION,
  VERSION_SUFFIX,
  VERSION_TAGS,
} from './constants.mjs';
