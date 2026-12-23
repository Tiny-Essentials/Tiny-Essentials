#!/usr/bin/env node
/**
 * @fileoverview Entry point of the JSDoc manager.
 *
 * The implementation lives in `src/v1/bin/jsdoc/`, one file per responsibility:
 *
 * - `constants.mjs` — tags, extensions and folders that are never scanned.
 * - `parser.mjs` — turns a file into a list of JSDoc blocks.
 * - `files.mjs` — resolves the paths and walks the tree.
 * - `filter.mjs` — the query engine used by every command.
 * - `writer.mjs` — safe rewriting of a block.
 * - `coverage.mjs` — finds the declarations without a block.
 * - `report.mjs` — text, JSON and Markdown output.
 * - `cli.mjs` — the commands themselves.
 *
 * @version 1.0.0
 */

import { prompts } from './shared/prompts.mjs';
import { observe } from './BinEvents.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { run } from './jsdoc/cli.mjs';

if (isMain(import.meta) && canRun('tiny-jsdoc')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--prompt') {
      args.shift();
      console.error(prompts.jsdoc);
      if (!args.length) args.push('--help');
    }
    process.exitCode = observe('jsdoc', 'cli', args, () => run(args));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
