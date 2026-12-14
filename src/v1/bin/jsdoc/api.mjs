#!/usr/bin/env node
/**
 * @fileoverview Programmatic API for the JSDoc manager.
 *
 * The command line is a thin layer on top of this module: everything the CLI can
 * do can be done from JavaScript, without spawning a process and without
 * writing to the file system until `save()` is called.
 *
 * ```js
 * import { JsdocManager } from 'tiny-essentials/bin/jsdoc';
 *
 * const manager = new JsdocManager({ cwd: process.cwd() });
 * await manager.load(['src']);
 *
 * const blocks = manager.query({ text: 'cache', tag: ['param'] });
 * console.log(blocks.length);
 *
 * manager.edit({ missingTag: ['since'] }, [
 *   { op: 'set', tag: 'since', description: '1.31.0' },
 * ]);
 * await manager.save();
 * ```
 *
 * The class is a thin, immutable-friendly wrapper: `query` and `coverage` never
 * touch the disk, and every mutation is applied to an in-memory copy of the
 * source. `save()` is the only method that writes, and it only writes the files
 * that actually changed.
 *
 * @version 1.0.0
 */

import { observe } from '../BinEvents.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { collectDeclarations, summarize } from './coverage.mjs';
import { fixSource } from './describe.mjs';
import { parseExtensions, resolveFiles } from './files.mjs';
import { filterFiles, matches as matchesQuery } from './filter.mjs';
import { parseFile } from './parser.mjs';
import {
  isTemplateUsed,
  templateNames,
  applyTagOperations,
  removeBlock,
  renderBlock,
} from './writer.mjs';

/**
 * @typedef {import('./parser.mjs').JsdocBlock} JsdocBlock
 * @typedef {import('./parser.mjs').ParsedFile} ParsedFile
 * @typedef {import('./filter.mjs').Query} Query
 */

/**
 * @typedef {Object} JsdocManagerOptions
 * @property {string} [cwd] Base folder. Default: `process.cwd()`.
 * @property {string[]} [extensions] Extensions to keep. Default: the parser list.
 * @since — v1.30.3
 */

export class JsdocManager {
  /**
   * Creates a new `JsdocManager` instance.
   * @param {JsdocManagerOptions} [options] - Configuration for `JsdocManager`.
   */
  constructor(options = {}) {
    /** @type {string} */
    this.cwd = resolve(options.cwd || process.cwd());
    /** @type {Set<string>} */
    this.extensions = parseExtensions(options.extensions?.join(','));
    /** @type {Map<string, ParsedFile>} */
    this.files = new Map();
    /** @type {Map<string, string>} */
    this.original = new Map();
  }

  /**
   * Loads every file that matches `targets`.
   *
   * @param {string|string[]} [targets] Files, folders or globs. Default: the cwd.
   * @returns {Promise<JsdocManager>} - A promise resolving to the initialized documentation manager.
   * @since — v1.30.3
   */
  async load(targets = []) {
    return observe('jsdoc', 'load', Array.from(arguments), async () => {
      const list = Array.isArray(targets) ? targets : [targets];
      const files = resolveFiles(list, { cwd: this.cwd, extensions: this.extensions });

      for (const file of files) {
        const source = readFileSync(file, 'utf8');
        this.original.set(file, source);
        this.files.set(file, parseFile(file, source));
      }

      return this;
    });
  }

  /**
   * Reloads a single file from the disk.
   *
   * @param {string} file Absolute path.
   * @returns {JsdocManager} - Manager with refreshed source data.
   * @since — v1.30.3
   */
  reload(file) {
    return observe('jsdoc', 'reload', Array.from(arguments), () => {
      const source = readFileSync(file, 'utf8');
      this.original.set(file, source);
      this.files.set(file, parseFile(file, source));
      return this;
    });
  }

  /**
   * Returns every parsed file.
   *
   * @returns<ParsedFile[]>
   * @since — v1.30.3
   */
  get parsed() {
    return [...this.files.values()];
  }

  /**
   * Returns the blocks that match `query`.
   *
   * @param {Query} [query] - Selection criteria for matching declarations.
   * @returns {Array<{ file: ParsedFile, block: JsdocBlock }>} - The blocks that match `query`.
   * @since — v1.30.3
   */
  query(query = {}) {
    return observe('jsdoc', 'query', Array.from(arguments), () => {
      return filterFiles(this.parsed, query);
    });
  }

  /**
   * `true` when `block` matches `query`.
   *
   * @param {JsdocBlock} block - JSDoc block to process.
   * @param {Query} query - Selection criteria for matching declarations.
   * @param {{ file?: string }} [context] - Source location used to evaluate file filters.
   * @returns {boolean} - `true` when `block` matches `query`.
   * @since — v1.30.3
   */
  matches(block, query, context) {
    return observe('jsdoc', 'matches', Array.from(arguments), () => {
      return matchesQuery(block, query, context);
    });
  }

