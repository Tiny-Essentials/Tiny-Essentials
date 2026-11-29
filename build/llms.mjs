#!/usr/bin/env node
/**
 * @fileoverview Generates the LLM/agent oriented documentation layer.
 *
 * The build output (`dist/`) is what a consumer actually installs, so it must be
 * possible to understand the whole package by reading files that live inside it.
 * This script reads `package.json` (the single source of truth for the public
 * API) plus the hand-written `docs/` folder and emits, inside `dist/`:
 *
 * - `llms.txt`      -> index following https://llmstxt.org/
 * - `llms-full.txt` -> every documentation file concatenated in one file
 * - `AGENTS.md`     -> usage guide written for coding agents
 * - `api.json`      -> machine readable index (entrypoints, docs, summaries)
 *
 * The generated `AGENTS.md` is the *consumer* guide. The repository root also
 * has an `AGENTS.md`, but that one explains how to maintain the project.
 *
 * Path convention used by every generated file:
 *
 * - Markdown links are relative to the file that contains them (`../docs/...`).
 * - Path strings inside `api.json` are relative to the **package root** and never
 *   start with `./`, so they can be resolved with `path.join(packageRoot, value)`.
 *   They are never relative to `dist/`, which would produce `dist/dist/...`.
 *
 * Usage:
 *   node build/llms.mjs [--root <dir>] [--out <dir>] [--quiet]
 *
 * @version 2.0.0
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Order used when rendering the groups. Anything not listed goes last. */
const GROUP_ORDER = ['root', 'basics', 'regexp', 'jsdoc', 'fileManager', 'libs', 'webTemplates'];

/** Files larger than this are listed but never inlined in `llms-full.txt`. */
const MAX_INLINE_BYTES = 512 * 1024;

/** Explains the path fields emitted in `api.json`. */
const PATH_LEGEND = {
  base: 'package root (no leading ./)',
  types: 'TypeScript declarations (published)',
  import: 'ESM entry point (published)',
  require: 'CommonJS entry point (published)',
  source: 'original .mjs file (repository only, not published)',
  doc: 'Markdown documentation (published)',
};

/**
 * Formats a byte count using binary units.
 *
 * @param {number} bytes - The value in bytes.
 * @returns {string} A human readable size, e.g. `12.3 kB`.
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  const units = ['B', 'kB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Collapses whitespace and trims a string to a single readable line.
 *
 * @param {string} value - The raw text.
 * @param {number} [maxLength=280] - Maximum length before the text is cut.
 * @returns {string} The normalized text.
 */
function toOneLine(value, maxLength = 280) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  if (lastStop > maxLength * 0.5) return cut.slice(0, lastStop + 1).trim();
  return `${cut.trimEnd()}…`;
}

/**
 * Escapes the characters that would break a Markdown table cell.
 *
 * @param {string} value - The raw cell content.
 * @returns {string} The escaped content.
 */
function escapeCell(value) {
  return String(value || '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/**
 * Converts a path to the POSIX separators used by every generated file.
 *
 * @param {string} value - The path to normalize.
 * @returns {string} The POSIX path.
 */
function toPosix(value) {
  return value.split(sep).join(posix.sep);
}

/**
 * Normalizes a `package.json` path into the format used by `api.json`.
 *
 * Every path is relative to the package root and never starts with `./`, so it
 * can be passed straight to `path.join(packageRoot, value)` without producing
 * `dist/dist/...` or `././dist/...`.
 *
 * @param {string|null|undefined} value - The raw path from `package.json`.
 * @returns {string|null} The normalized path, or `null`.
 */
function normalizePath(value) {
  if (!value) return null;
  return value.replace(/^\.\//, '');
}

/**
 * Recursively lists files inside a directory.
 *
 * @param {string} dir - Absolute directory path.
 * @param {string[]} [extensions] - Optional extension allow list.
 * @returns {string[]} Absolute file paths.
 */
function listFiles(dir, extensions) {
  if (!existsSync(dir)) return [];
  const output = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      output.push(...listFiles(fullPath, extensions));
    } else if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
      output.push(fullPath);
    }
  }
  return output;
}

