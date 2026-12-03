#!/usr/bin/env node
/**
 * @fileoverview Output helpers.
 *
 * Every command speaks the same three formats: `text` (human), `json` (machine)
 * and `markdown` (documentation). Keeping the formatting here means the commands
 * only deal with data.
 *
 * @version 1.0.0
 */

import { relative } from 'node:path';

const COLORS = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  magenta: '\u001b[35m',
  cyan: '\u001b[36m',
  gray: '\u001b[90m',
};

/**
 * Creates a colorizer that can be disabled with `--no-color`.
 *
 * @param {boolean} enabled
 * @returns {Record<keyof typeof COLORS, (value: string) => string>}
 * @since — v1.30.2
 */
export function createColors(enabled) {
  /** @type {Record<string, (value: string) => string>} */
  const colors = {};
  for (const [name, code] of Object.entries(COLORS)) {
    colors[name] = enabled ? (value) => `${code}${value}${COLORS.reset}` : (value) => value;
  }
  return colors;
}

/**
 * Formats a block location as `file:line`.
 *
 * @param {string} cwd
 * @param {string} file
 * @param {number} line
 * @returns {string}
 * @since — v1.30.2
 */
export function location(cwd, file, line) {
  const path = relative(cwd, file) || file;
  return line ? `${path}:${line}` : path;
}

/**
 * Renders a block as a fenced code block, with the `*` gutter removed.
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @param {number} [indent]
 * @returns {string}
 * @since — v1.30.2
 */
export function blockSnippet(block, indent = 2) {
  const padding = ' '.repeat(indent);
  return block.raw
    .split('\n')
    .map((line) => `${padding}${line}`)
    .join('\n');
}

/**
 * Formats the line range of a block as `12-34` (or `12` when it is a single
 * line).
 *
 * @param {import('./parser.mjs').JsdocBlock} block
 * @returns {string}
 * @since — v1.30.2
 */
export function lineRange(block) {
  return block.endLine && block.endLine !== block.startLine
    ? `${block.startLine}-${block.endLine}`
    : String(block.startLine);
}

/**
 * Formats a block location as `file:start-end`.
 *
 * @param {string} cwd
 * @param {string} file
 * @param {import('./parser.mjs').JsdocBlock} block
 * @returns {string}
 * @since — v1.30.2
 */
export function blockLocation(cwd, file, block) {
  return `${relative(cwd, file) || file}:${lineRange(block)}`;
}

/**
 * Renders a list of matches as text.
 *
 * @param {Object} options
 * @param {string} options.cwd
 * @param {Array<{ file: import('./parser.mjs').ParsedFile, block: import('./parser.mjs').JsdocBlock }>} options.matches
 * @param {ReturnType<typeof createColors>} options.colors
 * @param {boolean} [options.showSource]
 * @returns {string}
 * @since — v1.30.2
 */
export function formatMatches({ cwd, matches, colors, showSource = true }) {
  const lines = [];

  for (const { file, block } of matches) {
    const title = block.tags.find((tag) => tag.tag === 'name');
    const label = title
      ? title.description
      : block.description.split('\n')[0] || '(no description)';
    lines.push(
      `${colors.cyan(blockLocation(cwd, file.file, block))} ${colors.dim('—')} ${colors.bold(label)}`,
    );

    if (showSource) lines.push(blockSnippet(block));
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Renders a table of `label: value` pairs.
 *
 * @param {Record<string, string|number>} data
 * @param {ReturnType<typeof createColors>} colors
 * @returns {string}
 * @since — v1.30.2
 */
export function formatSummary(data, colors) {
  const width = Math.max(...Object.keys(data).map((key) => key.length));
  return Object.entries(data)
    .map(([key, value]) => `${colors.dim(key.padEnd(width))}  ${value}`)
    .join('\n');
}

/**
 * Renders a progress bar.
 *
 * @param {number} percent 0-100
 * @param {number} [size]
 * @returns {string}
 * @since — v1.30.2
 */
export function progressBar(percent, size = 24) {
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * size);
  return `${'█'.repeat(filled)}${'░'.repeat(size - filled)}`;
}

/**
 * Prints a value as JSON.
 *
 * @param {unknown} value
 * @returns {string}
 * @since — v1.30.2
 */
export function toJson(value) {
  return JSON.stringify(value, null, 2);
}
