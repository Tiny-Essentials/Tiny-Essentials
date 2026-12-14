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
 * @property {boolean} external Reached through a package import.
 * @property {string} source Full source of the file, used by the `source` report.
 * @property {import('./parser.mjs').Declaration[]} declarations Declarations that
 *   were reached inside the file.
 * @property {import('./parser.mjs').ImportRecord[]} imports Imports used by the
 *   reached declarations.
 * @property {string[]} via Chain of files that led to this one.
 */

/**
 * @typedef {Object} TraceResult
 * @property {boolean} followExternal Whether the trace follows package imports.
 * @property {Set<import('./parser.mjs').Declaration>} entries Selected roots before filtering.
 * @property {Map<import('./parser.mjs').ImportRecord, import('./resolver.mjs').ResolvedImport>} targets Import resolutions.
 * @property {Map<string, TraceNode>} modules Reached modules before query filtering.
 * @property {string[]} missing Requested names absent from all entry files.
 * @property {TraceNode[]} files Traced files, in discovery order.
 * @property {Map<string, { specifier: string, from: string }>} externals
 *   External modules, indexed by their display path (`@node_modules/name`).
 * @property {Map<string, { specifier: string, from: string }>} builtins
 *   Node builtins, indexed by their name.
 * @property {number} internalCount
 * @property {number} externalCount
 * @property {number} builtinCount
 */

/**
 * Attempts to parse the input while handling syntax errors.
 * @param {string} file - Path of the file being processed.
 * @returns {import('./parser.mjs').ParsedModule | null} - Parsed value or the fallback on invalid input.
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
 * @param {{ maxDepth?: number, extensions?: string[], followExternal?: boolean }} [options] - Configuration for `trace`.
 * @returns {TraceResult} - Dependencies of the selected declaration.
 * @since — v1.30.6
 */
export function trace(entryFiles, functionNames, options = {}) {
  const maxDepth = options.maxDepth ?? 200;
  const extensions = options.extensions;
  const cache = new Map();

  /** @type {TraceResult} */
  const result = {
    followExternal: options.followExternal ?? false,
    entries: new Set(),
    targets: new Map(),
    modules: new Map(),
    files: [],
    missing: [],
    externals: new Map(),
    builtins: new Map(),
    internalCount: 0,
    externalCount: 0,
    builtinCount: 0,
  };

  /**
   * Loads a source file for dependency tracing.
   * @param {string} file - Path of the file being processed.
   * @returns {import('./parser.mjs').ParsedModule | null} - Parsed module or `null` if unavailable.
   */
  const load = (file) => {
    if (!cache.has(file)) cache.set(file, safeParse(file));
    return cache.get(file);
  };

  /** @type {Map<string, TraceNode>} */
  const nodes = result.modules;
  /** @type {Map<string, Set<string> | null>} */
  const requests = new Map();

  /**
   * Merge requests before descending so cycles stop as soon as the set stabilizes.
   * @param {string} file - Path of the file being processed.
   * @param {Set<string> | null} wanted - Wanted used by `visit`.
   * @param {string[]} via - Via used by `visit`.
   * @param {number} depth - Depth used by `visit`.
   * @param {boolean} [external] Whether this file belongs to an external package.
   */
  const visit = (file, wanted, via, depth, external = false) => {
    if (depth > maxDepth) return;
    const previous = requests.get(file);
    if (previous === null) return;
    if (previous && wanted) {
      const merged = new Set([...previous, ...wanted]);
      if (merged.size === previous.size) return;
      wanted = merged;
    }
    requests.set(file, wanted);
    const module = load(file);
    if (!module) return;

    const byName = new Map(module.declarations.map((item) => [item.name, item]));
    const reached = new Set(
      module.declarations.filter(
        (item) =>
          !wanted ||
          wanted.has(item.name) ||
          (wanted.has('default') && item.modifiers.includes('default')),
      ),
    );
    // Set iteration also visits newly added helpers, including mutually recursive ones.
    for (const item of reached) {
      for (const name of item.identifiers) {
        const helper = byName.get(name);
        if (helper) reached.add(helper);
      }
    }
    const declarations = module.declarations.filter((item) => reached.has(item));
    if (wanted && module.declarations.length && !reached.size) return;

    const used = new Set(declarations.flatMap((item) => item.identifiers));
    const imports = [];
    for (const record of module.imports) {
      const bindings = record.bindings.filter((binding) =>
        reached.size ? used.has(binding.local) : !wanted || wanted.has(binding.local),
      );
      if (!record.bindings.length || bindings.length) imports.push({ ...record, bindings });
    }

    let node = nodes.get(file);
    if (!node) {
      node = { file, external, source: module.source, declarations, imports, via };
      nodes.set(file, node);
      result.files.push(node);
    } else {
      node.declarations = declarations;
      node.imports = imports;
    }

    for (const record of imports) {
      const resolved = describeSpecifier(
        record.specifier,
        file,
        extensions,
        options.followExternal,
      );

      result.targets.set(record, resolved);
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
        if (!options.followExternal) continue;
      }

      if (resolved.file) {
        // The names the target has to expose are the ones this file imported.
        const names = new Set();
        for (const binding of record.bindings) {
          if (binding.imported !== '*') names.add(binding.imported);
          else
            for (const item of declarations) {
              for (const member of item.members.get(binding.local) ?? []) names.add(member);
            }
        }
        if (names.has('*')) names.clear();
        visit(
          resolved.file,
          names.size > 0 ? names : null,
          [...via, file],
          depth + 1,
          resolved.kind === 'external',
        );
      }
    }
  };

  const names = new Set(functionNames);

  const missing = new Set(names);
  for (const file of entryFiles) {
    const declarations = load(file)?.declarations ?? [];
    const matched = new Set();
    for (const item of declarations) {
      const byName = names.has(item.name);
      const byDefault = names.has('default') && item.modifiers.includes('default');
      if (names.size && !byName && !byDefault) continue;
      result.entries.add(item);
      if (byName) matched.add(item.name);
      if (byDefault) matched.add('default');
    }
    for (const name of matched) missing.delete(name);
    if (!names.size || matched.size) visit(file, names.size ? matched : null, [], 0);
  }
  result.missing = [...missing];

  result.internalCount = result.files.filter((node) => !node.external).length;
  result.externalCount = result.externals.size;
  result.builtinCount = result.builtins.size;

  return result;
}
