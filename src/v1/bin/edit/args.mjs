#!/usr/bin/env node
/**
 * Separate positional arguments from flags and their values.
 *
 * @fileoverview Argument parser used by `tiny-edit`.
 *
 * The parser is deliberately declarative: every command lists the flags it
 * accepts, so `--help` and the error messages stay in sync with the code and an
 * unknown option is a hard error instead of a silent typo.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/**
 * Result of parsing a command line.
 * @typedef {Object} ParsedArgs - Command name, positional arguments and option values.
 * @property {string} command The command, or an empty string.
 * @property {string[]} positional Positional arguments after the command.
 * @property {Map<string, string[]>} values Flags that take a value.
 * @property {Set<string>} flags Boolean flags.
 */

/**
 * Parses `argv` into a command, its positional arguments and its flags.
 *
 * A flag is a boolean when it is listed in `booleanFlags` or when the next token
 * starts with `-`; otherwise it consumes the next token. `--name=value` is
 * always accepted.
 *
 * @param {string[]} argv - Command-line arguments to parse.
 * @param {{ booleanFlags?: Iterable<string>, knownFlags?: Iterable<string> }} [options] - Configuration for `parseArgs`.
 * @returns {ParsedArgs} - Parsed command-line options.
 * @since — v1.30.8
 */
export function parseArgs(argv, options = {}) {
  const booleanFlags = new Set(options.booleanFlags ?? []);
  const knownFlags = options.knownFlags ? new Set(options.knownFlags) : null;

  /**
   * Collect values in command-line order.
   * @type {Map<string, string[]>} - All values supplied for each option.
   */
  const values = new Map();
  /**
   * Track options used as switches.
   * @type {Set<string>} - Flag names without values.
   */
  const flags = new Set();
  /**
   * Preserve the order of command operands.
   * @type {string[]} - Arguments left after option parsing.
   */
  const positional = [];

  let command = '';
  let index = 0;

  // The first token is the command, unless it is a flag (`--help`, `--version`).
  if (argv.length > 0 && !argv[0].startsWith('-')) {
    command = argv[0];
    index = 1;
  }

  const push = (name, value) => {
    if (!values.has(name)) values.set(name, []);
    values.get(name).push(value);
  };

  for (; index < argv.length; index += 1) {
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

    // A typo in a flag used to be a silent no-op, which is the worst possible
    // outcome for a tool that edits files. When the caller declares the full
    // set, anything else is a usage error.
    if (knownFlags && !knownFlags.has(name)) {
      throw new Error(`Unknown option: ${name}. Run with --help to see the options.`);
    }

    if (inline !== undefined) {
      push(name, inline);
      continue;
    }

    if (booleanFlags.has(name)) {
      flags.add(name);
      continue;
    }

    const next = argv[index + 1];
    const nextIsFlag =
      next === undefined ||
      next === '--' ||
      (knownFlags ? knownFlags.has(next.split('=')[0]) : next.startsWith('-') && next !== '-');
    if (nextIsFlag) {
      flags.add(name);
      continue;
    }

    push(name, next);
    index += 1;
  }

  return { command, positional, values, flags };
}

/**
 * Last value of a flag.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {string|undefined} - Option value or `undefined` when omitted.
 * @since — v1.30.8
 */
export function value(args, name) {
  const list = args.values.get(name);
  return list ? list[list.length - 1] : undefined;
}

/**
 * Every value of a flag.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {string[]} - Values supplied for the option.
 * @since — v1.30.8
 */
export function values(args, name) {
  return args.values.get(name) ?? [];
}

/**
 * `true` when the flag is present.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {boolean} - `true` when the flag is present.
 * @since — v1.30.8
 */
export function has(args, name) {
  return args.flags.has(name);
}
