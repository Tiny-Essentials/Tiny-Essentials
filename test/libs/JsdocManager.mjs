#!/usr/bin/env node
/**
 * @fileoverview End-to-end and unit tests for the JSDoc manager
 * (`src/v1/bin/jsdoc/`).
 *
 * The suite has three layers:
 *
 * 1. **Unit** — every exported helper (parser, filter, writer, coverage,
 *    report, version, files, args) is imported from `dist/` and exercised in
 *    process.
 * 2. **Programmatic API** — `JsdocManager`, `load()` and `parseSource()` are
 *    driven against real files in a throw-away folder.
 * 3. **CLI** — the binary is spawned as a child process so the exit codes and
 *    the rendered output are part of the contract.
 *
 * The tests never touch the repository: everything is written to a temporary
 * folder that is removed at the end.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TestRunner, section } from './_helpers.mjs';

import {
  BETA,
  DECL,
  DEFAULT_EXTENSIONS,
  DEFAULT_TAG_ORDER,
  JsdocManager,
  MEMBER,
  NAMED_TAGS,
  SKIP_DIRECTORIES,
  VERSION,
  VERSION_SUFFIX,
  VERSION_TAGS,
  addTemplate,
  applyTagOperations,
  blockLocation,
  blockSnippet,
  classifyDeclaration,
  classifyDeclarationKinds,
  classifyHeader,
  classifyLine,
  classifyLineKinds,
  clearScopeCache,
  collectDeclarations,
  compareVersions,
  createColors,
  describeDeclaration,
  display,
  escapeRegExp,
  filterDeclarations,
  filterFiles,
  findBlocks,
  fixBlock,
  fixSource,
  formatMatches,
  formatSummary,
  globToRegExp,
  hasTemplate,
  insertBefore,
  isEmptyQuery,
  isGlob,
  isTemplateUsed,
  kindOf,
  kindsOf,
  lineRange,
  load,
  location,
  looksLikeProse,
  matches,
  matchesDeclaration,
  nameOf,
  normalizeKind,
  parseBlock,
  parseExtensions,
  parseFile,
  parseSource,
  parseTag,
  parseTagFilters,
  parseVersion,
  progressBar,
  readDeclaration,
  removeBlock,
  removeTemplate,
  renameTemplates,
  renderBlock,
  renderTag,
  replaceBlock,
  resolveFiles,
  satisfies,
  scopeOf,
  setDescription,
  sortTags,
  summarize,
  tagValue,
  tagsOf,
  templateNames,
  toJson,
  typeExpressions,
  walk,
} from '../../dist/v1/bin/jsdoc/index.mjs';
import {
  has as argHas,
  parseArgs,
  value as argValue,
  values as argValues,
} from '../../dist/v1/bin/jsdoc/args.mjs';
import { parseCommand, run } from '../../dist/v1/bin/jsdoc/cli.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CLI = join(ROOT, 'dist/v1/bin/jsdoc.mjs');

/** A small but complete fixture used by the CLI tests. */
const SAMPLE = `/**
 * A sample function.
 *
 * @param {string} name The name.
 * @returns {string}
 * @since 1.0.0 */
export function greet(name) {
  return \`hi \${name}\`;
}

/**
 * A box.
 *
 * @template T
 */
export class Box {
  /**
   * The value.
   *
   * @returns {T}
   */
  get value() {
    return this._v;
  }
}

export function undocumented(a, b) {
  return a + b;
}
`;

/**
 * Runs the CLI in a child process.
 *
 * @param {string[]} args
 * @param {string} cwd
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
function cli(args, cwd) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/**
 * Runs the CLI in process and captures everything it prints.
 *
 * @param {string[]} argv
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
function runCaptured(argv) {
  const out = [];
  const err = [];
  const log = console.log;
  const error = console.error;
  console.log = (...args) => out.push(args.join(' '));
  console.error = (...args) => err.push(args.join(' '));
  try {
    const code = run(argv);
    return { code, stdout: out.join('\n'), stderr: err.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

/**
 * Runs the `tiny-jsdoc` test-suite.
 *
 * @returns {Promise<void>}
 */
