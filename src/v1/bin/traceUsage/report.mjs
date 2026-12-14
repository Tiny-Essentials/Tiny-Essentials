#!/usr/bin/env node
/**
 * @fileoverview Renders a {@link import('./tracer.mjs').TraceResult} as text or JSON.
 *
 * The report is intentionally split in sections that can be toggled from the
 * command line. Each section is independent, so `--only files` and
 * `--only imports` can be combined and the summary is always printed.
 *
 * @version 1.0.0
 */

import { relative } from 'node:path';

/**
 * Sections understood by `--only` and `--hide`.
 * @since — v1.30.6
 */
export const SECTIONS = ['files', 'counts', 'imports', 'externals', 'builtins', 'source'];

/** @type {Record<string, string>} */
const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

/**
 * Creates a function that colors a value when the terminal supports it.
 *
 * @param {boolean} enabled - Whether to enable the feature.
 * @returns {(color: keyof typeof COLORS, value: string) => string} - A function that colors a value when the terminal supports it.
 * @since — v1.30.6
 */
export function createPainter(enabled) {
  return (color, value) => (enabled ? `${COLORS[color]}${value}${COLORS.reset}` : value);
}

/**
 * Formats a path for display in the report.
 * @param {string} file - Path of the file being processed.
 * @param {string} root - Root directory for path resolution.
 * @returns {string} - Path formatted for display.
 */
function toDisplay(file, root) {
  const value = relative(root, file) || file;
  return value.split('\\').join('/');
}

/**
 * Resolves the sections to render, defaulting to every section.
 *
 * @param {string[]} sections - Sections used by `resolveSections`.
 * @returns {Set<string>} - Report sections selected for display.
 * @since — v1.30.6
 */
export function resolveSections(sections) {
  if (sections.length === 0) return new Set(SECTIONS);
  return new Set(sections);
}

/**
 * First line that belongs to a declaration, JSDoc included.
 *
 * @param {import('./parser.mjs').Declaration} declaration - Declaration used by `firstLineOf`.
 * @returns {number} - First line of the supplied text.
 */
function firstLineOf(declaration) {
  return declaration.jsdocStartLine ?? declaration.startLine;
}

/**
 * Renders the source of every declaration that belongs to the trace.
 *
 * The JSDoc block is included when the declaration has one, so the snippet is
 * exactly the range the tracer reports.
 *
 * @param {import('./tracer.mjs').TraceNode} node - Node used by `renderSource`.
 * @param {(color: string, value: string) => string} paint - Paint used by `renderSource`.
 * @param {boolean} showRanges - Whether to enable `showRanges`.
 * @returns {string[]} - Formatted source excerpt.
 */
function renderSource(node, paint, showRanges) {
  const lines = [];

  for (const declaration of node.declarations) {
    const snippet = node.source.slice(declaration.startOffset, declaration.endOffset);
    const range = `L${firstLineOf(declaration)}-${declaration.endLine}`;

    lines.push(
      `  ${paint('green', declaration.kind)} ${declaration.name}${showRanges ? ' ' + paint('dim', range) : ''}`,
    );

    for (const line of snippet.split('\n')) {
      lines.push(`    ${paint('dim', '|')} ${line}`);
    }

    lines.push('');
  }

  return lines;
}

/**
 * Renders the trace result as a human readable report.
 *
 * @param {import('./tracer.mjs').TraceResult} result - Result for `renderReport`.
 * @param {string} root - Root directory for path resolution.
 * @param {{
 *   color?: boolean,
 *   sections?: Set<string>,
 *   showRanges?: boolean,
 * }} [options]
 * @returns {string} - Formatted report.
 * @since — v1.30.6
 */
