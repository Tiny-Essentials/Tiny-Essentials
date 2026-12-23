#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isValidObj } from '../basics/objChecker.mjs';
import { binEvents, observe } from './BinEvents.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { createStyle } from './shared/style.mjs';

/**
 * Shared lifecycle channel for searches and CLI invocations.
 * @since — v1.30.15
 */
export const events = binEvents.browse;

/**
 * @typedef {Object} BrowseOptions
 * @property {string} [group] Restrict results to one index group.
 * @property {boolean} [exact] Match a whole identifier or path.
 * @property {number} [limit] Maximum page size, default 20.
 * @property {number} [offset] Number of matching modules to skip.
 */

/**
 * @typedef {Object} BrowseEntry
 * @property {string} [command] Installed executable name for CLI modules.
 * @property {string} specifier Package import name.
 * @property {string} group Index category.
 * @property {string|null} summary Documentation excerpt.
 * @property {string[]} symbols Named exports.
 * @property {string[]} aliases Alternative package subpaths.
 * @property {string} types Declaration path.
 * @property {string} import ESM target.
 * @property {string|null} require CommonJS target.
 * @property {string} source Repository source path.
 * @property {string|null} doc Markdown guide.
 */

/** Read the package's own generated index from either src or dist. */
function readIndex() {
  try {
    const index = JSON.parse(
      readFileSync(new URL('../../../dist/api.json', import.meta.url), 'utf8'),
    );
    if (!index.name || !index.version || !isValidObj(index.entrypoints))
      throw new Error('Invalid index');
    return /** @type {{name:string,version:string,bins:Record<string,{target:string}>,entrypoints:Record<string,BrowseEntry>}} */ (
      index
    );
  } catch (error) {
    throw new Error(
      'Cannot read dist/api.json. Run npm run build in Tiny Essentials. ' + String(error),
      { cause: error },
    );
  }
}

/**
 * Find modules in the generated API index, preserving index order within each rank.
 * @param {string} [query] Case-insensitive search text. Empty lists modules.
 * @param {BrowseOptions} [options] Filters and pagination.
 * @returns {{name:string, version:string,total:number,offset:number,limit:number,matches:Array<BrowseEntry & {subpath:string}>}} Matching page and full count.
 * @since — v1.30.15
 */
export function browse(query = '', options = {}) {
  return observe('browse', 'browse', [query, options], () => {
    const { group, exact = false, limit = 20, offset = 0 } = options;
    if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0)
      throw new RangeError('Expected a positive integer limit and a nonnegative integer offset.');
    const { name, version, bins, entrypoints } = readIndex();
    const term = query.trim().toLowerCase();
    const commands = new Map(Object.entries(bins).map(([command, bin]) => [bin.target, command]));
    const results = [];
    for (const [subpath, entry] of Object.entries(entrypoints)) {
      if (group !== undefined && group.toLowerCase() !== entry.group.toLowerCase()) continue;
      const command = commands.get(entry.import);
      const paths = [subpath, ...entry.aliases].flatMap((path) => [
        path,
        path.replace(/^\.\//, ''),
        name + path.slice(1),
      ]);
      const fields = [
        ...paths,
        entry.specifier,
        command,
        ...entry.symbols,
        entry.source,
        entry.doc,
        entry.import,
        entry.require,
        entry.types,
      ]
        .filter(Boolean)
        .map((field) => field.toLowerCase());
      let rank = 0;
      if (term && !fields.includes(term)) {
        if (exact) continue;
        if (fields.some((field) => field.includes(term))) rank = 1;
        else if (entry.summary?.toLowerCase().includes(term)) rank = 2;
        else continue;
      }
      results.push({ rank, entry: { ...entry, subpath, ...(command ? { command } : {}) } });
    }
    results.sort((a, b) => a.rank - b.rank);
    return {
      name,
      version,
      total: results.length,
      offset,
      limit,
      matches: results.slice(offset, offset + limit).map((result) => result.entry),
    };
  });
}
export default browse;

/** Parse and render a single invocation. @param {string[]} args Command arguments. */
function main(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      group: { type: 'string' },
      limit: { type: 'string' },
      offset: { type: 'string' },
      exact: { type: 'boolean' },
      json: { type: 'boolean' },
      'no-color': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const style = createStyle(values['no-color'] ? false : undefined);
  if (values.help) {
    const usage =
      'tiny-browse [query] [--group name] [--exact] [--limit n] [--offset n] [--json] [--no-color]';
    const description =
      'Search dist/api.json by symbol, module, path or summary. Omit query to list modules. Default page size is 20.';
    console.log(
      values.json ? JSON.stringify({ usage, description }) : style.bold(usage) + '\n' + description,
    );
    return 0;
  }
  const result = browse(positionals.join(' '), {
    group: values.group,
    exact: values.exact,
    limit: values.limit === undefined ? undefined : Number(values.limit),
    offset: values.offset === undefined ? undefined : Number(values.offset),
  });
  if (values.json) console.log(JSON.stringify(result));
  else {
    console.log(
      style.bold(result.name + ' v' + result.version) +
        '  ' +
        style.green(result.matches.length + ' shown / ' + result.total + ' matches'),
    );
    for (const item of result.matches) {
      console.log('\n' + style.cyan(item.specifier) + '  ' + style.dim(item.command ?? item.group));
      if (item.summary) console.log('  ' + item.summary);
      if (item.symbols.length) console.log('  ' + style.yellow(item.symbols.join(', ')));
      console.log('  ' + style.dim([item.source, item.doc].filter(Boolean).join(' → ')));
    }
  }
  return 0;
}

if (isMain(import.meta) && canRun('tiny-browse')) {
  const args = process.argv.slice(2);
  try {
    process.exitCode = observe('browse', 'cli', args, () => main(args));
  } catch (error) {
    console.error(String(error));
    process.exitCode = 2;
  }
}
