#!/usr/bin/env node
/**
 * Launch the file editor and return its exit status to the shell.
 *
 * @fileoverview Entry point of `tiny-edit`, the file editing tool.
 *
 * The implementation lives in `src/v1/bin/edit/`, one file per responsibility:
 *
 * - `constants.mjs` — version, exit codes and the list of commands.
 * - `args.mjs` — the argument parser.
 * - `text.mjs` — pure text helpers (ranges, globs, unified diff).
 * - `io.mjs` — atomic reads and writes.
 * - `ops.mjs` — the pure editing operations.
 * - `collections.mjs` — comment, checklist and attachment operations.
 * - `cli.mjs` — the commands themselves.
 *
 * Usage:
 *   tiny-edit view <file> [--range 1:20]
 *   tiny-edit replace <file> --pattern <p> --replacement <r>
 *   tiny-edit search 'src/**' --pattern TODO
 *   tiny-edit replace-all 'src/**' --pattern foo --replacement bar --dry-run
 *
 * Run `tiny-edit --help` for the full list of commands.
 *
 * @version 1.0.0
 */

import { prompts } from './shared/prompts.mjs';
import { observe } from './BinEvents.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { run } from './edit/cli.mjs';

if (isMain(import.meta) && canRun('tiny-edit')) {
  // `process.exit()` would terminate the process before Node flushes a piped
  // stdout, truncating the report at the size of the pipe buffer (64/128 KiB).
  // Assigning `process.exitCode` lets the process end on its own, after the
  // stream is drained, while still reporting the right code to the shell.
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--prompt') {
      args.shift();
      console.error(prompts.edit);
      if (!args.length) args.push('--help');
    }
    process.exitCode = await observe('edit', 'cli', args, () => run(args));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