/**
 * Extracts the exported symbol names from a source file.
 *
 * @param {string|null} filePath - Absolute path to the source file.
 * @returns {string[]} The exported symbol names.
 */
function readSymbols(filePath) {
  if (!filePath || !existsSync(filePath)) return [];

  let source = '';
  try {
    source = readFileSync(filePath, 'utf8');
  } catch {
    return [];
  }

  const symbols = new Set();
  const exportedRegex =
    /export\s+(?:default\s+)?(?:abstract\s+)?(?:class|function|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  let match = exportedRegex.exec(source);
  while (match) {
    symbols.add(match[1]);
    match = exportedRegex.exec(source);
  }

  if (symbols.size) return [...symbols];

  // Fall back to the top level declarations when the file has no `export` keyword
  // (the barrel modules re-export them, so they are still public).
  const declaredRegex =
    /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|function)\s+([A-Za-z_$][\w$]*)/gm;
  let declared = declaredRegex.exec(source);
  while (declared) {
    symbols.add(declared[1]);
    declared = declaredRegex.exec(source);
  }

  return [...symbols];
}

/**
 * Extracts a short summary from a Markdown documentation file.
 *
 * @param {string|null} filePath - Absolute path to the Markdown file.
 * @returns {string} A single line summary, or an empty string.
 */
