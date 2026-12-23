#!/usr/bin/env node
import TinyCoder from '../coder/TinyCoder.mjs';
import { canRun, isMain } from './shared/isMain.mjs';
import { prompts } from './shared/prompts.mjs';
import { observe, binEvents } from './BinEvents.mjs';
export { TinyCoder as default, TinyCoder };
/**
 * CLI lifecycle events for TinyCoder.
 * @since — v1.30.16
 */
export const events = binEvents.coder;

const usage =
  'tiny-coder [--prompt] --env <file> list | create <title> | show <id> | read <id> <file> | jsdoc <id> <file>';

/**
 * Manage local conversations without requiring a model or sending data externally.
 * @param {string[]} args Arguments following the executable.
 */
async function run(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  const [flag, file, command, value, path] = args;
  const lengths = new Map([
    ['list', 3],
    ['create', 4],
    ['show', 4],
    ['read', 5],
    ['jsdoc', 5],
  ]);
  if (flag !== '--env' || lengths.get(command) !== args.length) throw new Error(usage);
  const coder = new TinyCoder(file);
  try {
    let result;
    switch (command) {
      case 'list':
        result = await coder.list();
        break;
      case 'create':
        result = await coder.create(value);
        break;
      case 'show':
        result = await coder.get(value);
        break;
      case 'read':
      case 'jsdoc':
        result = await coder.tool(value, { name: command, file: path });
        break;
    }
    console.log(JSON.stringify(result));
  } finally {
    await coder.close();
  }
}

if (isMain(import.meta) && canRun('tiny-coder')) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--prompt') {
      args.shift();
      console.error(prompts.coder);
    }
    process.exitCode = await observe('coder', 'cli', args, async () => {
      await run(args.length ? args : ['--help']);
      return 0;
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