  /**
   * Counts how many times each tag is used.
   *
   * @param {Query} [query] - Selection criteria for matching declarations.
   * @returns {Array<{ tag: string, count: number }>} - Occurrence count for each tag.
   * @since — v1.30.3
   */
  tags(query = {}) {
    return observe('jsdoc', 'tags', Array.from(arguments), () => {
      /** @type {Map<string, number>} */
      const counter = new Map();

      for (const { block } of this.query(query)) {
        for (const tag of block.tags) {
          counter.set(tag.tag, (counter.get(tag.tag) || 0) + 1);
        }
      }

      return [...counter.entries()]
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count);
    });
  }

  /**
   * Reports the declarations that have no JSDoc block.
   *
   * @param {{ members?: boolean }} [options] - Configuration for `coverage`.
   * @returns {{ summary: ReturnType<typeof summarize>, missing: Array<object> }} - Documentation counts and missing declarations.
   * @since — v1.30.3
   */
  coverage(options = {}) {
    return observe('jsdoc', 'coverage', Array.from(arguments), () => {
      const { members = true } = options;
      /** @type {Array<{ file: string, declaration: import('./coverage.mjs').Declaration }>} */
      const all = [];

      for (const [file, parsed] of this.files) {
        for (const declaration of collectDeclarations(parsed.source, { members })) {
          all.push({ file, declaration });
        }
      }

      return {
        summary: summarize(all.map((entry) => entry.declaration)),
        missing: all.filter((entry) => !entry.declaration.documented),
      };
    });
  }

  /**
   * Reports the `@template` parameters that no type of the block uses.
   *
   * @returns {Array<{ file: string, line: number, name: string }>} - Template declaration names and source locations.
   * @since — v1.30.3
   */
  templates() {
    return observe('jsdoc', 'templates', Array.from(arguments), () => {
      /** @type {Array<{ file: string, line: number, name: string }>} */
      const unused = [];

      for (const [file, parsed] of this.files) {
        for (const block of parsed.blocks) {
          for (const name of new Set(templateNames(block))) {
            const used = isTemplateUsed(block, name);
            if (!used) unused.push({ file, line: block.startLine, name });
          }
        }
      }

      return unused;
    });
  }

  /**
   * Moves misplaced descriptions above the first tag across all loaded files.
   * Changes stay in memory until save() is called.
   *
   * @returns {number} Number of blocks corrected.
   * @since — v1.30.9
   */
  describe() {
    return observe('jsdoc', 'describe', Array.from(arguments), () => {
      let total = 0;
      for (const file of this.files.values()) {
        const { source, changed } = fixSource(file.source, file.blocks);
        if (changed === 0) continue;
        this.#setSource(file.file, source);
        total += changed;
      }
      return total;
    });
  }

  /**
   * Applies a list of tag operations to every block that matches `query`.
   *
   * @param {Query} query - Selection criteria for matching declarations.
   * @param {import('./writer.mjs').TagOperation[]} operations - Operations used by `edit`.
   * @param {import('./writer.mjs').EditOptions} [options] - Configuration for `edit`.
   * @returns {number} Number of blocks changed.
   * @since — v1.30.3
   */
  edit(query, operations, options = {}) {
    return observe('jsdoc', 'edit', Array.from(arguments), () => {
      const matches = this.query(query);
      /** @type {Map<string, Array<{ start: number, end: number, text: string }>>} */
      const byFile = new Map();

      for (const { file, block } of matches) {
        const text = applyTagOperations(block, operations, options);
        if (!byFile.has(file.file)) byFile.set(file.file, []);
        byFile.get(file.file).push({ start: block.start, end: block.end, text });
      }

      for (const [file, edits] of byFile) this.#applyEdits(file, edits);
      return matches.length;
    });
  }

  /**
   * Removes every block that matches `query`.
   *
   * @param {Query} query - Selection criteria for matching declarations.
   * @returns {number} Number of blocks removed.
   * @since — v1.30.3
   */
  remove(query) {
    return observe('jsdoc', 'remove', Array.from(arguments), () => {
      const matches = this.query(query);
      /** @type {Map<string, Array<{ start: number, end: number, text: string }>>} */
      const byFile = new Map();

      for (const { file, block } of matches) {
        if (!byFile.has(file.file)) byFile.set(file.file, []);
        byFile.get(file.file).push({ start: block.start, end: block.end, text: '' });
      }

      for (const [file, edits] of byFile) this.#applyEdits(file, edits, { remove: true });
      return matches.length;
    });
  }

  /**
   * Adds a block above `line` (1-based).
   *
   * @param {Object} options - Configuration for `add`.
   * @param {string} options.file Absolute path.
   * @param {number} options.line 1-based line of the declaration.
   * @param {string} [options.description] - Description used by `add`.
   * @param {import('./parser.mjs').JsdocTag[]} [options.tags] - Tags used by `add`.
   * @returns {boolean} `true` when the block was added.
   * @since — v1.30.3
   */
  add({ file, line, description = '', tags = [] }) {
    return observe('jsdoc', 'add', Array.from(arguments), () => {
      const parsed = this.files.get(file);
      if (!parsed) return false;
      if (!Number.isInteger(line)) return false;

      const eol = parsed.source.includes('\r\n') ? '\r\n' : '\n';
      const lines = parsed.source.split(/\r?\n/);
      if (line < 1 || line > lines.length + 1) return false;

      let previous = line - 1;
      while (previous > 0 && /^\s*(?:\/\/.*)?$/.test(lines[previous - 1])) previous -= 1;
      if (
        parsed.blocks.some(
          (block) =>
            block.startLine <= line &&
            block.endLine >= previous &&
            (block.endLine >= line || /\*\/\s*$/.test(lines[previous - 1])),
        )
      )
        return false;

      const indent = (lines[line - 1] || '').match(/^[ \t]*/)[0];
      const block = renderBlock({ indent, description, tags });
      lines.splice(line - 1, 0, ...block.split('\n'));

      this.#setSource(file, lines.join(eol));
      return true;
    });
  }

  /**
   * Returns the files whose source changed since `load()`.
   *
   * @returns {string[]} - The files whose source changed since `load()`.
   * @since — v1.30.3
   */
  changed() {
    return observe('jsdoc', 'changed', Array.from(arguments), () => {
      return [...this.files.entries()]
        .filter(([file, parsed]) => this.original.get(file) !== parsed.source)
        .map(([file]) => file);
    });
  }

  /**
   * Writes the changed files.
   *
   * @param {{ dryRun?: boolean }} [options] - Configuration for `save`.
   * @returns {Promise<string[]>} The files that were written.
   * @since — v1.30.3
   */
  async save(options = {}) {
    return observe('jsdoc', 'save', Array.from(arguments), async () => {
      const { dryRun = false } = options;
      const changed = this.changed();

      if (dryRun) return changed;

      for (const file of changed) {
        const parsed = this.files.get(file);
        writeFileSync(file, parsed.source);
        this.original.set(file, parsed.source);
      }

      return changed;
    });
  }

  /**
   * Returns the current source of a file.
   *
   * @param {string} file - Path of the file being processed.
   * @returns {string|undefined} - The current source of a file.
   * @since — v1.30.3
   */
  source(file) {
    return observe('jsdoc', 'source', Array.from(arguments), () => {
      return this.files.get(file)?.source;
    });
  }

  /**
   * Applies the selected documentation changes to a file.
   * @param {string} file - Path of the file being processed.
   * @param {Array<{ start: number, end: number, text: string }>} edits - Edits used by `applyEdits`.
   * @param {{ remove?: boolean }} [options] - Configuration for `applyEdits`.
   * @since — v1.30.3
   */
  #applyEdits(file, edits, options = {}) {
    const parsed = this.files.get(file);
    if (!parsed) return;

    let output = parsed.source;
    const ordered = [...edits].sort((a, b) => b.start - a.start);

    for (const edit of ordered) {
      if (options.remove) {
        const block = parsed.blocks.find((entry) => entry.start === edit.start);
        output = block ? removeBlock(output, block) : output;
      } else {
        output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
      }
    }

    this.#setSource(file, output);
  }

  /**
   * Updates the source.
   * @param {string} file - Path of the file being processed.
   * @param {string} source - Source text to inspect.
   * @since — v1.30.3
   */
  #setSource(file, source) {
    this.files.set(file, parseFile(file, source));
  }
}

/**
 * Parses a source string without touching the file system.
 *
 * @param {string} source - Source text to inspect.
 * @param {string} [file] - Path of the file being processed.
 * @returns {ParsedFile} - Parsed representation of the source.
 * @since — v1.30.3
 */
export function parseSource(source, file = '<source>') {
  return observe('jsdoc', 'parseSource', Array.from(arguments), () => {
    return parseFile(file, source);
  });
}

/**
 * Creates a manager, loads the targets and returns it.
 *
 * @param {string|string[]} [targets] - Targets used by `load`.
 * @param {JsdocManagerOptions} [options] - Configuration for `load`.
 * @returns {Promise<JsdocManager>} - A manager with the requested targets loaded.
 * @since — v1.30.3
 */
export async function load(targets = [], options = {}) {
  const manager = new JsdocManager(options);
  return manager.load(targets);
}

export default JsdocManager;
