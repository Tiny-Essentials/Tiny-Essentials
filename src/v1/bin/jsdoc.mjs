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

import { run } from './jsdoc/cli.mjs';

try {
  process.exit(run(process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
