#!/usr/bin/env node
/**
 * @fileoverview Runs `tiny-verify-hash` against the local `dist` folder.
 *
 * `tiny-verify-hash` requires both folders, which makes the command awkward to
 * put in a `package.json` script: the reference is a CLI argument, but the
 * folder being verified is always `dist` in this repository. A shell alias
 * (`sh -c '...' --`) would do the job on POSIX, but not on Windows, so the
 * forwarding lives in Node instead.
 *
 * Usage:
 *   npm run verify:hash -- ../Tiny-Essentials-clone/dist
 *
 * Which is the same as:
 *
 *   node src/v1/bin/verifyHash.mjs ../Tiny-Essentials-clone/dist dist
 *
 * @version 1.0.0
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The folder that is always verified by the `verify:hash` script. */
const TARGET = 'dist';

const cli = fileURLToPath(new URL('../dist/v1/bin/verifyHash.mjs', import.meta.url));
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2), TARGET], {
  stdio: 'inherit',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(2);
}

process.exit(result.status ?? 1);
