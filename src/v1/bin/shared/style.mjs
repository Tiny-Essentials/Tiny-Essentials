#!/usr/bin/env node
/**
 * @fileoverview ANSI styling shared by the binaries in `src/v1/bin`.
 *
 * Every command used to carry its own copy of the same escape codes, and the
 * ones that were added later ended up with no color at all. This module is the
 * single place that knows how a status, a heading or a divider looks, so a new
 * binary only has to ask for a {@link createStyle} and stay consistent with the
 * rest of the tool belt.
 *
 * The style is a plain object (not a function) so it can be extended with one
 * helper per color without fighting the type checker:
 *
 * ```js
 * const style = createStyle();
 * console.log(style.status('success', `wrote ${style.bold('3')} files`));
 * ```
 *
 * This module is internal: it is not listed in `package.json#exports` and it is
 * not a binary. Import it with a relative path.
 *
 * @version 1.0.0
 */

/** ANSI escape codes used by {@link createStyle}. */
const CODES = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  italic: '\u001b[3m',
  underline: '\u001b[4m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  magenta: '\u001b[35m',
  cyan: '\u001b[36m',
  white: '\u001b[37m',
  gray: '\u001b[90m',
};

/**
 * Glyphs used by the reports.
 *
 * They are plain strings (not escape codes), so they are printed even when the
 * color is disabled: a terminal without color still reads better with a `✔`
 * than with the word `OK`.
 * @since — v1.30.7
 */
export const SYMBOLS = Object.freeze({
  success: '✔',
  error: '✖',
  warning: '⚠',
  info: 'ℹ',
  arrow: '→',
  bullet: '•',
  check: '✔',
  cross: '✖',
  sparkle: '✨',
  broom: '🧹',
  search: '🔎',
  package: '📦',
  clock: '⏱',
});

/** Color used by each status kind. */
const STATUS_COLORS = {
  success: 'green',
  error: 'red',
  warning: 'yellow',
  info: 'cyan',
};

/**
 * `true` when the stream accepts ANSI colors.
 *
 * `NO_COLOR` always wins (https://no-color.org), `FORCE_COLOR` opts in even
 * when the output is piped and, without either of them, the stream has to be a
 * TTY. That is what keeps `tiny-* | grep` free of escape codes.
 *
 * @param {NodeJS.WriteStream|{ isTTY?: boolean }} [stream] - Stream used by `supportsColor`.
 * @returns {boolean} - `true` when the stream accepts ANSI colors.
 * @since — v1.30.7
 */
export function supportsColor(stream = process.stdout) {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0') return true;
  return Boolean(stream && stream.isTTY);
}

/**
 * Creates the styler used by a command.
 *
 * @param {boolean} [enabled] When omitted, {@link supportsColor} decides.
 * @returns {Record<string, any>} The styler, with one method per color plus the
 *   helpers described below.
 * @since — v1.30.7
 */
export function createStyle(enabled = supportsColor()) {
  /**
   * Wraps `value` in the requested codes.
   *
   * @param {string|string[]} names - Names used by `paint`.
   * @param {unknown} value - Text to colorize.
   * @returns {string} - Text with terminal color applied when enabled.
   */
  const paint = (names, value) => {
    const text = String(value);
    if (!enabled) return text;

    const prefix = (Array.isArray(names) ? names : [names])
      .map((name) => CODES[name] ?? '')
      .join('');

    return prefix ? `${prefix}${text}${CODES.reset}` : text;
  };

  /** @type {Record<string, any>} */
  const style = {
    enabled,
    paint,

    /**
     * Returns the glyph of a status, or the name itself when it is unknown.
     *
     * @param {string} name
     * @returns {string}
     */
    symbol: (name) => SYMBOLS[name] ?? name,

    /**
     * `✔ message`, colored by the kind of the status.
     *
     * @param {'success'|'error'|'warning'|'info'} kind
     * @param {string} message
     * @returns {string}
     */
    status: (kind, message) => {
      const color = STATUS_COLORS[kind] ?? 'cyan';
      return `${paint(color, SYMBOLS[kind] ?? SYMBOLS.info)} ${message}`;
    },

    /**
     * `Title` in bold cyan, with an optional dim subtitle.
     *
     * @param {string} title
     * @param {string} [subtitle]
     * @returns {string}
     */
    heading: (title, subtitle) => {
      const head = paint(['bold', 'cyan'], title);
      return subtitle ? `${head} ${paint('dim', subtitle)}` : head;
    },

    /**
     * A dim horizontal rule, used to close a report.
     *
     * @param {number} [size]
     * @returns {string}
     */
    divider: (size = 42) => paint('dim', '─'.repeat(size)),
  };

  for (const name of Object.keys(CODES)) {
    if (name === 'reset') continue;
    style[name] = (/** @type {unknown} */ value) => paint(name, value);
  }

  return style;
}
