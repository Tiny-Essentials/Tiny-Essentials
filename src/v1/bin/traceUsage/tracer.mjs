#!/usr/bin/env node
/**
 * @fileoverview Walks the dependency graph of one or more functions.
 *
 * The tracer starts from a set of declarations (one per file, or every exported
 * declaration when the user does not pick a function) and follows two kinds of
 * edges:
 *
 * - **local**: an identifier used by the body that matches another top-level
 *   declaration of the same file;
 * - **import**: an identifier used by the body that was bound by an `import`
 *   statement, which pulls the target module into the graph.
 *
 * Every visited module is parsed once and cached, so a diamond dependency is
 * reported a single time.
 *
 * @version 1.0.0
 */

import { readFileSync } from 'node:fs';

import { parseModule } from './parser.mjs';
import { describeSpecifier } from './resolver.mjs';

/**
 * @typedef {Object} TraceNode
 * @property {string} file Absolute path.
 * @property {string} source Full source of the file, used by the `source` report.
 * @property {import('./parser.mjs').Declaration[]} declarations Declarations that
 *   were reached inside the file.
 * @property {import('./parser.mjs').ImportRecord[]} imports Imports used by the
 *   reached declarations.
 * @property {string[]} via Chain of files that led to this one.
 */

/**
 * @typedef {Object} TraceResult
 * @property {TraceNode[]} files Internal files, in discovery order.
 * @property {Map<string, { specifier: string, from: string }>} externals
 *   External modules, indexed by their display path (`@node_modules/name`).
 * @property {Map<string, { specifier: string, from: string }>} builtins
 *   Node builtins, indexed by their name.
 * @property {number} internalCount
 * @property {number} externalCount
 * @property {number} builtinCount
 */

/**
 * @param {string} file
 * @returns {import('./parser.mjs').ParsedModule | null}
 */
function safeParse(file) {
  try {
    return parseModule(file, readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Traces everything the given declarations depend on.
 *
 * @param {string[]} entryFiles Files the user selected.
 * @param {string[]} functionNames Names to start from. When empty every
 *   top-level declaration of the entry files is used.
 * @param {{ maxDepth?: number, extensions?: string[] }} [options]
 * @returns {TraceResult}
 * @since — v1.30.5
 */
export function trace(entryFiles, functionNames, options = {}) {
  const maxDepth = options.maxDepth ?? 200;
  const extensions = options.extensions;
  const cache = new Map();

  /** @type {TraceResult} */
  const result = {
    files: [],
    externals: new Map(),
    builtins: new Map(),
    internalCount: 0,
    externalCount: 0,
    builtinCount: 0,
  };

  /**
   * @param {string} file
   * @returns {import('./parser.mjs').ParsedModule | null}
   */
  const load = (file) => {
    if (!cache.has(file)) cache.set(file, safeParse(file));
    return cache.get(file);
  };

  /** @type {Set<string>} */
  const visited = new Set();

  /**
   * @param {string} file
   * @param {Set<string> | null} wanted `null` means "every declaration".
   * @param {string[]} via
   * @param {number} depth
   */
  const visit = (file, wanted, via, depth) => {
    if (depth > maxDepth || visited.has(file)) return;

    const module = load(file);
    if (!module) return;

    visited.add(file);

    // Pick the declarations that belong to the trace. `wanted === null` means
    // the caller wants the whole file (entry point without --function).
    const declarations =
      wanted === null
        ? module.declarations
        : module.declarations.filter((declaration) => wanted.has(declaration.name));

    // A named trace that does not reach this file must not pull its imports in:
    // otherwise `--function missing` would silently report the whole graph. A
    // file without any declaration (a barrel or a script) is still followed, so
    // the trace does not stop at a re-export.
    if (wanted !== null && module.declarations.length > 0 && declarations.length === 0) return;

    // Collect every identifier used by the reached declarations. When the file
    // has no declaration at all (a barrel or a script) every import is kept. A
    // record without bindings is a side-effect import (`import './x'`) or a
    // re-export (`export * from './x'`) and is always followed.
    const used = new Set(declarations.flatMap((declaration) => declaration.identifiers));
    const imports =
      declarations.length === 0
        ? module.imports
        : module.imports.filter(
            (record) =>
              record.bindings.length === 0 ||
              record.bindings.some((binding) => used.has(binding.local)),
          );

    result.files.push({ file, source: module.source, declarations, imports, via });

    for (const record of imports) {
      const resolved = describeSpecifier(record.specifier, file, extensions);

      if (resolved.kind === 'builtin') {
        if (!result.builtins.has(resolved.display)) {
          result.builtins.set(resolved.display, { specifier: record.specifier, from: file });
        }
        continue;
      }

      if (resolved.kind === 'external') {
        if (!result.externals.has(resolved.display)) {
          result.externals.set(resolved.display, { specifier: record.specifier, from: file });
        }
        continue;
      }

      if (resolved.kind === 'internal' && resolved.file) {
        // The names the target has to expose are the ones this file imported.
        const names = new Set(record.bindings.map((binding) => binding.imported));
        visit(resolved.file, names.size > 0 ? names : null, [...via, file], depth + 1);
      }
    }
  };

  const names = new Set(functionNames);

  for (const file of entryFiles) {
    visit(file, names.size > 0 ? names : null, [], 0);
  }

  result.internalCount = result.files.length;
  result.externalCount = result.externals.size;
  result.builtinCount = result.builtins.size;

  return result;
}