export function renderReport(result, root, options = {}) {
  const paint = createPainter(Boolean(options.color));
  const sections = options.sections ?? new Set(SECTIONS);
  const showRanges = options.showRanges !== false;
  const lines = [];

  if (sections.has('files')) {
    lines.push(paint('bold', 'Files'));

    for (const node of result.files) {
      lines.push(`  ${paint('cyan', toDisplay(node.file, root))}`);

      for (const declaration of node.declarations) {
        const range = showRanges
          ? ` ${paint('dim', `L${firstLineOf(declaration)}-${declaration.endLine}`)}` +
            (declaration.jsdocStartLine ? paint('dim', ' (with JSDoc)') : '')
          : '';
        lines.push(`    ${paint('green', declaration.kind)} ${declaration.name}${range}`);
      }
    }

    lines.push('');
  }

  if (sections.has('counts')) {
    lines.push(paint('bold', 'Summary'));
    lines.push(`  internal files: ${paint('cyan', String(result.internalCount))}`);
    lines.push(`  external modules: ${paint('yellow', String(result.externalCount))}`);
    lines.push(`  node builtins: ${paint('magenta', String(result.builtinCount))}`);
    lines.push('');
  }

  if (sections.has('imports')) {
    // Only print the header when at least one file has an import, otherwise a
    // trace with no imports would end with a dangling `Imports` title.
    const withImports = result.files.filter((node) => node.imports.length > 0);

    if (withImports.length > 0) {
      lines.push(paint('bold', 'Imports'));

      for (const node of withImports) {
        lines.push(`  ${paint('cyan', toDisplay(node.file, root))}`);

        for (const record of node.imports) {
          const names = record.bindings.map((binding) => binding.local).join(', ');
          const suffix = names ? paint('dim', ` (${names})`) : '';
          lines.push(
            `    ${paint('green', record.specifier)} ${paint('dim', `L${record.startLine}-${record.endLine}`)}${suffix}`,
          );
        }
      }

      lines.push('');
    }
  }

  if (sections.has('externals') && result.externals.size > 0) {
    lines.push(paint('bold', 'External modules'));
    for (const [display, entry] of result.externals) {
      lines.push(
        `  ${paint('yellow', display)} ${paint('dim', `from ${toDisplay(entry.from, root)}`)}`,
      );
    }
    lines.push('');
  }

  if (sections.has('builtins') && result.builtins.size > 0) {
    lines.push(paint('bold', 'Node builtins'));
    for (const [display, entry] of result.builtins) {
      lines.push(
        `  ${paint('magenta', display)} ${paint('dim', `from ${toDisplay(entry.from, root)}`)}`,
      );
    }
    lines.push('');
  }

  if (sections.has('source')) {
    lines.push(paint('bold', 'Source'));
    lines.push('');

    for (const node of result.files) {
      if (node.declarations.length === 0) continue;

      lines.push(`  ${paint('cyan', toDisplay(node.file, root))}`);
      lines.push(...renderSource(node, paint, showRanges));
    }
  }

  return lines.join('\n').trimEnd();
}

/**
 * @typedef {Object} TraceTreeNode
 * @property {string} name Declaration name, imported name or module specifier.
 * @property {import('./parser.mjs').Declaration['kind'] | 'external' | 'builtin' | 'unresolved' | 'import' | 'module'} type Declaration kind or import category.
 * @property {string} file Relative path or original module specifier.
 * @property {TraceTreeNode[][]} tree Direct dependencies grouped by file.
 */

/**
 * Index only declarations retained by the query. Follow each binding from the
 * declaration referencing it, since file-level imports combine multiple callers.
 * @param {import('./tracer.mjs').TraceResult} result
 * @param {string} root
 * @returns {TraceTreeNode[]}
 */
