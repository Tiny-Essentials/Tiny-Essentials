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

/**
 * Flags that always take a value, even when the value starts with `-`.
 *
 * Without this list `--description '- item'` would be read as the boolean flag
 * `--description` followed by an unknown flag, because the value looks like a
 * flag. Every other flag keeps the heuristic of consuming the next token only
 * when it does not start with `-`.
 */
const VALUE_FLAGS = new Set(['--description', '--set', '--add-tag', '--remove-tag']);

/**
 * Position of every flag on the command line, keyed by the object returned by
 * {@link parseArgs}. A WeakMap keeps the public shape of the result unchanged.
 *
 * @type {WeakMap<object, Map<string, number>>}
 */
const FLAG_ORDER = new WeakMap();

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
 * Parses the Args media data.
 * @param {string[]} argv - Command-line arguments to parse.
 * @returns {ParsedArgs} - Parsed command-line options.
 * @since — v1.30.3
 */
export function parseArgs(argv) {
  /** @type {Set<string>} */
  const flags = new Set();
  /** @type {Map<string, string[]>} */
  const values = new Map();
  /** @type {string[]} */
  const positional = [];
  /** @type {Map<string, number>} */
  const order = new Map();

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
      order.set(name, index);
      continue;
    }

    if (inline !== undefined) {
      push(name, inline);
      continue;
    }

    const next = argv[index + 1];

    // A known value flag always consumes the next token, even when it starts
    // with `-`, so `--description '- item'` works.
    if (VALUE_FLAGS.has(name) && next !== undefined) {
      push(name, next);
      index += 1;
      continue;
    }

    if (next === undefined || (next.startsWith('-') && next !== '-')) {
      flags.add(name);
      order.set(name, index);
      continue;
    }

    push(name, next);
    index += 1;
  }

  const result = { flags, values, positional };
  FLAG_ORDER.set(result, order);
  return result;
}

/**
 * Reads the last value of a flag.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {string|undefined} - The last value of a flag.
 * @since — v1.30.3
 */
export function value(args, name) {
  const list = args.values.get(name);
  return list ? list[list.length - 1] : undefined;
}

/**
 * Reads every value of a flag.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {string[]} - Values supplied for the option.
 * @since — v1.30.3
 */
export function values(args, name) {
  return args.values.get(name) || [];
}

/**
 * `true` when the flag is present.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {boolean} - `true` when the flag is present.
 * @since — v1.30.3
 */
export function has(args, name) {
  return args.flags.has(name);
}

/**
 * Returns the position of a flag on the command line, or `-1`.
 *
 * Used to implement last-wins for pairs like `--no-description` and
 * `--has-description`: the one that appears last is the one that wins.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {number} - The position of a flag on the command line, or `-1`.
 * @since — v1.30.8
 */
export function flagIndex(args, name) {
  const order = FLAG_ORDER.get(args);
  return order && order.has(name) ? order.get(name) : -1;
}
