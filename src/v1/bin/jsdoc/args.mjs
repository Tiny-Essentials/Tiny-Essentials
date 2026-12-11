#!/usr/bin/env node
/**
 * @fileoverview Command line parsing for the JSDoc manager.
 *
 * The parser is intentionally tiny and dependency free. It understands
 * `--flag`, `--key value`, `--key=value`, repeated flags and `--` to stop
 * parsing. Everything that is not a flag is a positional argument.
 *
 * @version 1.0.0
 */

/**
 * @typedef {Object} ParsedArgs
 * @property {Set<string>} flags Flags without a value.
 * @property {Map<string, string[]>} values Flags with one or more values.
 * @property {string[]} positional Positional arguments.
 */

/** Flags that never take a value. */
const BOOLEAN_FLAGS = new Set([
  '--help',
  '-h',
  '--version',
  '-v',
  '--json',
  '--markdown',
  '--dry-run',
  '--quiet',
  '--no-color',
  '--fix',
  '--members',
  '--sort',
  '--check',
  '--staged',
  '--list',
  '--stats',
  '--no-tags',
  '--no-description',
  '--empty',
  '--all',
  '--top-level',
  '--nested',
  '--list-kinds',
  '--has-jsdoc',
  '--no-jsdoc',
  '--has-description',
  '--no-description',
]);

/**
 * @param {string[]} argv
 * @returns {ParsedArgs}
 * @since — v1.30.3
 */
export function parseArgs(argv) {
  /** @type {Set<string>} */
  const flags = new Set();
  /** @type {Map<string, string[]>} */
  const values = new Map();
  /** @type {string[]} */
  const positional = [];

  const push = (key, value) => {
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(value);
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--') {
      positional.push(...argv.slice(index + 1));
      break;
    }

    if (!arg.startsWith('-')) {
      positional.push(arg);
      continue;
    }

    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);

    if (BOOLEAN_FLAGS.has(name)) {
      flags.add(name);
      continue;
    }

    if (inline !== undefined) {
      push(name, inline);
      continue;
    }

    const next = argv[index + 1];
    if (next === undefined || (next.startsWith('-') && next !== '-')) {
      flags.add(name);
      continue;
    }

    push(name, next);
    index += 1;
  }

  return { flags, values, positional };
}

/**
 * Reads the last value of a flag.
 *
 * @param {ParsedArgs} args
 * @param {string} name
 * @returns {string|undefined}
 * @since — v1.30.3
 */
export function value(args, name) {
  const list = args.values.get(name);
  return list ? list[list.length - 1] : undefined;
}

/**
 * Reads every value of a flag.
 *
 * @param {ParsedArgs} args
 * @param {string} name
 * @returns {string[]}
 * @since — v1.30.3
 */
export function values(args, name) {
  return args.values.get(name) || [];
}

/**
 * `true` when the flag is present.
 *
 * @param {ParsedArgs} args
 * @param {string} name
 * @returns {boolean}
 * @since — v1.30.3
 */
export function has(args, name) {
  return args.flags.has(name);
}