function dependencyTree(result, root) {
  const files = new Map(result.files.map((node) => [node.file, node]));
  const ancestors = new Set();

  /**
   * @param {import('./tracer.mjs').TraceNode} node
   * @param {import('./parser.mjs').Declaration} item
   * @returns {TraceTreeNode}
   */
  function expand(node, item) {
    /** @type {TraceTreeNode} */
    const branch = { name: item.name, type: item.kind, file: toDisplay(node.file, root), tree: [] };
    if (ancestors.has(item)) return branch;
    ancestors.add(item);

    const used = new Set(item.identifiers);
    /** @type {Map<string, Map<string, TraceTreeNode>>} */
    const groups = new Map();

    function add(child) {
      if (!groups.has(child.file)) groups.set(child.file, new Map());
      groups.get(child.file).set(child.name, child);
    }

    for (const child of node.declarations) {
      if (used.has(child.name)) add(expand(node, child));
    }
    for (const record of node.imports) {
      const resolved = result.targets.get(record);
      const internal = resolved.kind === 'internal';
      const file = internal ? toDisplay(resolved.file, root) : record.specifier;
      const type = internal ? 'import' : resolved.kind;
      const target =
        internal || result.followExternal ? result.modules.get(resolved.file) : undefined;

      if (!record.bindings.length) {
        add({ name: record.specifier, type: internal ? 'module' : type, file, tree: [] });
      }
      for (const binding of record.bindings) {
        if (!used.has(binding.local)) continue;
        const names =
          binding.imported === '*'
            ? (item.members.get(binding.local) ?? new Set(['*']))
            : new Set([binding.imported]);
        for (const name of names.has('*') ? ['*'] : names) {
          const matches = target?.declarations.filter(
            (child) =>
              name === '*' ||
              name === child.name ||
              (name === 'default' && child.modifiers.includes('default')),
          );
          if (!matches?.length) {
            const label = name === '*' || name === 'default' ? binding.local : name;
            add({ name: label, type, file, tree: [] });
            continue;
          }
          // A query can hide a resolved declaration. Never restore it as an import leaf.
          const visible = files.get(target.file);
          for (const child of matches) {
            if (visible?.declarations.includes(child)) add(expand(visible, child));
          }
        }
      }
    }
    branch.tree = Array.from(groups.values(), (group) => [...group.values()]);
    ancestors.delete(item);
    return branch;
  }

  return result.files.flatMap((node) =>
    node.declarations.filter((item) => result.entries.has(item)).map((item) => expand(node, item)),
  );
}

/**
 * @typedef {Object} TraceJsonOptions
 * @property {boolean} [tree] Return only the nested dependency tree.
 */

/**
 * Returns the JSON friendly view of the trace result.
 *
 * @param {import('./tracer.mjs').TraceResult} result - Result for `toJson`.
 * @param {string} root - Root directory for path resolution.
 * @param {TraceJsonOptions} [options] JSON output format.
 * @since — v1.30.6
 */
export function toJson(result, root, { tree = false } = {}) {
  if (tree) return dependencyTree(result, root);
  return {
    summary: {
      internalFiles: result.internalCount,
      externalModules: result.externalCount,
      nodeBuiltins: result.builtinCount,
    },
    files: result.files.map((node) => ({
      file: toDisplay(node.file, root),
      via: node.via.map((entry) => toDisplay(entry, root)),
      declarations: node.declarations.map((declaration) => ({
        name: declaration.name,
        kind: declaration.kind,
        startLine: declaration.startLine,
        endLine: declaration.endLine,
        jsdocStartLine: declaration.jsdocStartLine,
        source: node.source.slice(declaration.startOffset, declaration.endOffset),
      })),
      imports: node.imports.map((record) => ({
        specifier: record.specifier,
        startLine: record.startLine,
        endLine: record.endLine,
        bindings: record.bindings,
      })),
    })),
    externals: [...result.externals.entries()].map(([display, entry]) => ({
      display,
      specifier: entry.specifier,
      from: toDisplay(entry.from, root),
    })),
    builtins: [...result.builtins.entries()].map(([display, entry]) => ({
      display,
      specifier: entry.specifier,
      from: toDisplay(entry.from, root),
    })),
  };
}
