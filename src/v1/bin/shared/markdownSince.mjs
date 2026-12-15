import { basename, extname } from 'node:path';

/**
 * @param {string} file Path being scanned.
 * @since — v1.30.15
 */
export function isMarkdown(file) {
  return /\.(md|markdown)$/i.test(file);
}

/**
 * Validate the template before either command can write any files.
 * @param {string} [format] Literal Markdown line containing one version placeholder.
 * @since — v1.30.15
 */
export function validateMarkdownFormat(format) {
  if (format === undefined) return;
  if (/[\r\n]/.test(format) || format.split('{version}').length !== 2) {
    throw new Error(
      '--markdown-format requires a single line with exactly one {version} placeholder.',
    );
  }
}

/**
 * Read only the document header, keeping examples and body text opaque.
 * @param {string} file Document path.
 * @param {string[]} lines Document without its byte order mark.
 * @param {string} [format] Optional custom release line.
 * @since — v1.30.15
 */
export function markdownHeader(file, lines, format) {
  validateMarkdownFormat(format);
  const [prefix, suffix] = format?.split('{version}') ?? [];
  const matchRelease = (line) => {
    if (format === undefined) {
      const marker = /^ {0,3}<!--\s*@since(?:\s+((?:(?!-->).)*?))?\s*-->\s*$/.exec(line);
      return marker ? (marker[1]?.trim() ?? '') : null;
    }
    if (!line.startsWith(prefix) || !line.endsWith(suffix)) return null;
    const version = line.slice(prefix.length, line.length - suffix.length);
    return /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version) ? version : null;
  };
  let start = 0;
  const delimiter = lines[0]?.trim();
  if (delimiter === '---' || delimiter === '+++') {
    const end = lines.findIndex((line, i) => i > 0 && line.trim() === delimiter);
    if (end > 0) start = end + 1;
  }
  while (start < lines.length && !lines[start].trim()) start++;
  const startsWithMarker = matchRelease(lines[start] ?? '') !== null;
  const heading = !startsWithMarker && /^ {0,3}#[ \t]+(.+)$/.exec(lines[start] ?? '');
  const setext = !startsWithMarker && !heading && /^ {0,3}=+\s*$/.test(lines[start + 1] ?? '');
  const title = heading
    ? heading[1].replace(/\s+#+\s*$/, '').trim()
    : setext
      ? lines[start].trim()
      : '';
  const insert = title ? start + (setext ? 2 : 1) : Math.min(start, lines.length - 1);
  let index = insert;
  const tags = [];
  const indexes = [];
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim()) {
      const description = matchRelease(line);
      if (description === null) break;
      tags.push({ tag: 'since', description });
      indexes.push(index);
    }
    index++;
  }
  const symbol = {
    kind: 'markdown',
    name: title || basename(file, extname(file)),
    parent: null,
    line: Math.min(start + 1, lines.length),
    needle: '',
    hasSince: tags.length > 0,
    hasJsdoc: false,
    description: title,
    tags,
  };
  return { symbol, insert, indexes };
}
