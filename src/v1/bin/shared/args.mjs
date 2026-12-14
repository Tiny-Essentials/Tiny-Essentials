#!/usr/bin/env node
/**
 * @fileoverview Command line parsing shared by the binaries in `src/v1/bin`.
 *
 * The parser is intentionally tiny and dependency free. It understands
 * `--flag`, `--key value`, `--key=value`, repeated flags and `--` to stop
 * parsing. Everything that is not a flag is a positional argument.
 *
 * A caller declares which flags take a value; every other `--name` is a boolean
 * flag. That is the only thing the four binaries disagreed on, so it is the only
 * thing they have to say.
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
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
 * @typedef {Object} ParseOptions
 * @property {Iterable<string>} [valueFlags] Flags that consume the next token.
 * @property {Iterable<string>} [booleanFlags] Flags that never do.
 */

/**
 * Parses `argv` into flags, values and positionals.
 *
 * A flag listed in `booleanFlags` is always a boolean, even when the next token
 * looks like a value. A flag listed in `valueFlags` always consumes the next
 * token. Anything else is a boolean when the next token starts with `-`.
 *
 * @param {string[]} argv - Command-line arguments to parse.
 * @param {ParseOptions} [options] - Configuration for `parseArgs`.
 * @returns {ParsedArgs} - Parsed command-line options.
 * @since — v1.30.3
 */
export function parseArgs(argv, options = {}) {
  const valueFlags = new Set(options.valueFlags ?? []);
  const booleanFlags = new Set(options.booleanFlags ?? []);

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

    if (booleanFlags.has(name)) {
      flags.add(name);
      continue;
    }

    if (inline !== undefined) {
      push(name, inline);
      continue;
    }

    if (valueFlags.has(name)) {
      const next = argv[index + 1];
      if (next !== undefined) {
        push(name, next);
        index += 1;
      } else {
        flags.add(name);
      }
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
  return args.values.get(name) ?? [];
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
 * Splits every value of a flag on a comma and drops the empty entries.
 *
 * @param {ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} name - Command-line option name.
 * @returns {string[]} - Values supplied for the named option.
 * @since — v1.30.6
 */
export function list(args, name) {
  return values(args, name)
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim())
    .filter(Boolean);
}