function readDocSummary(filePath) {
  if (!filePath || !existsSync(filePath)) return '';

  let source = '';
  try {
    source = readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }

  const withoutCode = source.replace(/```[\s\S]*?```/g, '');
  const paragraph = [];

  for (const rawLine of withoutCode.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      if (paragraph.length) break;
      continue;
    }
    // Skip headings, badges, HTML comments and horizontal rules.
    if (/^(#{1,6}\s|\[!\[|<!--|={3,}$|-{3,}$)/.test(line)) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(line);
  }

  const text = paragraph.join(' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  return toOneLine(text, 240);
}

/**
 * Resolves the documentation file that belongs to a public entrypoint.
 *
 * @param {string} docsRoot - Absolute path to `docs/v1`.
 * @param {string} subpath - The export subpath, e.g. `./libs/utils/TinyCloner`.
 * @returns {string|null} The absolute doc path, when it exists.
 */
function resolveDocFile(docsRoot, subpath) {
  if (subpath === '.') {
    const readme = join(docsRoot, 'README.md');
    return existsSync(readme) ? readme : null;
  }
  const candidate = join(docsRoot, `${subpath.replace(/^\.\//, '')}.md`);
  return existsSync(candidate) ? candidate : null;
}

/**
 * Builds the group name used to organize an entrypoint in the generated docs.
 *
 * @param {string} subpath - The export subpath.
 * @returns {string} The group name.
 */
function resolveGroup(subpath) {
  if (subpath === '.') return 'root';
  const parts = subpath.replace(/^\.\//, '').split('/');
  if (parts[0] === 'libs' && parts.length > 2) return `libs/${parts[1]}`;
  return parts[0];
}

/**
 * Generates the LLM oriented documentation artifacts.
 *
 * @param {object} [options] - Generator options.
 * @param {string} [options.root] - Repository root. Defaults to `process.cwd()`.
 * @param {string} [options.out] - Output directory. Defaults to `<root>/dist`.
 * @param {boolean} [options.quiet] - Disables the console output.
 * @returns {{ files: string[], entrypoints: number, docs: number }} A summary.
 */
export function buildLlmDocs(options = {}) {
  const root = resolve(options.root || process.cwd());
  const outDir = resolve(options.out || join(root, 'dist'));
  const log = options.quiet ? () => {} : (message) => console.log(message);

  const pkgPath = join(root, 'package.json');
  if (!existsSync(pkgPath)) {
    throw new Error(`package.json not found at "${pkgPath}".`);
  }

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const docsRoot = join(root, 'docs', 'v1');
  const generatedAt = new Date().toISOString();

  mkdirSync(outDir, { recursive: true });

  /**
   * Converts an absolute path into a Markdown link relative to the output dir.
   *
   * `docs/` is published as a sibling of `dist/`, so a link such as
   * `../docs/v1/README.md` is valid inside the published package and must be
   * kept as-is. Links are only dropped when they would escape the package root.
   *
   * @param {string} absolutePath - The file the link points to.
   * @returns {string} A POSIX relative link, always starting with `./` or `../`.
   */
  const toLink = (absolutePath) => {
    const link = toPosix(relative(outDir, absolutePath));
    return link.startsWith('.') ? link : `./${link}`;
  };

  // -------------------------------------------------------------------
  // 1. Collect every public entrypoint declared in package.json#exports
  // -------------------------------------------------------------------
  /** @type {Map<string, any>} */
  const entrypoints = new Map();
  const assets = [];

  for (const [subpath, target] of Object.entries(pkg.exports || {})) {
    if (subpath.includes('*')) {
      assets.push({ subpath, target });
      continue;
    }

    const normalized =
      typeof target === 'string'
        ? { types: null, import: normalizePath(target), require: normalizePath(target) }
        : {
            types: normalizePath(target.types),
            import: normalizePath(target.import),
            require: normalizePath(target.require),
          };

    const importTarget = normalized.import || normalized.require || '';
    const sourcePath = importTarget ? join(root, importTarget.replace(/^dist\//, 'src/')) : null;
    const sourceFile = sourcePath && existsSync(sourcePath) ? sourcePath : null;
    const docFile = resolveDocFile(docsRoot, subpath);

    entrypoints.set(subpath, {
      subpath,
      specifier: subpath === '.' ? pkg.name : `${pkg.name}${subpath.slice(1)}`,
      group: resolveGroup(subpath),
      types: normalized.types,
      import: normalized.import,
      require: normalized.require,
      source: sourceFile ? toPosix(relative(root, sourceFile)) : null,
      doc: docFile ? toPosix(relative(root, docFile)) : null,
      docLink: docFile ? toLink(docFile) : null,
      summary: readDocSummary(docFile),
      symbols: readSymbols(sourceFile),
    });
  }

  const sorted = [...entrypoints.values()].sort((a, b) => {
    const groupA = GROUP_ORDER.indexOf(a.group.split('/')[0]);
    const groupB = GROUP_ORDER.indexOf(b.group.split('/')[0]);
    const rankA = groupA === -1 ? Number.MAX_SAFE_INTEGER : groupA;
    const rankB = groupB === -1 ? Number.MAX_SAFE_INTEGER : groupB;
    if (rankA !== rankB) return rankA - rankB;
    if (a.group !== b.group) return a.group.localeCompare(b.group);
    return a.subpath.localeCompare(b.subpath);
  });

  /** @type {Map<string, typeof sorted>} */
  const groups = new Map();
  for (const entry of sorted) {
    if (!groups.has(entry.group)) groups.set(entry.group, []);
    groups.get(entry.group).push(entry);
  }

  const docFiles = listFiles(docsRoot, ['.md']).sort();
  const written = [];

  /**
   * Writes a file inside the output directory and records its path.
   *
   * @param {string} fileName - File name relative to the output directory.
   * @param {string} content - File content.
   * @returns {void}
   */
  const emit = (fileName, content) => {
    const target = join(outDir, fileName);
    mkdirSync(resolve(target, '..'), { recursive: true });
    writeFileSync(target, content, 'utf8');
    written.push(fileName);
  };

  // -------------------------------------------------------------------
  // 2. llms.txt — the index
  // -------------------------------------------------------------------
  const llms = [];
  llms.push(`# ${pkg.name}`, '');
  llms.push(
    '> **This is the published package.** The files here describe how to *use*',
    `> \`${pkg.name}\`. To change the library itself, read \`AGENTS.md\` in the`,
    '> repository root instead.',
    '>',
    `> ${toOneLine(pkg.description, 400)}`,
    '',
  );
  llms.push(
    `Version ${pkg.version} · ${sorted.length} entrypoints · ` +
      `${docFiles.length} documentation files · generated ${generatedAt}`,
    '',
  );
  llms.push(
    'Every module below is importable on its own. Prefer the deepest subpath that',
    'solves the problem: it keeps the consumer bundle small and the types precise.',
    '',
  );
  llms.push('## Start here', '');
  llms.push('- [AGENTS.md](./AGENTS.md): how to use this package (read first)');
  llms.push('- [api.json](./api.json): machine readable index of every entrypoint');
  llms.push('- [llms-full.txt](./llms-full.txt): every documentation file in one file');
  const docsReadme = join(docsRoot, 'README.md');
  const docsExports = join(docsRoot, 'Exports.md');
  if (existsSync(docsReadme)) {
    llms.push(`- [Documentation home](${toLink(docsReadme)}): full documentation index`);
  }
  if (existsSync(docsExports)) {
    llms.push(`- [Exports map](${toLink(docsExports)}): every public subpath`);
  }
  llms.push('');

  for (const [group, entries] of groups) {
    llms.push(`## ${group === 'root' ? 'Root entrypoints' : group}`, '');
    for (const entry of entries) {
      const label = entry.subpath === '.' ? pkg.name : entry.subpath.replace(/^\.\//, '');
      const name = entry.docLink ? `[\`${label}\`](${entry.docLink})` : `\`${label}\``;
      llms.push(entry.summary ? `- ${name}: ${entry.summary}` : `- ${name}`);
    }
    llms.push('');
  }

  if (assets.length) {
    llms.push('## Assets', '');
    for (const asset of assets) {
      llms.push(`- \`${asset.subpath}\`: wildcard export`);
    }
    llms.push('');
  }

  emit('llms.txt', `${llms.join('\n')}\n`);

  // -------------------------------------------------------------------
  // 3. api.json — machine readable index
  // -------------------------------------------------------------------
  const api = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license || null,
    repository: pkg.repository?.url || pkg.repository || null,
    homepage: pkg.homepage || null,
    generatedAt,
    paths: PATH_LEGEND,
    entrypoints: Object.fromEntries(
      sorted.map((entry) => [
        entry.subpath,
        {
          specifier: entry.specifier,
          group: entry.group,
          summary: entry.summary || null,
          symbols: entry.symbols,
          types: entry.types,
          import: entry.import,
          require: entry.require,
          source: entry.source,
          doc: entry.doc,
        },
      ]),
    ),
    bins: pkg.bin || {},
    assets: assets.map((asset) => asset.subpath),
    docs: {
      index: existsSync(join(docsRoot, 'README.md')) ? 'docs/v1/README.md' : null,
      exports: existsSync(join(docsRoot, 'Exports.md')) ? 'docs/v1/Exports.md' : null,
      files: docFiles.map((file) => toPosix(relative(root, file))),
    },
  };
  emit('api.json', `${JSON.stringify(api, null, 2)}\n`);

  // -------------------------------------------------------------------
  // 4. AGENTS.md — the guide an agent reads before writing code
  // -------------------------------------------------------------------
  const rootEntry = api.entrypoints['.'];
  const agents = [];
  agents.push(`# ${pkg.name} — agent guide`, '');
  agents.push(`> ${toOneLine(pkg.description, 400)}`, '');
  agents.push(
    `This file is generated by \`build/llms.mjs\` for **${pkg.name}@${pkg.version}**.`,
    'It describes the published package. Read it before writing code that imports it.',
    '',
    '> **Looking for how to modify the library?** This is the *consumer* guide.',
    '> The repository root has a different `AGENTS.md` that explains how to work',
    '> on the source, run the build and add a new module.',
    '',
  );

  agents.push('## 1. Install', '');
  agents.push('```bash', `npm install ${pkg.name}`, '```', '');
  agents.push(
    'The package ships ESM (`.mjs`), CommonJS (`.cjs`) and TypeScript declarations',
    '(`.d.mts`). Both `import` and `require` are supported through the `exports` map.',
    '',
  );

  agents.push('## 2. Import rules', '');
  agents.push(
    'Always import from the deepest subpath that exposes what you need. The root',
    'entrypoint re-exports everything and defeats tree-shaking.',
    '',
  );
  agents.push('```js');
  agents.push('// ❌ pulls the whole library');
  agents.push(`import { TinyCloner } from '${pkg.name}';`);
  agents.push('');
  agents.push('// ✅ only the module you need');
  agents.push(`import TinyCloner from '${pkg.name}/libs/utils/TinyCloner';`);
  agents.push('```', '');
  agents.push(
    'Named exports live in the barrel modules (`' + pkg.name + '/basics`,',
    `\`${pkg.name}/regexp\`, \`${pkg.name}/fileManager\`). Everything else is a`,
    'default export of a single class or function.',
    '',
  );

  agents.push('## 3. Entrypoints', '');
  agents.push('| Import | Symbols | Summary |');
  agents.push('| :----- | :------ | :------ |');
  for (const entry of sorted) {
    const symbols = entry.symbols.length ? entry.symbols.slice(0, 3).join(', ') : '—';
    const summary = escapeCell(entry.summary || '—');
    agents.push(`| \`${entry.specifier}\` | \`${escapeCell(symbols)}\` | ${summary} |`);
  }
  agents.push('');

  let section = 4;
  if (pkg.bin && Object.keys(pkg.bin).length) {
    agents.push(`## ${section}. CLI`, '');
    for (const [name, target] of Object.entries(pkg.bin)) {
      agents.push(`- \`${name}\` → \`${target}\``);
    }
    agents.push('');
    section += 1;
  }

  agents.push(`## ${section}. Where the code lives`, '');
  agents.push(
    'Every subpath maps to a file inside this package. Paths in `api.json` are',
    'relative to the **package root** (never to `dist/`):',
    '',
    '| Field | Points to |',
    '| :---- | :-------- |',
    ...Object.entries(PATH_LEGEND)
      .filter(([key]) => key !== 'base')
      .map(([key, value]) => `| \`${key}\` | ${value} |`),
    '',
    '```json',
    JSON.stringify({ entrypoints: { '.': rootEntry } }, null, 2),
    '```',
    '',
  );
  agents.push('---', '');
  agents.push(`Generated on ${generatedAt}. Regenerate with \`npm run docs:llm\`.`);
  agents.push('');
  emit('AGENTS.md', `${agents.join('\n')}\n`);

  // -------------------------------------------------------------------
  // 5. llms-full.txt — every documentation file in a single stream
  // -------------------------------------------------------------------
  const full = [];
  full.push(`# ${pkg.name} — full documentation`);
  full.push('');
  full.push(toOneLine(pkg.description, 500));
  full.push('');
  full.push(`Version ${pkg.version} · generated ${generatedAt}`);
  full.push('');

  for (const file of docFiles) {
    const stats = statSync(file);
    full.push('');
    full.push('='.repeat(78));
    full.push(`FILE: ${toPosix(relative(root, file))}`);
    full.push('='.repeat(78));
    full.push('');
    if (stats.size > MAX_INLINE_BYTES) {
      full.push(`[skipped: ${formatBytes(stats.size)} exceeds the inline limit]`);
      full.push('');
      continue;
    }
    full.push(readFileSync(file, 'utf8').trimEnd());
    full.push('');
  }
  emit('llms-full.txt', `${full.join('\n')}\n`);

  const totalBytes = written.reduce((total, file) => {
    const target = join(outDir, file);
    return total + (existsSync(target) && statSync(target).isFile() ? statSync(target).size : 0);
  }, 0);

  log(
    `[llms] ${written.length} artifact(s) written to ${toPosix(relative(process.cwd(), outDir)) || '.'} ` +
      `(${formatBytes(totalBytes)}): ${written.join(', ')}`,
  );

  return { files: written, entrypoints: sorted.length, docs: docFiles.length };
}

/**
 * Minimal CLI wrapper.
 *
 * @returns {void}
 */
function main() {
  const args = process.argv.slice(2);
  const options = { quiet: false };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--root') options.root = args[(index += 1)];
    else if (arg === '--out') options.out = args[(index += 1)];
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node build/llms.mjs [--root <dir>] [--out <dir>] [--quiet]');
      return;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  buildLlmDocs(options);
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  try {
    main();
  } catch (error) {
    console.error(`[llms] ${error.message}`);
    process.exit(1);
  }
}
