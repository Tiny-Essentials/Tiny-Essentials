import { resolve } from 'node:path';
import { observe, binEvents } from '../BinEvents.mjs';

/**
 * EventEmitter for traceUsage plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.traceUsage;
import { isEmptyQuery, matchesQuery } from '../shared/query.mjs';
import { trace } from './tracer.mjs';
import { normalizeExtensions } from './resolver.mjs';

export * from './lexer.mjs';
export * from './parser.mjs';
export * from './report.mjs';
export * from './resolver.mjs';
export { trace };

/**
 * @typedef {Object} TraceUsageOptions
 * @property {string} [cwd] Root for entry file paths.
 * @property {string[]} [functions] Entry names. Defaults to all declarations.
 * @property {string[]} [extensions] Extensions for resolving imports.
 * @property {boolean} [followExternal] Follow installed package imports. Defaults to false.
 * @property {number} [maxDepth] Maximum traversal depth.
 * @property {import('../shared/query.mjs').Query} [query] Filter reached declarations.
 */

/**
 * Follows declarations and imports from the selected entry files.
 * @param {string[]} files Entry files.
 * @param {TraceUsageOptions} [options] - Configuration for `traceUsage`.
 * @returns {ReturnType<typeof trace>} - Dependency trace for the requested declaration.
 * @since — v1.30.9
 */
export function traceUsage(
  files,
  { cwd = '.', functions = [], extensions = [], query = {}, followExternal = false, maxDepth } = {},
) {
  return observe('traceUsage', 'traceUsage', Array.from(arguments), () => {
    if (!files.length) throw new Error('At least one entry file is required.');
    const result = trace(
      files.map((file) => resolve(cwd, file)),
      functions,
      { extensions: normalizeExtensions(extensions), followExternal, maxDepth },
    );
    if (!isEmptyQuery(query)) {
      // The tracer only reports top-level declarations, so a declaration has no
      // enclosing scope to match against. `--in <name>` therefore keeps the
      // declarations whose own name is one of the requested scopes, which is the
      // only useful meaning of the flag for a flat list.
      const scopes = (query.in ?? []).map((entry) => entry.toLowerCase());
      const inScope = (declaration) =>
        scopes.length === 0 || scopes.includes(declaration.name.toLowerCase());
      const rest = { ...query, in: undefined };

      result.files = result.files.map((node) => ({ ...node }));
      for (const node of result.files) {
        node.declarations = node.declarations.filter((declaration) => {
          if (!inScope(declaration)) return false;

          return matchesQuery(
            {
              name: declaration.name,
              kind: declaration.kind,
              file: node.file,
              line: declaration.startLine,
              modifiers: declaration.modifiers ?? (declaration.exported ? ['export'] : []),
              scope: [],
              depth: 0,
            },
            rest,
          );
        });
      }

      result.files = result.files.filter((node) => node.declarations.length > 0);
      result.internalCount = result.files.filter((node) => !node.external).length;
    }

    return result;
  });
}
export default traceUsage;