export default async function runTests() {
  const t = new TestRunner('bin/jsdoc');
  const dir = mkdtempSync(join(tmpdir(), 'tiny-jsdoc-'));

  /**
   * Writes a file inside the temporary folder.
   *
   * @param {string} name
   * @param {string} content
   * @returns {string}
   */
  const makeFile = (name, content) => {
    const target = join(dir, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
    return target;
  };

  /**
   * Reads a file as UTF-8.
   *
   * @param {string} file
   * @returns {string}
   */
  const read = (file) => readFileSync(file, 'utf8');

  try {
    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------
    section('constants', '📦');
    t.equal(typeof VERSION, 'string', 'VERSION is a string');
    t.equal(typeof BETA, 'boolean', 'BETA is a boolean');
    t.equal(VERSION_SUFFIX, BETA ? '-beta' : '', 'VERSION_SUFFIX follows BETA');
    t.ok(
      Array.isArray(DEFAULT_EXTENSIONS) && DEFAULT_EXTENSIONS.includes('.mjs'),
      'DEFAULT_EXTENSIONS has .mjs',
    );
    t.ok(NAMED_TAGS instanceof Set && NAMED_TAGS.has('param'), 'NAMED_TAGS has param');
    t.ok(
      Array.isArray(DEFAULT_TAG_ORDER) && DEFAULT_TAG_ORDER.includes('param'),
      'DEFAULT_TAG_ORDER has param',
    );
    t.ok(Array.isArray(VERSION_TAGS) && VERSION_TAGS.includes('since'), 'VERSION_TAGS has since');

    // ---------------------------------------------------------------------
    // version.mjs
    // ---------------------------------------------------------------------
    section('version helpers', '🔢');
    t.deepEqual(
      parseVersion('1.2.3'),
      { major: 1, minor: 2, patch: 3, pre: '' },
      'parseVersion parses a full version',
    );
    t.deepEqual(
      parseVersion('v2'),
      { major: 2, minor: 0, patch: 0, pre: '' },
      'parseVersion accepts a v prefix',
    );
    t.equal(parseVersion('garbage'), null, 'parseVersion rejects garbage');
    t.equal(parseVersion(null), null, 'parseVersion rejects non strings');
    t.equal(compareVersions('1.0.0', '2.0.0'), -1, 'compareVersions lower');
    t.equal(compareVersions('2.0.0', '1.0.0'), 1, 'compareVersions greater');
    t.equal(compareVersions('1.0.0', '1.0.0'), 0, 'compareVersions equal');
    t.equal(compareVersions('1.0.0-beta', '1.0.0'), -1, 'compareVersions pre-release is lower');
    t.equal(compareVersions('1.0.0', '1.0.0-beta'), 1, 'compareVersions release is higher');
    t.equal(
      compareVersions('1.0.0-alpha', '1.0.0-beta'),
      -1,
      'compareVersions orders pre-releases',
    );
    t.equal(compareVersions('abc', 'abd'), -1, 'compareVersions falls back to localeCompare');
    t.equal(satisfies('1.5.0', '^1.2.0'), true, 'satisfies caret hit');
    t.equal(satisfies('2.0.0', '^1.2.0'), false, 'satisfies caret miss');
    t.equal(satisfies('1.2.9', '~1.2.0'), true, 'satisfies tilde hit');
    t.equal(satisfies('1.3.0', '~1.2.0'), false, 'satisfies tilde miss');
    t.equal(satisfies('1.9.9', '1.x'), true, 'satisfies wildcard hit');
    t.equal(satisfies('2.0.0', '1.x'), false, 'satisfies wildcard miss');
    t.equal(satisfies('2.0.0', '*'), true, 'satisfies star');
    t.equal(satisfies('2.0.0', ''), true, 'satisfies empty range');
    t.equal(satisfies('2.0.0', '1.0.0 || 2.0.0'), true, 'satisfies union');
    t.equal(satisfies('1.0.0', '=1.0.0'), true, 'satisfies exact');
    t.equal(satisfies('1.0.1', '>1.0.0'), true, 'satisfies greater than');
    t.equal(satisfies('1.0.0', '<=1.0.0'), true, 'satisfies lower or equal');
    t.equal(satisfies('1.5.0', '>=1.0.0 <2.0.0'), true, 'satisfies intersection');
    t.equal(satisfies('2.0.0', '>=1.0.0 <2.0.0'), false, 'satisfies intersection miss');
    t.equal(satisfies('1.0.0', 'not-a-version'), false, 'satisfies invalid range');

    // ---------------------------------------------------------------------
    // files.mjs
    // ---------------------------------------------------------------------
    section('file discovery', '📁');
    t.equal(isGlob('a*'), true, 'isGlob detects *');
    t.equal(isGlob('a?'), true, 'isGlob detects ?');
    t.equal(isGlob('abc'), false, 'isGlob rejects plain names');
    t.equal(globToRegExp('**/*.js').test('a/b/c.js'), true, 'glob ** matches nested');
    t.equal(globToRegExp('*.js').test('a.js'), true, 'glob * matches a file');
    t.equal(globToRegExp('*.js').test('a/b.js'), false, 'glob * does not cross a slash');
    t.equal(globToRegExp('a?.js').test('ab.js'), true, 'glob ? matches one char');
    t.deepEqual(
      [...parseExtensions(undefined)],
      [...DEFAULT_EXTENSIONS],
      'parseExtensions defaults',
    );
    t.deepEqual([...parseExtensions('js, .ts')], ['.js', '.ts'], 'parseExtensions normalises');
    t.equal(display('/a/b', '/a/b/c/d.js'), 'c/d.js', 'display makes the path relative');
    t.equal(display('/a/b', '/a/b'), '.', 'display of the cwd is a dot');

    const walkDir = join(dir, 'walk');
    makeFile('walk/a.js', 'const a = 1;');
    makeFile('walk/b.txt', 'nope');
    makeFile('walk/sub/c.js', 'const c = 1;');
    makeFile('walk/node_modules/x.js', 'const x = 1;');
    const walked = walk(walkDir, parseExtensions(undefined));
    t.equal(walked.length, 2, 'walk skips node_modules and unknown extensions');
    t.ok(
      walked.every((file) => file.endsWith('.js')),
      'walk only returns supported files',
    );
    t.equal(
      resolveFiles([join(walkDir, 'a.js')], {
        cwd: walkDir,
        extensions: parseExtensions(undefined),
      }).length,
      1,
      'resolveFiles accepts a file',
    );
    t.equal(
      resolveFiles([walkDir], { cwd: walkDir, extensions: parseExtensions(undefined) }).length,
      2,
      'resolveFiles walks a folder',
    );
    t.equal(
      resolveFiles(['*.js'], { cwd: walkDir, extensions: parseExtensions(undefined) }).length,
      1,
      'resolveFiles expands a glob',
    );
    t.deepEqual(
      resolveFiles(['missing'], { cwd: walkDir, extensions: parseExtensions(undefined) }),
      [],
      'resolveFiles ignores missing paths',
    );

    // ---------------------------------------------------------------------
    // parser.mjs
    // ---------------------------------------------------------------------
    section('parser', '🔍');
    const tricky =
      'const a = `/** not */`;\nconst r = /\\/\\*\\*\\//;\n/** real */\nconst b = 1;\n';
    t.equal(findBlocks(tricky).length, 1, 'findBlocks ignores strings and regexes');
    t.equal(findBlocks('/** unclosed').length, 1, 'findBlocks keeps an unclosed block');
    t.equal(findBlocks('/**/\nconst a = 1;').length, 0, 'findBlocks ignores /**/');

    const param = parseTag('@param {string} name - The name.', 3);
    t.equal(param.tag, 'param', 'parseTag reads the tag');
    t.equal(param.type, 'string', 'parseTag reads the type');
    t.equal(param.name, 'name', 'parseTag reads the name');
    t.equal(param.description, 'The name.', 'parseTag strips the dash');
    t.equal(param.line, 3, 'parseTag keeps the line');
    t.equal(
      parseTag('@returns {Promise<string>} the value', 1).type,
      'Promise<string>',
      'parseTag handles generics',
    );
    t.equal(parseTag('just text', 1).tag, '', 'parseTag handles a plain line');
    t.equal(
      parseTag('@template T, U', 1).name,
      'T,',
      'parseTag keeps the comma of a template list',
    );
    t.equal(
      parseTag('@param {string} [name=foo] - desc', 1).name,
      '[name=foo]',
      'parseTag keeps optional names',
    );
    t.equal(
      parseTag('@param {string} name — The name.', 1).description,
      'The name.',
      'parseTag strips an em dash',
    );
    t.equal(
      parseTag('@param {{a: string}} opts', 1).type,
      '{a: string}',
      'parseTag handles nested braces',
    );

    const parsed = parseFile(
      '/x.js',
      '/**\n * Hello.\n * @param {string} a - A.\n * @returns {number}\n */\nfunction f(a) {}\n',
    );
    t.equal(parsed.blocks.length, 1, 'parseFile finds the block');
    t.equal(parsed.blocks[0].description, 'Hello.', 'parseFile reads the description');
    t.deepEqual(
      parsed.blocks[0].tags.map((tag) => tag.tag),
      ['param', 'returns'],
      'parseFile keeps the tag order',
    );
    t.equal(parsed.eol, '\n', 'parseFile detects LF');
    t.equal(parsed.blocks[0].indent, '', 'parseFile detects the indentation');

    const crlf = parseFile('/x.js', '/**\r\n * Hi.\r\n */\r\nconst x = 1;\r\n');
    t.equal(crlf.eol, '\r\n', 'parseFile detects CRLF');
    t.equal(crlf.blocks[0].description, 'Hi.', 'parseFile parses CRLF');

    const indented = parseFile('/x.js', 'class A {\n  /**\n   * M.\n   */\n  m() {}\n}\n');
    t.equal(indented.blocks[0].indent, '  ', 'parseFile keeps the indentation');
    t.equal(tagsOf(parsed.blocks[0], 'PARAM').length, 1, 'tagsOf is case insensitive');
    t.equal(tagValue(parsed.blocks[0], 'param'), 'A.', 'tagValue reads the description');
    t.equal(
      tagValue(parsed.blocks[0], 'since'),
      '',
      'tagValue returns an empty string when missing',
    );
    t.equal(
      parseBlock('/**\n * Hi.\n */', 0, 1, '').description,
      'Hi.',
      'parseBlock parses a block',
    );

    // ---------------------------------------------------------------------
    // filter.mjs
    // ---------------------------------------------------------------------
    section('filter', '🧭');
    t.equal(isEmptyQuery({}), true, 'isEmptyQuery accepts an empty object');
    t.equal(isEmptyQuery({ text: 'x' }), false, 'isEmptyQuery rejects a constraint');
    t.equal(isEmptyQuery({ tag: [] }), true, 'isEmptyQuery ignores empty arrays');
    t.deepEqual(
      parseTagFilters(['author=Jane', 'param']),
      [
        { tag: 'author', value: 'Jane' },
        { tag: 'param', value: null },
      ],
      'parseTagFilters splits tag=value',
    );

    const filterFile = parseFile(
      '/p/a.js',
      '/**\n * Alpha beta.\n * @param {string} name - The name.\n * @since 1.2.0\n */\nfunction a() {}\n\n/**\n * Gamma.\n * @deprecated\n */\nfunction b() {}\n\n/** */\nfunction c() {}\n',
    );
    const q = (query) => filterFiles([filterFile], query).length;
    t.equal(q({}), 3, 'filter returns every block without a query');
    t.equal(q({ text: 'alpha' }), 1, 'filter matches text case insensitively');
    t.equal(q({ text: 'ALPHA', caseSensitive: true }), 0, 'filter honours caseSensitive');
    t.equal(q({ tag: ['param'] }), 1, 'filter by tag');
    t.equal(q({ anyTag: ['param', 'deprecated'] }), 2, 'filter by anyTag');
    t.equal(q({ missingTag: ['since'] }), 2, 'filter by missingTag');
    t.equal(q({ noTags: true }), 1, 'filter by noTags');
    t.equal(q({ empty: true }), 1, 'filter by empty');
    t.equal(q({ hasDescription: true }), 2, 'filter by hasDescription true');
    t.equal(q({ hasDescription: false }), 1, 'filter by hasDescription false');
    t.equal(q({ since: '>=1.0.0' }), 1, 'filter by since');
    t.equal(q({ tagValue: ['param=name'] }), 1, 'filter by tagValue');
    t.equal(q({ tagValue: ['param'] }), 1, 'filter by bare tagValue');
    t.equal(q({ regex: 'Gamma' }), 1, 'filter by regex');
    t.equal(q({ regex: '(' }), 0, 'filter ignores an invalid regex');
    t.equal(q({ file: 'a.js' }), 3, 'filter by file');
    t.equal(q({ file: 'zzz' }), 0, 'filter by missing file');
    t.equal(q({ text: 'alpha', tag: ['param'] }), 1, 'filter combines constraints');
    t.equal(q({ kind: ['function'] }), 3, 'filter by kind function');
    t.equal(q({ kind: ['class'] }), 0, 'filter by kind class');
    t.equal(q({ kind: ['function', 'class'] }), 3, 'filter by many kinds');
    t.equal(q({ kind: ['method'] }), 0, 'filter by a kind that is not there');
    t.equal(
      filterFiles([filterFile], { kind: ['function'] })[0].block.description,
      'Alpha beta.',
      'filter by kind keeps the right block',
    );

    // A declaration can be matched by more than one kind at the same time.
    const mixedFile = parseFile(
      '/p/mixed.js',
      [
        '/** Arrow. */',
        'export const arrow = () => 1;',
        '',
        '/** Plain. */',
        'export const plain = 1;',
        '',
        '/** Fn. */',
        'export function fn() {}',
        '',
      ].join('\n'),
    );
    const mixed = (query) => filterFiles([mixedFile], query).length;
    t.equal(mixed({ kind: ['function'] }), 2, 'kind function finds the arrow and the function');
    t.equal(mixed({ kind: ['const'] }), 2, 'kind const finds the arrow and the plain const');
    t.deepEqual(
      kindsOf(mixedFile.blocks[0], mixedFile.source),
      ['function', 'const'],
      'kindsOf returns every kind of an arrow const',
    );
    t.deepEqual(
      kindsOf(mixedFile.blocks[1], mixedFile.source),
      ['const'],
      'kindsOf returns a single kind for a plain const',
    );
    t.equal(
      kindOf(mixedFile.blocks[0], mixedFile.source),
      'function',
      'kindOf keeps the most specific kind',
    );
    t.equal(
      matches(filterFile.blocks[0], { text: 'alpha' }, { file: '/p/a.js' }),
      true,
      'matches works on a block',
    );

    // ---------------------------------------------------------------------
    // declaration.mjs
    // ---------------------------------------------------------------------
    section('declaration', '🏷️');
    t.equal(classifyLine('export function a() {}'), 'function', 'classifyLine reads a function');
    t.equal(
      classifyLine('export default async function () {}'),
      'function',
      'classifyLine reads an anonymous default function',
    );
    t.equal(classifyLine('export class A {}'), 'class', 'classifyLine reads a class');
    t.equal(classifyLine('export const a = 1;'), 'const', 'classifyLine reads a const');
    t.equal(classifyLine('let a = 1;'), 'let', 'classifyLine reads a let');
    t.equal(classifyLine('var a = 1;'), 'var', 'classifyLine reads a var');
    t.equal(
      classifyLine('export const a = () => 1;'),
      'function',
      'classifyLine reads an arrow function',
    );
    t.equal(
      classifyLine('export const a = async (x) => x;'),
      'function',
      'classifyLine reads an async arrow function',
    );
    t.equal(
      classifyLine('export const A = class {};'),
      'class',
      'classifyLine reads a class expression',
    );
    t.equal(classifyLine('  method() {}'), 'method', 'classifyLine reads a method');
    t.equal(classifyLine('  async run() {}'), 'method', 'classifyLine reads an async method');
    t.equal(classifyLine('  static create() {}'), 'method', 'classifyLine reads a static method');
    t.equal(classifyLine('  get value() {}'), 'get', 'classifyLine reads a getter');
    t.equal(classifyLine('  set value(v) {}'), 'set', 'classifyLine reads a setter');
    t.equal(classifyLine('  field = 1;'), 'field', 'classifyLine reads a field');
    t.equal(classifyLine(''), 'unknown', 'classifyLine handles an empty line');
    t.equal(classifyLine('}'), 'unknown', 'classifyLine handles a closing brace');
    t.equal(
      classifyDeclaration('/** A. */\nexport function a() {}', 10),
      'function',
      'classifyDeclaration reads the line after the block',
    );
    t.equal(
      classifyDeclaration('/** A. */\n\n// why\nexport class A {}', 10),
      'class',
      'classifyDeclaration skips blank lines and comments',
    );

    // A declaration can have more than one kind: the semantic one comes first.
    t.deepEqual(
      classifyLineKinds('export const a = () => 1;'),
      ['function', 'const'],
      'classifyLineKinds keeps the function and the const',
    );
    t.deepEqual(
      classifyLineKinds('export const a = 1;'),
      ['const'],
      'classifyLineKinds keeps a plain const',
    );
    t.deepEqual(
      classifyLineKinds('const A = class {};'),
      ['class', 'const'],
      'classifyLineKinds keeps the class and the const',
    );
    t.deepEqual(
      classifyLineKinds('let f = async function () {};'),
      ['function', 'let'],
      'classifyLineKinds keeps the function and the let',
    );
    t.deepEqual(
      classifyLineKinds('  handler = () => {};'),
      ['function', 'field'],
      'classifyLineKinds keeps an arrow field',
    );
    t.deepEqual(
      classifyLineKinds('  get value() {}'),
      ['get'],
      'classifyLineKinds keeps a getter single',
    );
    t.deepEqual(
      classifyDeclarationKinds('/** A. */\nexport const a = () => 1;', 10),
      ['function', 'const'],
      'classifyDeclarationKinds reads the line after the block',
    );

    // ---------------------------------------------------------------------
    // scope.mjs + the scope aware filters
    // ---------------------------------------------------------------------
    section('scope', '🧭');

    const scopeSource = [
      '/** Top. */',
      'export function top() {}',
      '',
      '/** A widget. */',
      'export class Widget {',
      '  /** Build. */',
      '  constructor() {}',
      '',
      '  /** Render. */',
      '  render() {',
      '    /** Nested. */',
      '    const inner = () => {};',
      '  }',
      '',
      '  /** A getter. */',
      '  get value() {',
      '    return 1;',
      '  }',
      '',
      '  /** A field. */',
      '  count = 0;',
      '}',
      '',
      '/** A plain const. */',
      'export const plain = 1;',
      '',
    ].join('\n');

    const scopeFile = parseFile('/p/scope.mjs', scopeSource);
    const sq = (query) => filterFiles([scopeFile], query).length;

    t.equal(sq({}), 8, 'scope: every block is returned without a query');
    t.equal(sq({ kind: ['method'] }), 1, 'scope: kind method');
    t.equal(sq({ kind: ['constructor'] }), 1, 'scope: kind constructor');
    t.equal(sq({ kind: ['get'] }), 1, 'scope: kind get');
    t.equal(sq({ kind: ['field'] }), 1, 'scope: kind field');
    t.equal(sq({ kind: ['class'] }), 1, 'scope: kind class');

    // `--not-kind` is the complement of `--kind`.
    t.equal(sq({ notKind: ['method'] }), 7, 'scope: notKind drops the methods');
    t.equal(
      sq({ kind: ['method'] }) + sq({ notKind: ['method'] }),
      8,
      'scope: kind and notKind partition the result',
    );

    // `--all-kinds` is an AND, `--kind` is an OR.
    t.equal(sq({ allKinds: ['function', 'const'] }), 1, 'scope: allKinds needs every kind');
    t.equal(sq({ allKinds: ['function', 'class'] }), 0, 'scope: allKinds rejects a partial match');

    // Scope aware filters.
    t.equal(sq({ in: ['Widget'] }), 5, 'scope: --in keeps the members of the class');
    t.equal(sq({ in: ['widget'] }), 5, 'scope: --in is case insensitive');
    t.equal(sq({ in: ['Nope'] }), 0, 'scope: --in rejects an unknown owner');
    t.equal(sq({ topLevel: true }), 3, 'scope: --top-level keeps the root blocks');
    t.equal(sq({ nested: true }), 5, 'scope: --nested keeps the nested blocks');
    t.equal(sq({ depth: 0 }), 3, 'scope: --depth 0 is the top level');
    t.equal(sq({ depth: 1 }), 4, 'scope: --depth 1 is one level deep');
    t.equal(sq({ depth: 2 }), 1, 'scope: --depth 2 reaches the nested arrow');
    t.equal(sq({ minDepth: 1 }), 5, 'scope: --min-depth');
    t.equal(sq({ maxDepth: 0 }), 3, 'scope: --max-depth');

    // Name and modifier filters.
    t.equal(sq({ name: 'render' }), 1, 'scope: --name matches the declaration');
    t.equal(sq({ name: 'RENDER' }), 1, 'scope: --name is case insensitive');
    t.equal(sq({ name: '/^ren/' }), 1, 'scope: --name accepts a regex');
    t.equal(sq({ name: 'zzz' }), 0, 'scope: --name rejects a miss');
    t.equal(sq({ modifier: ['export'] }), 3, 'scope: --modifier export');
    t.equal(sq({ modifier: ['export'], kind: ['class'] }), 1, 'scope: modifier combines with kind');

    // The helpers are exported and agree with the filter.
    const widgetBlock = scopeFile.blocks.find((block) => block.description === 'Render.');
    t.deepEqual(
      scopeOf(widgetBlock, scopeSource).map((frame) => frame.name),
      ['Widget'],
      'scopeOf returns the enclosing chain',
    );
    t.equal(nameOf(widgetBlock, scopeSource), 'render', 'nameOf reads the declaration name');
    t.equal(normalizeKind('fn'), 'function', 'normalizeKind follows the aliases');
    t.equal(normalizeKind('  METHOD '), 'method', 'normalizeKind trims and lowercases');
    t.equal(normalizeKind('nope'), 'nope', 'normalizeKind keeps an unknown kind');

    // A declaration that spans several lines is still classified correctly.
    const multiLine = parseFile(
      '/p/multi.mjs',
      ['/** Multi. */', 'export const handler =', '  () => 1;', ''].join('\n'),
    );
    t.deepEqual(
      kindsOf(multiLine.blocks[0], multiLine.source),
      ['function', 'const'],
      'a multi-line arrow keeps both kinds',
    );
    t.equal(
      readDeclaration(multiLine.source, multiLine.blocks[0].end).text.includes('() => 1'),
      true,
      'readDeclaration joins the continuation lines',
    );

    const described = describeDeclaration(multiLine.source, multiLine.blocks[0].end);
    t.equal(described.name, 'handler', 'describeDeclaration reads the name');
    t.deepEqual(described.kinds, ['function', 'const'], 'describeDeclaration keeps the kinds');
    t.equal(described.depth, 0, 'describeDeclaration reports the depth');
    t.ok(described.modifiers.includes('export'), 'describeDeclaration reports the modifiers');

    // The scope index is cached, so the same source is only walked once.
    clearScopeCache();
    t.equal(typeof clearScopeCache(), 'undefined', 'clearScopeCache is safe to call');

    // ---------------------------------------------------------------------
    // The query language is shared by every command
    // ---------------------------------------------------------------------
    section('shared query engine', '🔀');

    const sharedSource = [
      'export function undocumentedTop() {}',
      '',
      '/** Documented. */',
      'export function documentedTop() {}',
      '',
      'export class Widget {',
      '  /** Documented. */',
      '  render() {}',
      '',
      '  hidden() {}',
      '}',
      '',
    ].join('\n');

    const sharedFile = parseFile('/p/shared.mjs', sharedSource);
    const sharedDeclarations = collectDeclarations(sharedSource).map((declaration) => ({
      file: '/p/shared.mjs',
      declaration,
    }));

    // `collectDeclarations` now carries everything the filters need.
    const hidden = sharedDeclarations.find((entry) => entry.declaration.name === 'hidden');
    t.equal(hidden.declaration.depth, 1, 'declarations expose their depth');
    t.equal(hidden.declaration.parentKind, 'class', 'declarations expose the parent kind');
    t.deepEqual(hidden.declaration.modifiers, [], 'declarations expose their modifiers');
    t.equal(
      sharedDeclarations.find((entry) => entry.declaration.name === 'documentedTop').declaration
        .modifiers[0],
      'export',
      'declarations expose the export modifier',
    );

    // `matchesDeclaration` mirrors `matches` for bare declarations.
    t.equal(matchesDeclaration(hidden.declaration, {}), true, 'matchesDeclaration accepts all');
    t.equal(matchesDeclaration(hidden.declaration, { kind: ['method'] }), true, 'declaration kind');
    t.equal(
      matchesDeclaration(hidden.declaration, { kind: ['class'] }),
      false,
      'declaration kind miss',
    );
    t.equal(
      matchesDeclaration(hidden.declaration, { notKind: ['method'] }),
      false,
      'declaration notKind',
    );
    t.equal(matchesDeclaration(hidden.declaration, { name: 'hidd' }), true, 'declaration name');
    t.equal(matchesDeclaration(hidden.declaration, { in: ['Widget'] }), true, 'declaration in');
    t.equal(matchesDeclaration(hidden.declaration, { in: ['Nope'] }), false, 'declaration in miss');
    t.equal(matchesDeclaration(hidden.declaration, { depth: 1 }), true, 'declaration depth');
    t.equal(
      matchesDeclaration(hidden.declaration, { topLevel: true }),
      false,
      'declaration topLevel',
    );
    t.equal(matchesDeclaration(hidden.declaration, { nested: true }), true, 'declaration nested');
    t.equal(matchesDeclaration(hidden.declaration, { line: 10 }), true, 'declaration line hit');
    t.equal(matchesDeclaration(hidden.declaration, { line: 1 }), false, 'declaration line miss');

    // `filterDeclarations` keeps the same shape as `filterFiles`.
    t.equal(filterDeclarations(sharedDeclarations, {}).length, 5, 'filterDeclarations keeps all');
    t.equal(
      filterDeclarations(sharedDeclarations, { kind: ['method'] }).length,
      2,
      'filterDeclarations by kind',
    );
    t.equal(
      filterDeclarations(sharedDeclarations, { in: ['Widget'] }).length,
      2,
      'filterDeclarations by scope',
    );

    // The same query drives `coverage`.
    const coverageFile = makeFile('shared-coverage.mjs', sharedSource);
    const coverageOf = (args) =>
      JSON.parse(cli([coverageFile, 'coverage', ...args, '--json'], dir).stdout);

    t.equal(coverageOf([]).summary.total, 5, 'coverage counts every declaration');
    t.equal(coverageOf(['--kind', 'method']).summary.total, 2, 'coverage honours --kind');
    t.equal(coverageOf(['--in', 'Widget']).summary.total, 2, 'coverage honours --in');
    t.equal(coverageOf(['--not-kind', 'method']).summary.total, 3, 'coverage honours --not-kind');
    t.equal(coverageOf(['--top-level']).summary.total, 3, 'coverage honours --top-level');
    t.equal(coverageOf(['--name', 'hidden']).summary.total, 1, 'coverage honours --name');
    t.equal(
      coverageOf(['--kind', 'method']).summary.missing,
      1,
      'coverage still reports the gap inside the selection',
    );

    // `templates` accepts the same filters.
    const templateFile = makeFile(
      'shared-templates.mjs',
      [
        'export class A {',
        '  /**',
        '   * @template T',
        '   * @param {T} x',
        '   */',
        '  one(x) {}',
        '}',
        '',
        'export class B {',
        '  /**',
        '   * @template U',
        '   * @param {string} y',
        '   */',
        '  two(y) {}',
        '}',
        '',
      ].join('\n'),
    );

    const templatesOf = (args) =>
      JSON.parse(cli([templateFile, 'templates', ...args, '--json'], dir).stdout);
    t.equal(templatesOf([]).length, 1, 'templates reports the unused template');
    t.equal(templatesOf(['--in', 'A']).length, 0, 'templates honours --in');
    t.equal(templatesOf(['--in', 'B']).length, 1, 'templates honours --in (other side)');
    t.equal(templatesOf(['--name', 'one']).length, 0, 'templates honours --name');

    // `add` accepts a query instead of `--line`.
    const addQueryFile = makeFile(
      'shared-add.mjs',
      'export function a() {}\nexport function b() {}\n',
    );
    t.match(
      cli([addQueryFile, 'add', '--kind', 'function', '--description', 'Doc', '--no-color'], dir)
        .stdout,
      /would add/,
      'add accepts a query instead of --line',
    );
    t.doesNotMatch(read(addQueryFile), /Doc/, 'add without --fix does not write');
    cli([addQueryFile, 'add', '--kind', 'function', '--description', 'Doc', '--fix'], dir);
    t.equal(
      (read(addQueryFile).match(/@?Doc/g) || []).length,
      2,
      'add --fix documents every match',
    );
    t.equal(
      cli([addQueryFile, 'add', '--name', 'zzz', '--fix'], dir).code,
      1,
      'add fails when nothing matches',
    );

    // ---------------------------------------------------------------------
    // writer.mjs
    // ---------------------------------------------------------------------
    section('writer', '✍️');
    t.equal(
      renderTag({ tag: 'param', type: 'string', name: 'x', description: 'desc' }),
      '@param {string} x desc',
      'renderTag renders a tag',
    );
    t.equal(renderBlock(), '/**\n */', 'renderBlock renders an empty block');
    t.equal(
      renderBlock({ description: 'Hi' }),
      '/**\n * Hi\n */',
      'renderBlock renders a description',
    );
    t.equal(
      renderBlock({ description: 'A\nB' }),
      '/**\n * A\n * B\n */',
      'renderBlock renders a multi-line description',
    );
    t.equal(
      renderBlock({
        indent: '  ',
        description: 'Hi.',
        tags: [{ tag: 'since', description: '1.0.0' }],
      }),
      '  /**\n   * Hi.\n   *\n   * @since 1.0.0\n   */',
      'renderBlock renders an indented block',
    );
    t.deepEqual(
      sortTags([{ tag: 'since' }, { tag: 'param' }, { tag: 'custom' }, { tag: 'template' }]).map(
        (tag) => tag.tag,
      ),
      ['template', 'param', 'since', 'custom'],
      'sortTags follows the canonical order',
    );

    const writerBlock = parseFile(
      '/x.js',
      '/**\n * Hi.\n * @param {string} a - A.\n * @since 1.0.0\n */\nfunction f(a) {}\n',
    ).blocks[0];
    t.match(
      applyTagOperations(writerBlock, [{ op: 'set', tag: 'since', description: '2.0.0' }]),
      /@since 2\.0\.0/,
      'applyTagOperations set',
    );
    t.match(
      applyTagOperations(writerBlock, [{ op: 'add', tag: 'deprecated' }]),
      /@deprecated/,
      'applyTagOperations add',
    );
    t.doesNotMatch(
      applyTagOperations(writerBlock, [{ op: 'remove', tag: 'since' }]),
      /@since/,
      'applyTagOperations remove',
    );
    t.match(
      applyTagOperations(writerBlock, [], { sort: true }),
      /@param[\s\S]*@since/,
      'applyTagOperations sort',
    );
    t.equal(
      applyTagOperations(writerBlock, [{ op: 'set' }]),
      applyTagOperations(writerBlock, []),
      'applyTagOperations ignores an empty tag',
    );
    t.match(
      applyTagOperations(writerBlock, [], { description: 'New text.' }),
      /\/\*\*\n \* New text\.\n \*\n \* @param/,
      'applyTagOperations replaces the description',
    );
    t.match(
      applyTagOperations(writerBlock, [], { description: 'New text.' }),
      /@param \{string\} a - A\./,
      'applyTagOperations keeps the tags when the description changes',
    );
    t.equal(
      applyTagOperations(writerBlock, [], { description: '' }),
      '/**\n * @param {string} a - A.\n * @since 1.0.0\n */',
      'applyTagOperations removes the description when it is empty',
    );
    t.match(
      applyTagOperations(writerBlock, [], {}),
      /\* Hi\./,
      'applyTagOperations keeps the description when the option is omitted',
    );

    // Regression: the replacement is spliced at `block.start`, which is after
    // the indentation of the line, so rendering it again used to double it.
    const nestedBlock = parseFile('/x.js', 'class A {\n  /**\n   * M.\n   */\n  m() {}\n}\n')
      .blocks[0];
    const nestedRendered = applyTagOperations(nestedBlock, [
      { op: 'set', tag: 'since', description: '1.0.0' },
    ]);
    t.equal(
      nestedRendered.split('\n')[0],
      '/**',
      'applyTagOperations does not repeat the indentation of the first line',
    );
    t.ok(
      nestedRendered
        .split('\n')
        .slice(1)
        .every((line) => line.startsWith('   ')),
      'applyTagOperations keeps the indentation of the other lines',
    );
    t.match(nestedRendered, /@since 1\.0\.0/, 'applyTagOperations keeps the new tag');

    const indentedBlock = parseFile('/x.js', 'class A {\n  /**\n   * M.\n   */\n  m() {}\n}\n');
    t.equal(
      removeBlock(indentedBlock.source, indentedBlock.blocks[0]),
      'class A {\n  m() {}\n}\n',
      'removeBlock removes an indented block',
    );
    t.equal(
      replaceBlock(indentedBlock.source, indentedBlock.blocks[0], '/** X */'),
      'class A {\n  /** X */\n  m() {}\n}\n',
      'replaceBlock swaps the block',
    );
    t.equal(insertBefore('a\nb', 2, 'X'), 'a\nX\nb', 'insertBefore inserts above a line');

    t.equal(
      renameTemplates('T and Type and TValue', new Map([['T', 'X']])),
      'X and Type and TValue',
      'renameTemplates respects word boundaries',
    );
    t.equal(escapeRegExp('a.b*c'), 'a\\.b\\*c', 'escapeRegExp escapes a pattern');

    const templateBlock = parseFile(
      '/x.js',
      '/**\n * Hi.\n * @template T, U\n * @param {T} a - A.\n */\nfunction f(a) {}\n',
    ).blocks[0];
    t.deepEqual(templateNames(templateBlock), ['T', 'U'], 'templateNames reads a list');
    t.deepEqual(typeExpressions(templateBlock), ['T'], 'typeExpressions reads the types');
    t.equal(isTemplateUsed(templateBlock, 'T'), true, 'isTemplateUsed finds a used template');
    t.equal(isTemplateUsed(templateBlock, 'U'), false, 'isTemplateUsed detects an unused template');
    t.equal(hasTemplate(templateBlock, 'T'), true, 'hasTemplate finds a template');
    t.equal(hasTemplate(templateBlock, 'Z'), false, 'hasTemplate rejects a missing template');
    t.match(addTemplate(templateBlock, 'Z'), /@template Z/, 'addTemplate adds a template');
    t.equal(addTemplate(templateBlock, 'T'), templateBlock.raw, 'addTemplate is idempotent');
    const singleTemplate = parseFile('/x.js', '/**\n * Hi.\n * @template T\n */\nfunction f() {}\n')
      .blocks[0];
    t.doesNotMatch(
      removeTemplate(singleTemplate, 'T'),
      /@template/,
      'removeTemplate removes a template',
    );

    // ---------------------------------------------------------------------
    // coverage.mjs
    // ---------------------------------------------------------------------
    section('coverage', '📊');
    const coverageSource =
      '/** Doc. */\nexport function a() {}\nexport function b() {}\nexport class C {\n  /** m */\n  m() {}\n  n() {}\n}\n';
    const declarations = collectDeclarations(coverageSource);
    t.deepEqual(
      declarations.map((entry) => entry.name),
      ['a', 'b', 'C', 'm', 'n'],
      'collectDeclarations finds every declaration',
    );
    t.deepEqual(
      declarations.map((entry) => entry.documented),
      [true, false, false, true, false],
      'collectDeclarations marks documentation',
    );
    t.deepEqual(
      summarize(declarations),
      { total: 5, documented: 2, missing: 3, percent: 40 },
      'summarize counts the coverage',
    );
    t.deepEqual(
      summarize([]),
      { total: 0, documented: 0, missing: 0, percent: 100 },
      'summarize handles an empty list',
    );
    t.equal(
      collectDeclarations('class A {\n  m() {}\n}\n', { members: false }).length,
      1,
      'collectDeclarations can skip members',
    );

    // ---------------------------------------------------------------------
    // report.mjs
    // ---------------------------------------------------------------------
    section('report', '🖨️');
    const plain = createColors(false);
    const colored = createColors(true);
    t.equal(plain.red('x'), 'x', 'createColors can be disabled');
    t.equal(colored.red('x'), '\u001b[31mx\u001b[0m', 'createColors emits ANSI codes');
    t.equal(location('/a', '/a/b/c.js', 4), 'b/c.js:4', 'location renders file:line');
    t.equal(lineRange({ startLine: 3, endLine: 3 }), '3', 'lineRange renders a single line');
    t.equal(lineRange({ startLine: 3, endLine: 5 }), '3-5', 'lineRange renders a range');
    t.equal(
      blockLocation('/a', '/a/b.js', { startLine: 1, endLine: 2 }),
      'b.js:1-2',
      'blockLocation renders a range',
    );
    t.equal(progressBar(50, 10), '█████░░░░░', 'progressBar fills half');
    t.equal(progressBar(150, 5), '█████', 'progressBar clamps above 100');
    t.equal(progressBar(-5, 5), '░░░░░', 'progressBar clamps below 0');
    t.equal(toJson({ a: 1 }), '{\n  "a": 1\n}', 'toJson pretty prints');
    t.equal(
      formatSummary({ A: 1, BB: 2 }, plain),
      'A   1\nBB  2',
      'formatSummary aligns the labels',
    );
    t.equal(
      blockSnippet({ raw: '/**\n * Hi.\n */' }, 1),
      ' /**\n  * Hi.\n  */',
      'blockSnippet indents the block',
    );
    t.equal(
      formatMatches({
        cwd: '/a',
        matches: [
          { file: { file: '/a/b.js' }, block: { ...writerBlock, startLine: 1, endLine: 5 } },
        ],
        colors: plain,
        showSource: false,
      }),
      'b.js:1-5 — Hi.\n',
      'formatMatches renders a match',
    );

    // ---------------------------------------------------------------------
    // args.mjs
    // ---------------------------------------------------------------------
    section('args', '🧵');
    const args = parseArgs([
      '--tag',
      'param',
      '--tag=returns',
      '--json',
      'src',
      '--',
      '--not-a-flag',
    ]);
    t.deepEqual([...args.flags], ['--json'], 'parseArgs collects flags');
    t.deepEqual(
      [...args.values.get('--tag')],
      ['param', 'returns'],
      'parseArgs collects repeated values',
    );
    t.deepEqual(args.positional, ['src', '--not-a-flag'], 'parseArgs stops at --');
    t.equal(argValue(args, '--tag'), 'returns', 'value reads the last value');
    t.deepEqual(argValues(args, '--tag'), ['param', 'returns'], 'values reads every value');
    t.equal(argHas(args, '--json'), true, 'has finds a flag');
    t.equal(argHas(args, '--nope'), false, 'has rejects a missing flag');
    t.deepEqual(
      [...parseArgs(['--text', '-dash']).flags],
      ['--text', '-dash'],
      'parseArgs treats a dash value as a flag',
    );
    t.deepEqual(
      parseArgs(['--key=']).values.get('--key'),
      [''],
      'parseArgs keeps an empty inline value',
    );
    t.deepEqual(
      parseArgs(['--text', '-']).values.get('--text'),
      ['-'],
      'parseArgs accepts a single dash',
    );
    t.deepEqual(
      parseArgs([]),
      { flags: new Set(), values: new Map(), positional: [] },
      'parseArgs handles no arguments',
    );

    // ---------------------------------------------------------------------
    // parseCommand
    // ---------------------------------------------------------------------
    section('parseCommand', '🧩');
    t.deepEqual(
      parseCommand(['src', 'search', 'foo', 'lib']),
      { command: 'search', targets: ['src', 'lib'], text: 'foo' },
      'parseCommand reads search',
    );
    t.deepEqual(
      parseCommand(['src', 'list']),
      { command: 'list', targets: ['src'] },
      'parseCommand reads list',
    );
    t.deepEqual(
      parseCommand([]),
      { command: 'list', targets: [] },
      'parseCommand defaults to list',
    );
    t.deepEqual(
      parseCommand(['src', 'coverage']),
      { command: 'coverage', targets: ['src'] },
      'parseCommand reads coverage',
    );

    // ---------------------------------------------------------------------
    // Programmatic API
    // ---------------------------------------------------------------------
    section('programmatic API', '🧠');
    const raw = '/**\n * @template T\n * Stores a value.\n */';
    const fixed = '/**\n * Stores a value.\n *\n * @template T\n */';
    t.ok(looksLikeProse('Stores a value.'), 'recognizes prose');
    t.equal(fixBlock(raw), fixed, 'moves prose above the tag');
    t.deepEqual(
      fixSource(raw, parseSource(raw).blocks),
      { source: fixed, changed: 1 },
      'fixes source',
    );
    t.ok(
      setDescription(parseSource(fixed).blocks[0], 'New text.').includes('New text.'),
      'sets description',
    );
    const inlineTags = [
      '  /** @param {string} target - First.',
      '   *   Continued.',
      '   * @param {boolean} [verify] Second.',
      '   */',
    ].join('\r\n');
    const updated = setDescription(parseSource(inlineTags).blocks[0], 'Validate.');
    t.equal(
      updated,
      inlineTags.trimStart().replace('/** @', '/**\r\n   * Validate.\r\n   *\r\n   * @'),
      'places prose before opening-line tags and preserves their continuations and CRLF',
    );
    t.equal(
      setDescription(parseSource('/** Old text.\n * @returns Value.\n */').blocks[0], 'New.'),
      '/**\n * New.\n *\n * @returns Value.\n */',
      'replaces prose on the opening line',
    );
    t.equal(classifyHeader('class Cache').name, 'Cache', 'classifies headers');
    t.ok(SKIP_DIRECTORIES.has('.git'), 'skips git metadata');
    t.ok(DECL.test('function store() {'), 'matches declarations');
    t.ok(MEMBER.test('  store() {'), 'matches members');

    const misplaced = makeFile('misplaced.mjs', raw);
    const correct = makeFile('correct.mjs', fixed);
    const descriptions = await load([misplaced, correct]);
    t.equal(descriptions.describe(), 1, 'counts only corrected blocks');
    t.deepEqual(descriptions.changed(), [misplaced], 'tracks only modified files');
    t.equal(descriptions.query({ hasDescription: true }).length, 2, 'refreshes parsed blocks');
    t.equal(descriptions.describe(), 0, 'second pass leaves descriptions alone');
    t.equal(readFileSync(misplaced, 'utf8'), raw, 'keeps changes in memory');
    await descriptions.save();
    t.equal(readFileSync(misplaced, 'utf8'), fixed, 'saves corrected descriptions');

    const apiFile = makeFile('api.mjs', SAMPLE);
    const manager = await load([apiFile]);
    t.equal(manager.parsed.length, 1, 'load() parses the file');
    t.equal(manager.query().length, 3, 'query() returns every block');
    t.equal(manager.query({ tag: ['template'] }).length, 1, 'query() filters by tag');
    t.equal(
      manager.matches(manager.parsed[0].blocks[0], { text: 'sample' }),
      true,
      'matches() delegates to the filter',
    );
    t.ok(
      manager.tags().some((entry) => entry.tag === 'param'),
      'tags() counts the tags',
    );
    t.equal(manager.coverage().summary.missing, 1, 'coverage() reports the missing blocks');
    t.equal(manager.coverage({ members: false }).summary.total, 3, 'coverage() can skip members');
    const unusedTemplates = manager.templates();
    t.equal(unusedTemplates.length, 1, 'templates() reports the unused template');
    t.equal(unusedTemplates[0].name, 'T', 'templates() names the unused template');
    t.equal(typeof manager.source(apiFile), 'string', 'source() returns the file');
    t.equal(
      manager.source('/nope.mjs'),
      undefined,
      'source() returns undefined for an unknown file',
    );
    t.deepEqual(manager.changed(), [], 'changed() is empty before an edit');

    const editFile = makeFile('api-edit.mjs', SAMPLE);
    const editor = await load([editFile]);
    t.equal(
      editor.edit({ text: 'A box' }, [{ op: 'set', tag: 'since', description: '9.9.9' }]),
      1,
      'edit() returns the changed blocks',
    );
    t.deepEqual(editor.changed(), [editFile], 'changed() lists the edited file');
    t.equal(
      (await editor.save({ dryRun: true })).length,
      1,
      'save({ dryRun }) reports the changes',
    );
    t.doesNotMatch(read(editFile), /9\.9\.9/, 'save({ dryRun }) does not write');
    await editor.save();
    t.match(read(editFile), /@since 9\.9\.9/, 'save() writes the file');
    t.deepEqual(editor.changed(), [], 'changed() is empty after save()');

    const removeFile = makeFile('api-remove.mjs', SAMPLE);
    const remover = await load([removeFile]);
    t.equal(remover.remove({ text: 'A box' }), 1, 'remove() returns the removed blocks');
    await remover.save();
    t.doesNotMatch(read(removeFile), /A box/, 'remove() drops the block');

    const addFile = makeFile('api-add.mjs', 'export function target() {}\n');
    const adder = await load([addFile]);
    t.equal(
      adder.add({
        file: addFile,
        line: 1,
        description: 'From the API',
        tags: [{ tag: 'since', description: '4.0.0' }],
      }),
      true,
      'add() inserts a block',
    );
    t.equal(adder.add({ file: addFile, line: 1 }), false, 'add() refuses a documented line');
    t.equal(adder.add({ file: addFile, line: 9999 }), false, 'add() refuses an out of range line');
    t.equal(adder.add({ file: '/nope.mjs', line: 1 }), false, 'add() refuses an unknown file');
    await adder.save();
    t.match(read(addFile), /From the API[\s\S]*@since 4\.0\.0/, 'add() writes the block');

    const reloadFile = makeFile('api-reload.mjs', '/** A. */\nexport const a = 1;\n');
    const reloader = await load([reloadFile]);
    writeFileSync(reloadFile, '/** B. */\nexport const b = 2;\n');
    reloader.reload(reloadFile);
    t.equal(reloader.parsed[0].blocks[0].description, 'B.', 'reload() re-reads the file');

    const extensionDir = join(dir, 'extensions');
    makeFile('extensions/a.mjs', '/** A. */\nexport const a = 1;\n');
    makeFile('extensions/b.js', '/** B. */\nexport const b = 1;\n');
    const extensionManager = new JsdocManager({ cwd: extensionDir, extensions: ['.mjs'] });
    await extensionManager.load(['.']);
    t.equal(extensionManager.parsed.length, 1, 'JsdocManager honours the extension filter');

    t.equal(
      parseSource('/** Hi. */\nexport function a() {}').blocks[0].description,
      'Hi.',
      'parseSource parses a string',
    );
    t.equal(parseSource('/** Hi. */').file, '<source>', 'parseSource uses a placeholder name');

    // ---------------------------------------------------------------------
    // CLI (child process)
    // ---------------------------------------------------------------------
    section('cli - basics', '🖥️');
    const sampleFile = makeFile('sample.mjs', SAMPLE);
    t.match(cli(['--help'], dir).stdout, /Usage: tiny-jsdoc/, '--help prints the usage');
    t.equal(
      cli(['--version'], dir).stdout.trim(),
      `${VERSION}${VERSION_SUFFIX}`,
      '--version prints the version',
    );
    t.match(
      cli([sampleFile, 'list', '--no-color'], dir).stdout,
      /3 block\(s\)/,
      'list counts the blocks',
    );
    t.match(
      cli([sampleFile, 'list', '--no-color'], dir).stderr,
      /beta/,
      'the beta banner is printed on stderr',
    );
    t.equal(cli([sampleFile, 'list', '--quiet'], dir).stderr, '', '--quiet hides the beta banner');
    t.equal(cli([sampleFile, 'list', '--quiet'], dir).stdout, '', '--quiet hides the report');
    t.match(
      cli([sampleFile, 'list', '--quiet', '--json'], dir).stdout,
      /\[/,
      '--quiet keeps an explicit --json',
    );
    t.equal(
      cli([sampleFile, 'list', '--text', 'zzz', '--quiet'], dir).stdout,
      '',
      '--quiet hides an empty result',
    );
    t.match(
      cli([sampleFile, 'list', '--text', 'zzz', '--no-color'], dir).stdout,
      /No JSDoc block matched/,
      'list reports an empty result',
    );
    t.equal(
      cli([sampleFile, 'list', '--text', 'zzz', '--json'], dir).stdout.trim(),
      '[]',
      'list --json returns an empty array',
    );
    t.equal(cli([join(dir, 'missing'), 'list'], dir).code, 2, 'a missing path exits with 2');

    section('cli - list output', '📝');
    const json = JSON.parse(cli([sampleFile, 'list', '--json'], dir).stdout);
    t.equal(json.length, 3, 'list --json returns every block');
    t.equal(json[0].line, 1, 'list --json reports the start line');
    t.ok(json[0].endLine > json[0].line, 'list --json reports the end line');
    t.match(
      cli([sampleFile, 'list', '--markdown', '--no-color'], dir).stdout,
      /```javascript/,
      'list --markdown fences the block',
    );

    section('cli - filters', '🔎');
    const count = (args) =>
      JSON.parse(cli([sampleFile, 'list', ...args, '--json'], dir).stdout).length;
    t.equal(count(['--text', 'sample function']), 1, '--text');
    t.equal(count(['--tag', 'template']), 1, '--tag');
    t.equal(count(['--any-tag', 'template', '--any-tag', 'returns']), 3, '--any-tag');
    t.equal(count(['--missing-tag', 'since']), 2, '--missing-tag');
    t.equal(count(['--no-tags']), 0, '--no-tags');
    t.equal(count(['--since', '>=1.0.0 <2.0.0']), 1, '--since hit');
    t.equal(count(['--since', '>=2.0.0']), 0, '--since miss');
    t.equal(count(['--tag-value', 'param=name']), 1, '--tag-value');
    t.equal(count(['--regex', 'A box']), 1, '--regex');
    t.equal(count(['--file', 'sample.mjs']), 3, '--file');
    t.equal(count(['--kind', 'function']), 1, '--kind function');
    t.equal(count(['--kind', 'class']), 1, '--kind class');
    t.equal(count(['--kind', 'function', '--kind', 'class']), 2, '--kind is repeatable');
    t.equal(count(['--kind', 'function,class']), 2, '--kind accepts a comma separated list');
    t.equal(count(['--kind', 'method']), 0, '--kind method');
    t.equal(
      JSON.parse(cli([sampleFile, 'list', '--kind', 'class', '--json'], dir).stdout)[0].kind,
      'class',
      'list --json reports the kind',
    );
    t.equal(count(['--kind', 'method']), 0, '--kind method');
    t.equal(count(['--not-kind', 'function']), 2, '--not-kind drops the functions');
    t.equal(count(['--all-kinds', 'function,const']), 0, '--all-kinds needs every kind');
    t.equal(count(['--in', 'Box']), 1, '--in keeps the members of the class');
    t.equal(count(['--top-level']), 2, '--top-level');
    t.equal(count(['--nested']), 1, '--nested');
    t.equal(count(['--depth', '0']), 2, '--depth 0');
    t.equal(count(['--name', 'greet']), 1, '--name');
    t.equal(count(['--modifier', 'export']), 2, '--modifier');
    t.match(cli(['--list-kinds'], dir).stdout, /^class$/m, '--list-kinds prints the known kinds');
    t.equal(
      JSON.parse(cli([sampleFile, 'list', '--kind', 'class', '--json'], dir).stdout)[0].name,
      'Box',
      'list --json reports the declaration name',
    );
    t.equal(
      JSON.parse(cli([sampleFile, 'list', '--kind', 'get', '--json'], dir).stdout)[0].parent,
      'Box',
      'list --json reports the parent',
    );

    const extDir = join(dir, 'ext-only');
    makeFile('ext-only/a.mjs', '/** A. */\nexport const a = 1;\n');
    makeFile('ext-only/b.js', '/** B. */\nexport const b = 1;\n');
    t.equal(
      JSON.parse(cli([extDir, 'list', '--ext', 'js', '--json'], dir).stdout).length,
      1,
      '--ext keeps only the requested extension',
    );
    t.equal(
      JSON.parse(cli([extDir, 'list', '--ext', 'mjs', '--json'], dir).stdout).length,
      1,
      '--ext accepts a bare extension',
    );
    t.equal(
      JSON.parse(cli([sampleFile, 'search', 'A box', '--json'], dir).stdout).length,
      1,
      'search reads the positional text',
    );

    section('cli - coverage, tags and templates', '📈');
    const coverage = JSON.parse(cli([sampleFile, 'coverage', '--json'], dir).stdout);
    t.equal(coverage.summary.total, 4, 'coverage counts the declarations');
    t.equal(coverage.summary.missing, 1, 'coverage counts the missing blocks');
    t.equal(coverage.missing[0].name, 'undocumented', 'coverage names the missing block');
    t.equal(
      cli([sampleFile, 'coverage', '--check', '--no-color'], dir).code,
      1,
      'coverage --check fails on a gap',
    );
    t.equal(cli([sampleFile, 'tags', '--json'], dir).code, 0, 'tags exits with 0');
    t.equal(
      JSON.parse(cli([sampleFile, 'tags', '--json'], dir).stdout).param,
      1,
      'tags counts the tags',
    );
    t.match(
      cli([sampleFile, 'tags', '--no-color'], dir).stdout,
      /distinct tag/,
      'tags prints a summary',
    );
    t.equal(
      cli([sampleFile, 'templates', '--json'], dir).code,
      1,
      'templates fails on an unused template',
    );
    t.equal(
      JSON.parse(cli([sampleFile, 'templates', '--json'], dir).stdout)[0].template,
      'T',
      'templates names the unused template',
    );
    t.match(
      cli([sampleFile, 'templates', '--no-color'], dir).stdout,
      /unused/,
      'templates prints a report',
    );

    section('cli - mutations', '🛠️');
    const editTarget = makeFile('cli-edit.mjs', '/**\n * Editable.\n */\nexport function e() {}\n');
    t.match(
      cli([editTarget, 'edit', '--text', 'Editable', '--set', 'since=2.0.0', '--no-color'], dir)
        .stdout,
      /would update/,
      'edit defaults to a dry run',
    );
    t.doesNotMatch(read(editTarget), /@since/, 'edit dry run does not write');
    cli([editTarget, 'edit', '--text', 'Editable', '--set', 'since=2.0.0', '--fix'], dir);
    t.match(read(editTarget), /@since 2\.0\.0/, 'edit --fix writes the tag');
    cli([editTarget, 'edit', '--text', 'Editable', '--add-tag', 'author=Jane', '--fix'], dir);
    t.match(read(editTarget), /@author Jane/, 'edit --add-tag appends a tag');
    cli([editTarget, 'edit', '--text', 'Editable', '--remove-tag', 'author', '--fix'], dir);
    t.doesNotMatch(read(editTarget), /@author/, 'edit --remove-tag drops a tag');
    t.equal(cli([editTarget, 'edit'], dir).code, 2, 'edit without an operation exits with 2');

    const searchFile = makeFile(
      'search.mjs',
      '  /**\n   * @param {string} newQuery\n   * @param {string} newMode\n   */\n  function search(newQuery,newMode) {}',
    );
    const plan = makeFile(
      'ops.json',
      JSON.stringify({
        description: 'Submits the search query.\n\nSecond line.',
        set: ['param=newQuery', 'param=newMode Mode.'],
        prefix: '-',
      }),
    );
    const editSearch = [searchFile, 'edit', '--ops', plan];
    const originalSearch = read(searchFile);
    t.equal(cli(editSearch, dir).code, 0, 'JSON preview succeeds');
    t.equal(read(searchFile), originalSearch, 'Preview leaves the file alone');
    t.equal(cli([...editSearch, '--fix'], dir).code, 0, 'Apply JSON plan');
    t.match(
      read(searchFile),
      /query\.\n   \*\n   \* Second line\.\n   \*\n   \* @param \{string\} newQuery\n   \* @param \{string\} newMode - Mode\./,
      'Keep sibling, types, blank lines and indentation',
    );
    const invalidPlan = makeFile('invalid.json', JSON.stringify({ set: ['param=newQuery', 42] }));
    const beforeInvalid = read(searchFile);
    t.equal(
      cli([searchFile, 'edit', '--ops', invalidPlan, '--fix'], dir).code,
      2,
      'Reject non-string JSON entries',
    );
    t.equal(read(searchFile), beforeInvalid, 'Invalid JSON operations leave all parameters intact');
    const formatNotes = (source) => {
      const block = parseSource(source).blocks[0];
      return replaceBlock(source, block, applyTagOperations(block, [], { prefix: 'Note:' }));
    };
    const formatted = formatNotes(beforeInvalid);
    t.match(formatted, /newMode Note: Mode\./, 'Custom prefix replaces the dash');
    t.equal(
      formatNotes(formatted),
      formatted,
      'Applying a custom prefix twice keeps a single copy',
    );
    const imageFile = makeFile(
      'image.mjs',
      '/**\n * @param {ImageObj|ImageResult} img\n * @returns {ImageObj}\n */\nfunction format(img) {}',
    );
    cli(
      [
        imageFile,
        'edit',
        '--description',
        'Formats the local fave data object.',
        '--set',
        'param=img - The image object to format.',
        '--fix',
      ],
      dir,
    );
    t.match(
      read(imageFile),
      /Formats the local fave data object\.\n \*\n \* @param \{ImageObj\|ImageResult\} img - The image object to format\.\n \* @returns \{ImageObj\}/,
      'Preserve unions and separators',
    );
    const savedImage = read(imageFile);
    t.equal(
      cli([imageFile, 'edit', '--set', 'param=missing', '--fix'], dir).code,
      2,
      'Reject missing JS types',
    );
    t.equal(read(imageFile), savedImage, 'Invalid edit leaves file intact');
    cli([imageFile, 'edit', '--replace', 'local fave', '--with', 'local\\nimage', '--fix'], dir);
    t.match(
      read(imageFile),
      /Formats the local\n \* image data/,
      'Literal replacement prefixes continuation lines',
    );
    const typedFile = makeFile(
      'typed.ts',
      'export declare function submit(query: string): void;\nexport type Result<T> = T;',
    );
    t.equal(
      cli([typedFile, 'add', '--name', '/^submit$/', '--set', 'param=query - Text.', '--fix'], dir)
        .code,
      0,
      'Use explicit TS parameter annotation',
    );
    cli(
      [typedFile, 'add', '--name', '/^Result$/', '--description', 'Generic result.', '--fix'],
      dir,
    );
    t.match(
      read(typedFile),
      /@param query - Text\.[\s\S]*Generic result\.[\s\S]*export type Result/,
      'Document TypeScript declarations',
    );
    const aliases = ['SetStateAction', 'Dispatch', 'Ref'].map(
      (name) => `/**\n * @template T\n * @typedef {import('react').${name}<T>} ${name}\n */`,
    );
    const reactFile = makeFile('types.js', aliases.join('\n\n'));
    cli(
      [
        reactFile,
        'edit',
        '--kind',
        'typedef',
        '--name',
        '/^Dispatch$/',
        '--set',
        'template=T',
        '--description',
        'Dispatches.',
        '--fix',
      ],
      dir,
    );
    t.equal(
      read(reactFile),
      aliases
        .join('\n\n')
        .replace(aliases[1], aliases[1].replace('/**', '/**\n * Dispatches.\n *')),
      'Select one generic alias and preserve adjacent templates',
    );
    t.equal(
      cli([reactFile, 'templates', '--json'], dir).code,
      0,
      'Imported types use each local T',
    );
    t.deepEqual(
      templateNames(parseSource('/** @template [T=Map<K, V>] */').blocks[0]),
      ['T'],
      'Ignore commas in template defaults',
    );

    const descTarget = makeFile(
      'cli-description.mjs',
      '/**\n * @param {string} a - A.\n */\nexport function d(a) {}\n',
    );
    cli([descTarget, 'edit', '--name', 'd', '--description', 'Explains d.', '--fix'], dir);
    t.match(
      read(descTarget),
      /\/\*\*\n \* Explains d\./,
      'edit --description writes a description',
    );
    t.match(read(descTarget), /@param \{string\} a - A\./, 'edit --description keeps the tags');
    cli([descTarget, 'edit', '--name', 'd', '--description', '', '--fix'], dir);
    t.doesNotMatch(
      read(descTarget),
      /Explains d\./,
      'edit --description "" clears the description',
    );

    const sortTarget = makeFile(
      'cli-sort.mjs',
      '/**\n * Sortable.\n * @since 1.0.0\n * @param {string} a - A.\n */\nexport function s(a) {}\n',
    );
    cli([sortTarget, 'edit', '--text', 'Sortable', '--sort', '--fix'], dir);
    t.match(read(sortTarget), /@param[\s\S]*@since/, 'edit --sort reorders the tags');

    // `--line` must narrow the selection to the block that contains the line.
    const lineTarget = makeFile(
      'cli-line.mjs',
      '/**\n * First.\n */\nexport function first() {}\n\n/**\n * Second.\n */\nexport function second() {}\n',
    );
    cli([lineTarget, 'edit', '--line', '2', '--add-tag', 'author=Jane', '--fix'], dir);
    t.match(read(lineTarget), /First\.[\s\S]*@author Jane/, '--line edits the block it points at');
    t.doesNotMatch(
      read(lineTarget).split('Second.')[1],
      /@author/,
      '--line leaves the other blocks untouched',
    );

    const addTarget = makeFile('cli-add.mjs', 'export function target() {}\n');
    t.equal(cli([addTarget, 'add'], dir).code, 0, 'add without --line documents every match');
    cli(
      [
        addTarget,
        'add',
        '--line',
        '1',
        '--description',
        'Added',
        '--add-tag',
        'since=3.0.0',
        '--fix',
      ],
      dir,
    );
    t.match(read(addTarget), /Added[\s\S]*@since 3\.0\.0/, 'add --fix inserts the block');
    t.equal(
      cli([addTarget, 'add', '--line', '1', '--description', 'Dup', '--fix'], dir).code,
      1,
      'add refuses a documented line',
    );
    t.equal(
      cli([addTarget, 'add', '--line', '9999', '--description', 'Oob', '--fix'], dir).code,
      1,
      'add refuses an out of range line',
    );

    const removeTarget = makeFile(
      'cli-remove.mjs',
      '/**\n * Keep.\n */\nexport function keep() {}\n\n/**\n * Drop.\n */\nexport function drop() {}\n',
    );
    t.match(
      cli([removeTarget, 'remove', '--text', 'Drop', '--no-color'], dir).stdout,
      /would remove/,
      'remove defaults to a dry run',
    );
    t.match(read(removeTarget), /Drop/, 'remove dry run does not write');
    cli([removeTarget, 'remove', '--text', 'Drop', '--fix'], dir);
    t.doesNotMatch(read(removeTarget), /Drop/, 'remove --fix drops the block');
    t.match(
      cli([removeTarget, 'remove', '--text', 'zzz', '--no-color'], dir).stdout,
      /No JSDoc block matched/,
      'remove reports an empty match',
    );

    section('cli - in process', '⚙️');
    t.equal(runCaptured(['--help']).code, 0, 'run(--help) exits with 0');
    t.match(runCaptured(['--help']).stdout, /Usage: tiny-jsdoc/, 'run(--help) prints the usage');
    t.equal(runCaptured(['--version']).code, 0, 'run(--version) exits with 0');
    t.equal(runCaptured([join(dir, 'missing'), 'list']).code, 2, 'run(missing) exits with 2');
    t.equal(
      runCaptured([sampleFile, 'add']).code,
      0,
      'run(add without --line) documents every match',
    );
    t.equal(runCaptured([sampleFile, 'edit']).code, 2, 'run(edit without operations) exits with 2');

    // ---------------------------------------------------------------------
    // Analysis: new edge cases
    // ---------------------------------------------------------------------
    section('analysis - new edge cases', '🔬');

    // K1: Prose tags like @returns, @throws and @deprecated do not take a name token.
    const retTag = parseTag('@returns {string} Done.', 1);
    t.equal(retTag.name, '', '@returns does not consume first description word as name');
    t.equal(retTag.description, 'Done.', '@returns keeps the full description');

    const depTag = parseTag('@deprecated Use bar instead.', 1);
    t.equal(depTag.name, '', '@deprecated does not consume first word as name');
    t.equal(depTag.description, 'Use bar instead.', '@deprecated keeps the full description');

    const throwsTag = parseTag('@throws {Error} When missing.', 1);
    t.equal(throwsTag.name, '', '@throws does not consume first word as name');
    t.equal(throwsTag.description, 'When missing.', '@throws keeps the full description');

    const retFile = makeFile(
      'k1-returns.mjs',
      '/**\n * @returns {string} Done.\n */\nexport function retFn() { return "x"; }\n',
    );
    t.equal(
      JSON.parse(cli([retFile, 'list', '--tag-has-description', 'returns', '--json'], dir).stdout)
        .length,
      1,
      '--tag-has-description matches @returns with single-word description',
    );

    // K2: `add --line` must refuse already-documented declarations, reject invalid --line,
    // and avoid writing untouched files when targeting multiple files.
    const addDupFile = makeFile('k2-dup.mjs', '/**\n * Existing.\n */\nexport function foo() {}\n');
    t.equal(
      cli([addDupFile, 'add', '--line', '4', '--description', 'Dup', '--fix'], dir).code,
      1,
      'add --line refuses an already-documented declaration line',
    );
    t.equal(
      (read(addDupFile).match(/\/\*\*/g) || []).length,
      1,
      'add --line does not insert a duplicate JSDoc block',
    );

    const addBadLine = makeFile('k2-badline.mjs', 'export function a() {}\n');
    t.equal(
      cli([addBadLine, 'add', '--line', 'abc', '--description', 'X', '--fix'], dir).code,
      2,
      'add --line <non-numeric> fails with exit 2',
    );
    t.doesNotMatch(read(addBadLine), /\/\*\*/, 'add --line <non-numeric> does not mutate the file');

    const addMultiA = makeFile('k2-multiA.mjs', '\n\nexport function a() {}\n');
    const addMultiB = makeFile('k2-multiB.mjs', 'const b = 1;\n');
    cli([addMultiA, addMultiB, 'add', '--line', '3', '--description', 'X', '--fix'], dir);
    t.equal(read(addMultiB), 'const b = 1;\n', 'add --line leaves shorter sibling files untouched');

    const apiDocFile = makeFile(
      'k2-api-doc.mjs',
      '/**\r\n * Doc.\r\n */\r\nexport function f() {}\r\nexport function g() {}\r\n',
    );
    const apiDocManager = await load([apiDocFile]);
    t.equal(
      apiDocManager.add({ file: apiDocFile, line: 4, description: 'Dup' }),
      false,
      'JsdocManager.add() refuses an already-documented declaration line',
    );
    t.equal(
      apiDocManager.add({ file: apiDocFile, line: 5, description: 'Added' }),
      true,
      'JsdocManager.add() adds a block on an undocumented CRLF line',
    );
    t.equal(
      /(?:^|[^\r])\n/.test(apiDocManager.source(apiDocFile)),
      false,
      'JsdocManager.add() preserves CRLF line endings',
    );

    // K3: `edit` and `add` must preserve CRLF line endings.
    const crlfMutate = makeFile(
      'k3-crlf.mjs',
      '/**\r\n * Old.\r\n */\r\nexport function c() {}\r\nexport function d() {}\r\n',
    );
    cli([crlfMutate, 'edit', '--text', 'Old', '--set', 'since=1.0.0', '--fix'], dir);
    t.equal(/(?:^|[^\r])\n/.test(read(crlfMutate)), false, 'CLI edit preserves CRLF line endings');
    cli([crlfMutate, 'add', '--line', '6', '--description', 'Added', '--fix'], dir);
    t.equal(/(?:^|[^\r])\n/.test(read(crlfMutate)), false, 'CLI add preserves CRLF line endings');

    // K4: `coverage --json` without `--check` must exit 0, and `coverage` must classify
    // arrow functions, generator functions, block comments, same-line JSDoc, and --has-jsdoc/--no-jsdoc.
    const covJsonOnly = makeFile('k4-cov-json.mjs', 'export function missing() {}\n');
    t.equal(
      cli([covJsonOnly, 'coverage', '--json'], dir).code,
      0,
      'coverage --json without --check exits with 0',
    );

    const arrowCov = makeFile(
      'k4-arrow.mjs',
      'export const arrowFn = () => 1;\nexport const plainConst = 1;\n',
    );
    t.equal(
      JSON.parse(cli([arrowCov, 'coverage', '--kind', 'function', '--json'], dir).stdout).summary
        .total,
      1,
      'coverage --kind function includes arrow const declarations',
    );

    const genCov = makeFile('k4-gen.mjs', 'export function* gen() { yield 1; }\n');
    t.equal(
      JSON.parse(cli([genCov, 'coverage', '--json'], dir).stdout).summary.total,
      1,
      'coverage detects generator function* declarations',
    );

    const blockComCov = makeFile('k4-blockcom.mjs', '/* not jsdoc */\nexport function f() {}\n');
    t.equal(
      JSON.parse(cli([blockComCov, 'coverage', '--json'], dir).stdout).summary.missing,
      1,
      'coverage does not treat /* ... */ regular comments as JSDoc',
    );

    const sameLineCov = makeFile('k4-sameline.mjs', '/** Doc. */ export function f() {}\n');
    t.equal(
      JSON.parse(cli([sameLineCov, 'coverage', '--json'], dir).stdout).summary.total,
      1,
      'coverage detects declarations with same-line /** ... */ JSDoc',
    );

    const jsdocFilterCov = makeFile(
      'k4-jsdoc-filter.mjs',
      '/** Doc. */\nexport function docFn() {}\nexport function nodocFn() {}\n',
    );
    t.equal(
      JSON.parse(cli([jsdocFilterCov, 'coverage', '--no-jsdoc', '--json'], dir).stdout).summary
        .total,
      1,
      'coverage --no-jsdoc keeps only undocumented declarations',
    );
    t.equal(
      JSON.parse(cli([jsdocFilterCov, 'coverage', '--has-jsdoc', '--json'], dir).stdout).summary
        .total,
      1,
      'coverage --has-jsdoc keeps only documented declarations',
    );

    const fakeDecls = makeFile(
      'k4-fakedecls.mjs',
      '/*\nexport function inComment() {}\n*/\nconst s = `\nexport function inTemplate() {}\n`;\n',
    );
    t.equal(
      JSON.parse(cli([fakeDecls, 'coverage', '--json'], dir).stdout).summary.total,
      1,
      'coverage ignores fake declarations inside block comments and template literals',
    );

    // K5: `@typedef` / `@callback` blocks must expose their tag name to `--name` and JSON `name`.
    const typedefFile = makeFile(
      'k5-typedef.mjs',
      '/**\n * User.\n * @typedef {Object} User\n */\nexport function greet() {}\n',
    );
    const typedefRes = JSON.parse(
      cli([typedefFile, 'list', '--kind', 'typedef', '--name', 'User', '--json'], dir).stdout,
    );
    t.equal(typedefRes.length, 1, '--kind typedef --name User matches @typedef User');
    t.equal(
      JSON.parse(cli([typedefFile, 'list', '--kind', 'typedef', '--json'], dir).stdout)[0].name,
      'User',
      'list --json reports @typedef name as User',
    );

    // K6: `templates` must handle uppercase `@Template`, chained `@template {T} U`, and `[T=Default]`.
    const tplUpper = makeFile('k6-upper.mjs', '/**\n * @Template T\n */\nexport function f() {}\n');
    t.equal(
      cli([tplUpper, 'templates', '--json'], dir).code,
      1,
      'templates detects unused uppercase @Template T',
    );

    const tplChain = makeFile(
      'k6-chain.mjs',
      '/**\n * @template T\n * @template {T} U\n * @param {U} x\n */\nexport function g(x) {}\n',
    );
    t.equal(
      cli([tplChain, 'templates', '--json'], dir).code,
      0,
      'templates treats T used in @template {T} U as used',
    );

    const tplDefault = makeFile(
      'k6-default.mjs',
      '/**\n * @template [T=string]\n * @param {T} x\n */\nexport function h(x) {}\n',
    );
    const tplDefaultMgr = await load([tplDefault]);
    t.equal(
      tplDefaultMgr.templates().length,
      0,
      'templates treats [T=string] as used when @param {T} uses T',
    );

    // K7: `--set` / `--add-tag` must handle nested braces in type expressions.
    const nestedSet = makeFile('k7-nested.mjs', '/**\n * Fn.\n */\nexport function h(opts) {}\n');
    cli([nestedSet, 'edit', '--set', 'param={{ a: number }} opts Options.', '--fix'], dir);
    t.match(
      read(nestedSet),
      /@param \{\{ a: number \}\} opts Options\./,
      'edit --set preserves nested braces in {type}',
    );

    // K8: Last-wins semantics for `--no-description` / `--has-description`, and dash-prefixed `--description`.
    const descOrder = makeFile(
      'k8-order.mjs',
      '/** Has desc. */\nexport function a() {}\n/** @since 1.0.0 */\nexport function b() {}\n',
    );
    const descRes = JSON.parse(
      cli([descOrder, 'list', '--no-description', '--has-description', '--json'], dir).stdout,
    );
    t.equal(descRes.length, 1, '--has-description overrides an earlier --no-description');
    t.equal(descRes[0].name, 'a', 'last-wins keeps the documented function a');

    const dashDesc = makeFile('k8-dash.mjs', 'export function d() {}\n');
    cli([dashDesc, 'add', '--line', '1', '--description', '- item', '--fix'], dir);
    t.match(read(dashDesc), /\* - item/, 'add accepts a --description starting with -');

    // K9: `resolveFiles` must handle `./` prefixed globs.
    makeFile('k9-sub/x.mjs', '/** X. */\nexport const x = 1;\n');
    t.equal(
      JSON.parse(cli(['./k9-sub/*.mjs', 'list', '--json'], dir).stdout).length,
      1,
      'resolveFiles matches ./sub/*.mjs globs',
    );

    // K10: `findBlocks` and `scope.mjs` must skip regex literals containing quotes (including after `return`),
    // and `declarationModifiers` must not infer `private` from `#` inside strings.
    const rxBlocks = parseSource("const r = /'/;\n/** Real doc. */\nexport function real() {}\n");
    t.equal(rxBlocks.blocks.length, 1, "findBlocks skips regex literals containing '");

    const scopeRx = makeFile(
      'k10-scoperx.mjs',
      "export class C {\n  a() { return /'/; }\n  /** Method b. */\n  b() {}\n}\n",
    );
    t.equal(
      JSON.parse(cli([scopeRx, 'list', '--in', 'C', '--json'], dir).stdout).length,
      1,
      "scope --in C finds method after return /'/",
    );

    const modHash = makeFile('k10-mod.mjs', "/** Hex. */\nexport function hex(prefix = '#') {}\n");
    t.equal(
      JSON.parse(cli([modHash, 'list', '--modifier', 'private', '--json'], dir).stdout).length,
      0,
      'declarationModifiers does not mark # inside string literal as private',
    );

    // K11: Invalid numeric filter flags (`--depth`, `--line`) must be rejected and `satisfies` must accept space after operators.
    t.equal(
      cli([descOrder, 'list', '--depth', 'abc'], dir).code,
      2,
      'list --depth <non-numeric> exits with 2',
    );
    t.equal(
      cli([descOrder, 'list', '--line', 'abc'], dir).code,
      2,
      'list --line <non-numeric> exits with 2',
    );
    t.equal(
      satisfies('1.5.0', '>= 1.2.0'),
      true,
      'satisfies accepts whitespace after comparison operators',
    );

    section('source preservation and structured tag values', '🔬');

    const compact = makeFile(
      'compact.mjs',
      '/** @returns {number} */\nfunction size() { return 1; }\n',
    );
    t.equal(
      cli([compact, 'edit', '--text', 'returns', '--description', 'Size.', '--fix'], dir).code,
      0,
      'edit accepts a compact tag-only comment',
    );
    const edited = parseSource(read(compact));
    t.deepEqual(
      edited.blocks.map((block) => [block.description, block.tags[0]?.type]),
      [['Size.', 'number']],
      'description-only edit leaves one compact comment with its return type',
    );
    t.equal(
      read(compact).slice(edited.blocks[0]?.end),
      '\nfunction size() { return 1; }\n',
      'description-only edit keeps all prose inside the comment',
    );

    const trailing = makeFile('trailing.mjs', 'const a = 1 /** Drop. */\nconst b = 2;\n');
    t.equal(
      cli([trailing, 'remove', '--text', 'Drop', '--fix'], dir).code,
      0,
      'remove accepts a trailing comment',
    );
    t.match(
      read(trailing),
      /^const a = 1 *\nconst b = 2;\n$/,
      'remove preserves the statement boundary',
    );

    t.equal(
      parseTag('@param {number[]} [ids=[]] IDs', 1).name,
      '[ids=[]]',
      'array default stays inside the optional parameter',
    );
    t.equal(
      parseTag('@returns {"}" | "{"} Token', 1).type,
      '"}" | "{"',
      'literal braces do not terminate a type',
    );
    t.equal(
      parseTag('@returns {number} -1 on failure', 1).description,
      '-1 on failure',
      'negative return values retain their sign',
    );
    const grouped = parseSource('/** @template Key, Value, Item */').blocks[0];
    t.deepEqual(
      templateNames(parseSource(removeTemplate(grouped, 'Value')).blocks[0]),
      ['Key', 'Item'],
      'removeTemplate removes only the middle name of a group',
    );

    const inline = parseSource('return/** type */value;');
    t.equal(
      removeBlock(inline.source, inline.blocks[0]),
      'return value;',
      'remove keeps adjacent tokens separate',
    );
    const multiline = parseSource('return /** note\r\n */ value;');
    t.equal(
      removeBlock(multiline.source, multiline.blocks[0]),
      'return \r\n value;',
      'remove preserves automatic semicolon insertion across a multiline comment',
    );

    section('version range boundaries', '🔬');
    t.equal(satisfies('0.4.0', '^0.3.2'), false, 'zero-major caret stops at the next minor');
    t.equal(
      satisfies('0.0.4', '^0.0.3'),
      false,
      'zero-minor zero-major caret stops at the next patch',
    );
    t.ok(
      compareVersions('1.0.0-rc.2', '1.0.0-rc.10') < 0,
      'numeric prerelease identifiers compare numerically',
    );
    t.equal(satisfies('2.5.0', '~2'), true, 'major-only tilde includes later minors');
    t.equal(
      satisfies('1.5.0', '1.2.0 - 1.8.0'),
      true,
      'hyphen range includes intermediate versions',
    );
    t.equal(satisfies('1.8.0', '1.2.0 - 1.8.0'), true, 'hyphen range includes its upper endpoint');
    t.equal(satisfies('0.3.9', '^0.3.2'), true, 'zero-major caret includes compatible patches');
    t.equal(satisfies('3.0.0', '~2'), false, 'major-only tilde excludes the next major');
    t.equal(satisfies('1.8.1', '1.2.0 - 1.8.0'), false, 'hyphen range excludes later patches');
    t.equal(
      satisfies('1.8.9', '1.2 - 1.8'),
      true,
      'partial upper endpoint includes the whole minor',
    );

    section('CLI and API consistency', '🔬');
    const plainHeader = makeFile(
      'plain-header.mjs',
      '/* license */\nexport function* items() {}\n',
    );
    const existingHeader = makeFile(
      'existing-header.mjs',
      '/** Items. */\n// note\nexport function* items() {}\n',
    );
    const headers = await load([plainHeader, existingHeader]);
    t.equal(
      headers.add({ file: plainHeader, line: 2, description: 'Items.' }),
      true,
      'API add accepts an ordinary license comment',
    );
    t.equal(
      headers.add({ file: existingHeader, line: 3, description: 'Duplicate.' }),
      false,
      'API add sees JSDoc across line comments',
    );
    t.equal(
      cli([plainHeader, 'add', '--line', '2', '--description', 'Items.', '--fix'], dir).code,
      0,
      'CLI add accepts an ordinary license comment',
    );
    t.match(
      read(plainHeader),
      /license \*\/\n\/\*\*\n \* Items\./,
      'CLI preserves the header above the inserted block',
    );
    t.equal(
      cli([existingHeader, 'add', '--line', '3', '--description', 'Duplicate.', '--fix'], dir).code,
      1,
      'CLI add sees JSDoc across line comments',
    );

    const mixedCase = makeFile(
      'mixed-case.mjs',
      '/** @callback Done */\nexport const run = () => 1;\n',
    );
    t.equal(
      JSON.parse(cli([mixedCase, 'list', '--name', 'Done', '--json'], dir).stdout)[0]?.name,
      'Done',
      'callback name takes precedence over the next declaration',
    );
    const nestedCalls = collectDeclarations(
      'class Task {\n  run() {\n    execute();\n  }\n  /** Stop. */ stop() {}\n}',
    );
    t.deepEqual(
      nestedCalls.map((item) => [item.name, item.documented]),
      [
        ['Task', false],
        ['run', false],
        ['stop', true],
      ],
      'coverage ignores calls inside methods and finds inline member docs',
    );
    const unionKinds = makeFile('arrow-kinds.mjs', 'export const act = async () => 1;\n');
    t.equal(
      JSON.parse(
        cli([unionKinds, 'coverage', '--all-kinds', 'function,const', '--json'], dir).stdout,
      ).summary.total,
      1,
      'arrow declaration retains both function and const kinds',
    );
    t.equal(
      cli([unionKinds, 'coverage', '--json', '--check'], dir).code,
      1,
      'JSON coverage with --check fails on missing documentation',
    );

    section('tag order', '🔢');
    const orderRows = [
      '  /** Summary.',
      '   * @returns {string} - Result.',
      '   *',
      '   * @param {string} first - First.',
      '   * @example',
      '   *   run("first",',
      '   *       "second");',
      '   * @param {string} second - Second.',
      '   */',
      '  function run(first, second) {}',
      '',
    ];
    const orderSource = orderRows.join('\r\n');
    const orderPath = makeFile('order.mjs', orderSource);
    t.equal(runCaptured([orderPath, 'order', '--quiet']).stdout, '', 'quiet order emits no report');
    t.match(
      runCaptured([orderPath, 'order', '--json']).stdout,
      /"current"/,
      'quiet does not capture later order output',
    );
    const orderCli = (...args) => cli([orderPath, 'order', ...args], dir);
    const orderPreview = (...args) => JSON.parse(orderCli(...args, '--json').stdout)[0];
    t.match(
      orderCli().stdout,
      /\[3\] line 8  @param \{string\} second/,
      'order displays zero-based indexes and names',
    );
    t.deepEqual(
      orderPreview().current.map(({ index, line, tag }) => [index, line, tag]),
      [
        [0, 2, 'returns'],
        [1, 4, 'param'],
        [2, 5, 'example'],
        [3, 8, 'param'],
      ],
      'order JSON distinguishes repeated tags',
    );
    t.deepEqual(
      orderPreview('--swap', '1,3').order,
      [0, 3, 2, 1],
      'swap repeated parameters by index',
    );
    t.deepEqual(
      orderPreview('--move', '0,2').order,
      [1, 2, 0, 3],
      'move uses the final destination index',
    );
    t.deepEqual(
      orderPreview('--priority', '@example,param').order,
      [2, 1, 3, 0],
      'priority preserves ties',
    );
    t.deepEqual(orderPreview('--sort').order, [1, 3, 0, 2], 'canonical order is stable');
    t.equal(orderCli('--check').code, 1, 'check detects order drift');
    t.equal(read(orderPath), orderSource, 'previews and check leave bytes intact');
    for (const flags of [
      ['--swap', '-1,0'],
      ['--move', '1,9'],
      ['--permutation', '0,0,2,3'],
      ['--permutation', '1,2'],
      ['--swap', '0,2', '--sort'],
      ['--move'],
      ['--priority', 'param,param'],
      ['--check', '--sort'],
    ]) {
      t.equal(orderCli(...flags, '--fix').code, 2, 'reject invalid order ' + flags.join(' '));
    }
    t.equal(read(orderPath), orderSource, 'invalid operations do not write');
    const shorter = makeFile('shorter.mjs', '/** @example one */\nconst one = 1;\n');
    t.equal(
      cli([orderPath, shorter, 'order', '--swap', '0,1', '--fix'], dir).code,
      2,
      'all selected blocks must accept an index operation',
    );
    t.equal(read(orderPath), orderSource, 'failed batch leaves earlier files untouched');
    const expectedOrder = [0, 4, 5, 6, 2, 7, 3, 1, 8, 9, 10].map((i) => orderRows[i]).join('\r\n');
    t.equal(orderCli('--permutation', '2,3,1,0', '--fix').code, 0, 'apply a full permutation');
    t.equal(
      read(orderPath),
      expectedOrder,
      'move continuation lines and preserve prose, blank separators, CRLF and indentation',
    );
    t.equal(orderCli('--sort', '--fix').code, 0, 'write canonical order');
    t.equal(orderCli('--check').code, 0, 'canonical order is idempotent');
    const orderManager = await load([orderPath]);
    orderManager.edit({}, [], { order: { op: 'move', indexes: [3, 0] } });
    t.equal(
      orderManager.source(orderPath),
      expectedOrder,
      'API moves the example with its continuation lines',
    );
    t.equal(read(orderPath) === expectedOrder, false, 'API waits for save');
    const inlineOrder = '/** @returns {number} Count.\n * @param {number} n - Input. */';
    const inlineParsed = parseSource(inlineOrder).blocks[0];
    t.equal(
      applyTagOperations(inlineParsed, [], { order: ['param'] }),
      '/** @param {number} n - Input.\n * @returns {number} Count. */',
      'tags on delimiter lines keep delimiters in place',
    );
    const pairs = makeFile(
      'pairs.mjs',
      inlineOrder + '\nfunction a(n) {}\n' + inlineOrder + '\nfunction b(n) {}\n',
    );
    t.equal(
      cli([pairs, 'order', '--name', 'b', '--swap', '0,1', '--fix'], dir).code,
      0,
      'swap only selected blocks',
    );
    t.deepEqual(
      parseSource(read(pairs)).blocks.map((block) => block.tags[0].tag),
      ['returns', 'param'],
      'filter leaves the first block untouched',
    );
    t.equal(
      cli([pairs, 'order', '--priority', 'returns', '--fix'], dir).code,
      0,
      'apply priority across a file',
    );
    t.deepEqual(
      parseSource(read(pairs)).blocks.map((block) => block.tags[0].tag),
      ['returns', 'returns'],
      'custom priority applied',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  if (t.summary() > 0) throw new Error('JsdocManager: some checks failed');
}
