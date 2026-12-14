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
 * @param {boolean} enabled - Whether to enable the feature.
 * @returns {Record<keyof typeof COLORS, (value: string) => string>} - A colorizer that can be disabled with `--no-color`.
 * @since — v1.30.3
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
 * @param {string} cwd - Working directory for relative paths.
 * @param {string} file - Path of the file being processed.
 * @param {number} line - Line being processed.
 * @returns {string} - Source location formatted for display.
 * @since — v1.30.3
 */
export function location(cwd, file, line) {
  const path = relative(cwd, file) || file;
  return line ? `${path}:${line}` : path;
}

/**
 * Renders a block as a fenced code block, with the `*` gutter removed.
 *
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @param {number} [indent] - Indent used by `blockSnippet`.
 * @returns {string} - Excerpt of the documentation block.
 * @since — v1.30.3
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
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @returns {string} - Range of source lines covered by the selection.
 * @since — v1.30.3
 */
export function lineRange(block) {
  return block.endLine && block.endLine !== block.startLine
    ? `${block.startLine}-${block.endLine}`
    : String(block.startLine);
}

/**
 * Formats a block location as `file:start-end`.
 *
 * @param {string} cwd - Working directory for relative paths.
 * @param {string} file - Path of the file being processed.
 * @param {import('./parser.mjs').JsdocBlock} block - JSDoc block to process.
 * @returns {string} - File and line identifying the block.
 * @since — v1.30.3
 */
export function blockLocation(cwd, file, block) {
  return `${relative(cwd, file) || file}:${lineRange(block)}`;
}

/**
 * Renders a list of matches as text.
 *
 * @param {Object} options - Configuration for `formatMatches`.
 * @param {string} options.cwd - Working directory for relative paths.
 * @param {Array<{ file: import('./parser.mjs').ParsedFile, block: import('./parser.mjs').JsdocBlock }>} options.matches - Matches used by `formatMatches`.
 * @param {ReturnType<typeof createColors>} options.colors - Colors used by `formatMatches`.
 * @param {boolean} [options.showSource] - Whether to enable `showSource`.
 * @returns {string} - Formatted list of matches.
 * @since — v1.30.3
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
 * @param {Record<string, string|number>} data - Data for `formatSummary`.
 * @param {ReturnType<typeof createColors>} colors - Colors used by `formatSummary`.
 * @returns {string} - Summary of the operation for display.
 * @since — v1.30.3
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
 * @param {number} [size] - Size used by `progressBar`.
 * @returns {string} - Text representation of the current progress.
 * @since — v1.30.3
 */
export function progressBar(percent, size = 24) {
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * size);
  return `${'█'.repeat(filled)}${'░'.repeat(size - filled)}`;
}

/**
 * Prints a value as JSON.
 *
 * @param {unknown} value - Value to serialize.
 * @returns {string} - JSON representation of the input.
 * @since — v1.30.3
 */
export function toJson(value) {
  return JSON.stringify(value, null, 2);
}
