#!/usr/bin/env node
/**
 * @fileoverview Command line interface for the JSDoc manager.
 *
 * The command is a thin dispatcher: it parses the arguments, builds a query,
 * loads the files and hands everything to a command. Every command returns an
 * exit code, so the tool can be chained in a `package.json` script.
 *
 * @version 1.0.0
 */

import { readFileSync, writeFileSync } from 'node:fs';

import { isJsonObject } from '../../basics/objChecker.mjs';
import { supportsColor } from '../shared/style.mjs';
import { flagIndex, has, parseArgs, value, values } from './args.mjs';
import { BETA, VERSION, VERSION_SUFFIX } from './constants.mjs';
import { collectDeclarations, summarize } from './coverage.mjs';
import { fixSource } from './describe.mjs';
import { DECLARATION_KINDS, KIND_ALIASES } from './declaration.mjs';
import { display, parseExtensions, resolveFiles } from './files.mjs';
import {
  filterDeclarations,
  filterFiles,
  kindsOf,
  matchesDeclaration,
  nameOf,
  scopeOf,
} from './filter.mjs';
import { parseFile, parseTag } from './parser.mjs';
import {
  createColors,
  formatMatches,
  formatSummary,
  location,
  progressBar,
  toJson,
} from './report.mjs';
import {
  isTemplateUsed,
  templateNames,
  applyTagOperations,
  removeBlock,
  replaceBlock,
  sortTags,
  renderBlock,
} from './writer.mjs';

// Resolved on every call so a caller that replaces `console.log` (the test
// suite, a wrapper, ...) still captures the output.
let log = (...args) => console.log(...args);

/**
 * @typedef {Object} CommandContext
 * @property {import('./args.mjs').ParsedArgs} args
 * @property {string} cwd
 * @property {import('./parser.mjs').ParsedFile[]} [parsed]
 * @property {string[]} [files]
 * @property {import('./filter.mjs').Query} [query]
 * @property {Record<string, (value: string) => string>} colors
 */

/** Commands understood by the CLI. */
const COMMANDS = new Set([
  'list',
  'search',
  'coverage',
  'add',
  'edit',
  'remove',
  'tags',
  'order',
  'templates',
  'describe',
]);

const HELP = `
Usage: tiny-jsdoc [--prompt] [path...] <command> [arguments] [options]
Put --prompt first for AI instructions on stderr.
${BETA ? '\nBETA: the interface may change in a backwards incompatible way.\n' : ''}
The path is optional and comes first. Without a path the current folder is used.
Without a command the \`list\` command is used.

Commands:
  list                       List every JSDoc block (default).
  search <text>              Search the documentation.
  coverage                   Report the declarations without a JSDoc block.
  add                        Add a JSDoc block above a declaration.
  edit                       Edit the tags of the matching blocks.
  remove                     Remove the matching blocks.
  order                      Show indexed tags or preview a new order per block.
  tags                       List every tag and how many times it is used.
  templates                  Report the @template usage and problems.
  describe                   Move a description written below the first tag above it.

Examples:
  tiny-jsdoc src list
  tiny-jsdoc src list --tag param
  tiny-jsdoc src search "rate limit"
  tiny-jsdoc src coverage --check
  tiny-jsdoc src/search.ts edit --name '/^submit$/' --description "Submit.\\nMore details."
  tiny-jsdoc src/search.ts edit --name '/^submit$/' --ops /tmp/search.json

Selection:
  --text <value>             Free text, anywhere in the block.
  --tag <name>               The block must have this tag (repeatable).
  --any-tag <name>           The block must have at least one of these tags.
  --missing-tag <name>       The block must not have this tag (repeatable).
  --no-tags                  Only blocks without any tag.
  --empty                    Only blocks without description and without tags.
  --since <range>            Version range for @since (e.g. ">=1.2.0 <2.0.0").
  --tag-value <tag=value>    The tag must contain the value (repeatable).
  --regex <pattern>          Regular expression over the raw block.
  --file <substring>         Only files whose path contains the substring.
  --kind <kind>              Only blocks that document this kind of declaration
                             (class, function, method, constructor, get, set,
                             field, static, const, let, var, typedef, unknown;
                             repeatable, comma separated, aliases accepted).
  --all-kinds <kind>         The declaration must have every one of these kinds.
  --not-kind <kind>          The declaration must have none of these kinds.
  --in <name>                Only blocks nested in this class, function or object.
  --depth <n>                Exact number of enclosing declarations.
  --min-depth <n>            Minimum number of enclosing declarations.
  --max-depth <n>            Maximum number of enclosing declarations.
  --top-level                Only blocks that are not nested in anything.
  --nested                   Only blocks nested in another declaration.
  --modifier <name>          The declaration must carry this modifier
                             (export, async, static, generator, private, ...).
  --name <pattern>           Substring or /regex/ matched against the declared name.
  --has-jsdoc                Only declarations that have a JSDoc block.
  --no-jsdoc                 Only declarations without a JSDoc block.
  --has-description          Only blocks that have a description.
  --no-description           Only blocks without a description.
  --tag-has-description <t>  Only blocks where tag <t> exists and has a description.
  --tag-no-description <t>   Only blocks where tag <t> exists and has no description.
  --description-length <n>   Range over the description length (10, 10..20, >=10, <5).
  --tag-description-length <tag=range>  Range over the length of a tag description.
  --min-tags <n>             Only blocks with at least this many tags.
  --max-tags <n>             Only blocks with at most this many tags.
  --has-tag <name>           The block must have this tag (repeatable).
  --lacks-tag <name>         The block must not have this tag (repeatable).
  --list-kinds               Print the known kinds and exit.
  --ext <list>               Comma separated extensions to scan (e.g. ".mjs,.ts").

Output:
  --json                     Machine readable output.
  --markdown                 Markdown output.
  --quiet                    Only print errors.
  --no-color                 Disable ANSI colors.

Tag order (order command, zero-based indexes):
  --swap 0,2                 Exchange two tags.
  --move 2,0                 Move a tag to its final index.
  --permutation 2,0,1        List all original indexes in the desired order.
  --priority param,returns   Put named tags first, preserving ties.
  --check                    Exit 1 if order differs (canonical by default).
  Use --sort for canonical order and --fix to apply one operation.

Mutation:
  --fix                      Write the changes (default is a dry run).
  --set <tag=value>          Update one entry, keeping omitted fields.
  --ops <file>               Read add/edit values from a JSON object.
  --replace <old> --with <new> Replace literal text in selected comments.
  --prefix <text>            Prefix typed or named tag descriptions on edit.
  --add-tag <tag=value>      Add a tag (repeatable).
  --remove-tag <name>        Remove a tag (repeatable).
  --sort                     Sort the tags using the canonical order.
  --line <number>            Target a single block by its line.
  --description <text>       Description of the block. \`add\` writes it in the new
                             block, \`edit\` replaces the one of every match.

Other:
  --help, -h                 Show this message.
  --version, -v              Show the version.
`;

/**
 * Runs the command line interface and returns the process exit code.
 * @param {string[]} argv - Command-line arguments to parse.
 * @returns {number} - Command exit status.
 * @since — v1.30.3
 */
export function run(argv) {
  const args = parseArgs(argv);

  if (has(args, '--help') || has(args, '-h')) {
    log(HELP.trim());
    return 0;
  }

  if (has(args, '--version') || has(args, '-v')) {
    log(`${VERSION}${VERSION_SUFFIX}`);
    return 0;
  }

  if (has(args, '--list-kinds')) {
    log(DECLARATION_KINDS.join('\n'));
    const aliases = Object.keys(KIND_ALIASES);
    if (aliases.length > 0) {
      console.error(`\nAliases: ${aliases.join(', ')}`);
    }
    return 0;
  }

  const colors = createColors(!has(args, '--no-color') && supportsColor());

  if (BETA && !has(args, '--quiet')) {
    console.error(
      colors.yellow('beta') +
        colors.dim(` — tiny-jsdoc ${VERSION}${VERSION_SUFFIX}, the interface may change.`),
    );
  }

  // A numeric flag with a non-numeric value is a usage error, never a silent
  // no-op: `--depth abc` must not behave like `--depth` was not given.
  const numericError = validateNumericFlags(args);
  if (numericError) {
    console.error(numericError);
    return 2;
  }

  const cwd = process.cwd();
  const { command, targets, text } = parseCommand(args.positional);

  const extensions = parseExtensions(value(args, '--ext'));
  const files = resolveFiles(targets, { cwd, extensions });

  if (files.length === 0) {
    console.error('No file matched the given path.');
    return 2;
  }

  const query = buildQuery(args, text);
  const parsed = files.map((file) => parseFile(file, readFileSync(file, 'utf8')));

  const dispatch = () => {
    switch (command) {
      case 'list':
      case 'search':
        return commandList({ args, cwd, parsed, query, colors });
      case 'coverage':
        return commandCoverage({ args, cwd, files, query, colors });
      case 'order':
        return commandOrder({ args, cwd, parsed, query, colors });
      case 'tags':
        return commandTags({ args, cwd, parsed, query, colors });
      case 'templates':
        return commandTemplates({ args, cwd, parsed, query, colors });
      case 'add':
        return commandAdd({ args, cwd, parsed, query, colors });
      case 'edit':
        return commandEdit({ args, cwd, parsed, query, colors });
      case 'remove':
        return commandRemove({ args, cwd, parsed, query, colors });
      case 'describe':
        return commandDescribe({ args, cwd, parsed, colors });
      default:
        console.error(`Unknown command: ${command}`);
        console.error('Run with --help to see the available commands.');
        return 2;
    }
  };

  // `--quiet` means "only print errors": the report of a read command and the
  // progress of a mutation are dropped, but the exit code is untouched. An
  // explicit `--json` still wins, because it is a machine readable request.

  const previousLog = log;
  if (has(args, '--quiet') && !has(args, '--json')) log = () => {};
  try {
    if (command === 'edit' || command === 'add') {
      const fields = ['description', 'set', 'add-tag'];
      if (command === 'edit') fields.push('remove-tag', 'replace', 'with', 'prefix');
      const path = value(args, '--ops');
      if (has(args, '--ops')) throw new Error('--ops requires a file.');
      if (path !== undefined) {
        const plan = JSON.parse(readFileSync(path, 'utf8'));
        if (!isJsonObject(plan)) throw new Error('--ops expects a JSON object.');
        for (const [key, input] of Object.entries(plan)) {
          const flag = '--' + key;
          const entries = [input].flat();
          if (
            !fields.includes(key) ||
            args.values.has(flag) ||
            !entries.length ||
            !entries.every((item) => String(item) === item) ||
            (entries.length > 1 && !['set', 'add-tag', 'remove-tag'].includes(key))
          )
            throw new Error('Invalid or duplicate operation: ' + key);
          args.values.set(flag, entries.map(String));
        }
      }
      for (const field of fields) {
        const flag = '--' + field;
        if (has(args, flag)) throw new Error(flag + ' requires a quoted value.');
        const entries = values(args, flag);
        if (!entries.length) continue;
        if (entries.some((entry) => entry.includes('*/')))
          throw new Error('Unexpected comment delimiter.');
        if (!['--remove-tag', '--prefix'].includes(flag))
          args.values.set(
            flag,
            entries.map((entry) => entry.replace(/\r\n/g, '\n').replace(/\\n/g, '\n')),
          );
      }
    }
    return dispatch();
  } catch (error) {
    console.error(String(error));
    return 2;
  } finally {
    log = previousLog;
  }
}

/**
 * Splits the positional arguments into `[path...] <command> [text]`.
 *
 * The path comes first and is optional, so the command is the first positional
 * that matches a known command name. Everything before it is a path, everything
 * after it is a path too, except for `search`, where the first value after the
 * command is the text to look for.
 *
 * @param {string[]} positional - Positional used by `parseCommand`.
 * @returns {{ command: string, targets: string[], text?: string }} - Parsed command and its arguments.
 * @since — v1.30.3
 */
export function parseCommand(positional) {
  const index = positional.findIndex((entry) => COMMANDS.has(entry));

  if (index === -1) {
    return { command: 'list', targets: positional };
  }

  const command = positional[index];
  const before = positional.slice(0, index);
  const after = positional.slice(index + 1);

  // `search <text>`: the text is the positional right after the command, the
  // rest are paths.
  if (command === 'search' && after.length > 0) {
    return { command, targets: [...before, ...after.slice(1)], text: after[0] };
  }

  return { command, targets: [...before, ...after] };
}

/**
 * Builds the query object from the parsed command line.
 * @param {import('./args.mjs').ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @param {string} [positionalText] - Positional text used by `buildQuery`.
 * @returns {import('./filter.mjs').Query} - The query object from the parsed command line.
 */
function buildQuery(args, positionalText) {
  /** @type {import('./filter.mjs').Query} */
  const query = {};

  // `--text` always wins over the positional form used by `search`.
  const text = value(args, '--text') ?? positionalText;
  if (text) query.text = text;

  const tag = values(args, '--tag');
  if (tag.length > 0) query.tag = tag;

  const anyTag = values(args, '--any-tag');
  if (anyTag.length > 0) query.anyTag = anyTag;

  const missingTag = values(args, '--missing-tag');
  if (missingTag.length > 0) query.missingTag = missingTag;

  if (has(args, '--no-tags')) query.noTags = true;
  if (has(args, '--empty')) query.empty = true;

  const since = value(args, '--since');
  if (since) query.since = since;

  const tagValue = values(args, '--tag-value');
  if (tagValue.length > 0) query.tagValue = tagValue;

  const regex = value(args, '--regex');
  if (regex) query.regex = regex;

  const file = value(args, '--file');
  if (file) query.file = file;

  const kinds = splitList(values(args, '--kind'));
  if (kinds.length > 0) query.kind = kinds;

  const allKinds = splitList(values(args, '--all-kinds'));
  if (allKinds.length > 0) query.allKinds = allKinds;

  const notKind = splitList(values(args, '--not-kind'));
  if (notKind.length > 0) query.notKind = notKind;

  const scope = splitList(values(args, '--in'));
  if (scope.length > 0) query.in = scope;

  const modifier = splitList(values(args, '--modifier'));
  if (modifier.length > 0) query.modifier = modifier;

  const name = value(args, '--name');
  if (name) query.name = name;

  const depth = toDepth(value(args, '--depth'));
  if (depth !== undefined) query.depth = depth;

  const minDepth = toDepth(value(args, '--min-depth'));
  if (minDepth !== undefined) query.minDepth = minDepth;

  const maxDepth = toDepth(value(args, '--max-depth'));
  if (maxDepth !== undefined) query.maxDepth = maxDepth;

  if (has(args, '--top-level')) query.topLevel = true;
  if (has(args, '--nested')) query.nested = true;

  // JSDoc presence and description. `--has-jsdoc` and `--no-jsdoc` are the two
  // halves of the same question, so the last one wins instead of AND-ing to
  // nothing.
  const withDoc = flagIndex(args, '--has-jsdoc');
  const withoutDoc = flagIndex(args, '--no-jsdoc');
  if (withDoc !== -1 || withoutDoc !== -1) query.hasJsdoc = withDoc > withoutDoc;

  // `--has-description` and `--no-description` are the two halves of the same
  // question, so the one that appears last on the command line wins.
  const hasDesc = flagIndex(args, '--has-description');
  const noDesc = flagIndex(args, '--no-description');
  if (hasDesc !== -1 || noDesc !== -1) query.hasDescription = hasDesc > noDesc;

  const tagHasDescription = splitList(values(args, '--tag-has-description'));
  if (tagHasDescription.length > 0) query.tagHasDescription = tagHasDescription;

  const tagNoDescription = splitList(values(args, '--tag-no-description'));
  if (tagNoDescription.length > 0) query.tagNoDescription = tagNoDescription;

  const descriptionLength = value(args, '--description-length');
  if (descriptionLength) query.descriptionLength = descriptionLength;

  const tagDescriptionLength = splitList(values(args, '--tag-description-length'));
  if (tagDescriptionLength.length > 0) query.tagDescriptionLength = tagDescriptionLength;

  const minTags = toDepth(value(args, '--min-tags'));
  if (minTags !== undefined) query.minTags = minTags;

  const maxTags = toDepth(value(args, '--max-tags'));
  if (maxTags !== undefined) query.maxTags = maxTags;

  const hasTag = splitList(values(args, '--has-tag'));
  if (hasTag.length > 0) query.hasTag = hasTag;

  const lacksTag = splitList(values(args, '--lacks-tag'));
  if (lacksTag.length > 0) query.lacksTag = lacksTag;

  // `--line` narrows the selection to the single block that contains the line.
  const line = Number(value(args, '--line'));
  if (Number.isFinite(line) && line > 0) query.line = line;

  return query;
}

/**
 * Splits every value on a comma and drops the empty entries.
 *
 * @param {string[]} entries - Entries used by `splitList`.
 * @returns {string[]} - Individual list entries.
 */
function splitList(entries) {
  return entries
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Rejects a non-numeric value for a flag that only accepts a number.
 *
 * @param {import('./args.mjs').ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @returns {string|null} An error message, or `null` when everything is valid.
 */
function validateNumericFlags(args) {
  for (const name of ['--depth', '--min-depth', '--max-depth', '--min-tags', '--max-tags']) {
    const entry = value(args, name);
    if (entry !== undefined && !/^\d+$/.test(entry)) {
      return `${name} expects a non-negative integer, got "${entry}".`;
    }
  }

  const line = value(args, '--line');
  if (line !== undefined && !/^\d+$/.test(line)) {
    return `--line expects a positive integer, got "${line}".`;
  }

  return null;
}

/**
 * Parses a non-negative integer option.
 *
 * @param {string|undefined} entry - Entry for `toDepth`.
 * @returns {number|undefined} - Normalized nesting depth.
 */
function toDepth(entry) {
  if (entry === undefined) return undefined;
  const parsed = Number(entry);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

/**
 * Lists the blocks that match the query.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandList({ args, cwd, parsed, query, colors }) {
  const matches = filterFiles(parsed, query);

  if (has(args, '--json')) {
    log(
      toJson(
        matches.map(({ file, block }) => {
          const kinds = kindsOf(block, file.source);
          const scope = scopeOf(block, file.source);
          const owner = scope.length > 0 ? scope[scope.length - 1] : null;

          return {
            file: display(cwd, file.file),
            line: block.startLine,
            endLine: block.endLine,
            kind: kinds[0],
            kinds,
            name: nameOf(block, file.source),
            parent: owner ? owner.name : '',
            parentKind: owner ? owner.type : '',
            depth: scope.length,
            scope,
            description: block.description,
            tags: block.tags.map((tag) => ({
              tag: tag.tag,
              type: tag.type,
              name: tag.name,
              description: tag.description,
            })),
          };
        }),
      ),
    );
    return 0;
  }

  if (matches.length === 0) {
    if (!has(args, '--quiet')) log('No JSDoc block matched.');
    return 0;
  }

  if (has(args, '--markdown')) {
    for (const { file, block } of matches) {
      log(`### ${display(cwd, file.file)}:${block.startLine}-${block.endLine}\n`);
      log('```javascript');
      log(block.raw);
      log('```\n');
    }
    return 0;
  }

  log(formatMatches({ cwd, matches, colors }));
  log(colors.dim(`${matches.length} block(s).`));
  return 0;
}

/**
 * Reports the declarations that have no JSDoc block.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandCoverage({ args, cwd, files, query, colors }) {
  /** @type {Array<{ file: string, declaration: import('./coverage.mjs').Declaration }>} */
  const all = [];

  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const declaration of collectDeclarations(source, { members: true })) {
      all.push({ file, declaration });
    }
  }

  // The same query language the other commands use, applied to declarations.
  const scoped = filterDeclarations(all, query);
  const summary = summarize(scoped.map((entry) => entry.declaration));
  const missing = scoped.filter((entry) => !entry.declaration.documented);

  if (has(args, '--json')) {
    log(
      toJson({
        summary,
        missing: missing.map(({ file, declaration }) => ({
          file: display(cwd, file),
          line: declaration.line,
          name: declaration.name,
          kind: declaration.kind,
          parent: declaration.parent,
        })),
      }),
    );
    return has(args, '--check') && missing.length > 0 ? 1 : 0;
  }

  for (const { file, declaration } of missing) {
    const parent = declaration.parent ? `${declaration.parent}.` : '';
    log(
      `${colors.cyan(location(cwd, file, declaration.line))}  ${colors.yellow(declaration.kind)} ${parent}${declaration.name}`,
    );
  }

  const bar = progressBar(summary.percent);
  log('');
  log(
    formatSummary(
      {
        Documented: `${summary.documented}/${summary.total} (${summary.percent}%)`,
        Missing: String(summary.missing),
        Coverage: `${bar} ${summary.percent}%`,
      },
      colors,
    ),
  );

  return has(args, '--check') && summary.missing > 0 ? 1 : 0;
}

/**
 * Counts how many times each tag is used.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandTags({ args, cwd, parsed, query, colors }) {
  const matches = filterFiles(parsed, query);
  /** @type {Map<string, number>} */
  const counter = new Map();

  for (const { block } of matches) {
    for (const tag of block.tags) {
      counter.set(tag.tag, (counter.get(tag.tag) || 0) + 1);
    }
  }

  const sorted = [...counter.entries()].sort((a, b) => b[1] - a[1]);

  if (has(args, '--json')) {
    log(toJson(Object.fromEntries(sorted)));
    return 0;
  }

  for (const [tag, count] of sorted) {
    log(`${colors.cyan(`@${tag}`.padEnd(24))} ${count}`);
  }
  log(colors.dim(`\n${sorted.length} distinct tag(s) in ${matches.length} block(s).`));
  return 0;
}

/**
 * Reports `@template` parameters that no type uses.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandTemplates({ args, cwd, parsed, query, colors }) {
  /** @type {Array<{ file: string, line: number, name: string, used: boolean }>} */
  const report = [];

  // Only the blocks that survive the query take part in the report.
  const selected = new Set(filterFiles(parsed, query).map(({ block }) => block));

  for (const file of parsed) {
    for (const block of file.blocks) {
      if (!selected.has(block)) continue;

      for (const name of new Set(templateNames(block))) {
        const used = isTemplateUsed(block, name);
        report.push({ file: file.file, line: block.startLine, name, used });
      }
    }
  }

  const unused = report.filter((entry) => !entry.used);

  if (has(args, '--json')) {
    log(
      toJson(
        unused.map((entry) => ({
          file: display(cwd, entry.file),
          line: entry.line,
          template: entry.name,
        })),
      ),
    );
    return unused.length === 0 ? 0 : 1;
  }

  for (const entry of unused) {
    log(
      `${colors.cyan(location(cwd, entry.file, entry.line))}  ${colors.yellow('unused')} @template ${entry.name}`,
    );
  }

  log(colors.dim(`\n${report.length} template(s), ${unused.length} unused.`));
  return unused.length === 0 ? 0 : 1;
}

/**
 * Adds a JSDoc block above a declaration.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandAdd({ args, cwd, parsed, query, colors }) {
  const description = value(args, '--description') || '';
  const tags = collectTagOperations(args);
  const dryRun = !has(args, '--fix');
  const rawLine = value(args, '--line');

  // `--line` must be a positive integer. A typo is a usage error, never a
  // silent "document every match".
  let explicit = 0;
  if (rawLine !== undefined) {
    if (!/^\d+$/.test(rawLine) || Number(rawLine) < 1) {
      console.error(`--line expects a positive integer, got "${rawLine}".`);
      return 2;
    }
    explicit = Number(rawLine);
  }

  /** @type {Map<import('./parser.mjs').ParsedFile, number[]>} */
  const targets = new Map();
  const push = (file, line) => {
    if (!targets.has(file)) targets.set(file, []);
    targets.get(file).push(line);
  };

  if (explicit) {
    // `--line` points at a declaration, so only the file that actually has that
    // line is touched: a shorter sibling file is left alone.
    for (const file of parsed) {
      const rows = file.source.split(/\r?\n/);
      if (explicit > rows.length) continue;
      let previous = explicit - 1;
      while (previous > 0 && /^\s*(?:\/\/.*)?$/.test(rows[previous - 1])) previous -= 1;
      if (
        file.blocks.some(
          (block) =>
            block.startLine <= explicit &&
            block.endLine >= previous &&
            (block.endLine >= explicit || /\*\/\s*$/.test(rows[previous - 1])),
        )
      ) {
        console.error(`${display(cwd, file.file)}:${explicit} already has a JSDoc block.`);
        return 1;
      }
      push(file, explicit);
    }
  } else {
    // Without `--line` the query selects the declarations that still have no
    // block above them, so `add --kind function --fix` documents them all.
    for (const file of parsed) {
      for (const declaration of collectDeclarations(file.source, { members: true })) {
        if (declaration.documented) continue;
        if (!matchesDeclaration(declaration, query, { file: file.file })) continue;
        push(file, declaration.line);
      }
    }
  }

  if (targets.size === 0) {
    console.error('No declaration matched the given filters.');
    return 1;
  }

  for (const [file, lines] of targets) {
    for (const line of lines)
      validateTags(file.file, tags, [], file.lines.slice(line - 1, line + 9).join(' '));
  }
  let changed = 0;

  for (const [file, lines] of targets) {
    const eol = file.source.includes('\r\n') ? '\r\n' : '\n';
    const rows = file.source.split(/\r?\n/);
    // Bottom-up, so the offsets of the lines that are still pending stay valid.
    const ordered = [...lines].sort((a, b) => b - a);
    let touched = false;

    for (const line of ordered) {
      if (line < 1 || line > rows.length + 1) continue;

      const indent = (rows[line - 1] || '').match(/^[ \t]*/)[0];
      const block = renderBlock({ indent, description, tags });
      rows.splice(line - 1, 0, ...block.split('\n'));
      touched = true;

      log(`${dryRun ? 'would add' : 'added'} block at ${display(cwd, file.file)}:${line}`);
      changed += 1;
    }

    if (!dryRun && touched) writeFileSync(file.file, rows.join(eol));
  }

  if (changed === 0) {
    console.error('No file matched the given path.');
    return 1;
  }

  if (dryRun) log(colors.dim('\nDry run. Re-run with --fix to write the changes.'));
  return 0;
}

/**
 * Inspect or reorder matched blocks. Validate the entire selection before writing.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandOrder({ args, cwd, parsed, query }) {
  const modes = ['--swap', '--move', '--permutation', '--priority', '--sort'].filter(
    (key) => has(args, key) || args.values.has(key),
  );
  const [mode] = modes;
  const fix = has(args, '--fix');
  const check = has(args, '--check');
  if (
    modes.length > 1 ||
    (mode && values(args, mode).length > 1) ||
    (fix && (!mode || check || has(args, '--dry-run')))
  ) {
    console.error(
      'Choose one order operation. --fix requires an operation and cannot be combined with --check or --dry-run.',
    );
    return 2;
  }

  /** @type {import('./writer.mjs').EditOptions} */
  const options = {};
  if (mode === '--sort' || (!mode && check)) options.sort = true;
  else if (mode) {
    const parts = (value(args, mode) ?? '').split(',').map((part) => part.trim());
    if (mode === '--priority') {
      const names = parts.map((part) => part.replace(/^@/, '').toLowerCase());
      if (names.some((name) => !/^[\w$-]+$/.test(name)) || new Set(names).size !== names.length) {
        console.error('--priority expects distinct comma-separated tag names.');
        return 2;
      }
      options.order = names;
    } else {
      if (
        parts.some((part) => !/^\d+$/.test(part)) ||
        (mode !== '--permutation' && parts.length !== 2)
      ) {
        console.error(`${mode} expects comma-separated zero-based indexes.`);
        return 2;
      }
      const op = mode === '--swap' ? 'swap' : mode === '--move' ? 'move' : 'permutation';
      options.order = { op, indexes: parts.map(Number) };
    }
  }

  const reports = [];
  const edits = new Map();
  for (const { file, block } of filterFiles(parsed, query)) {
    const current = block.tags.map((tag, index) => ({
      index,
      line: tag.line,
      tag: tag.tag,
      name: tag.name,
      text: tag.raw.trimEnd(),
    }));
    let ordered = block.tags;
    let text = block.raw;
    if (mode || check) {
      try {
        ordered = sortTags(block.tags, options.order);
        text = applyTagOperations(block, [], options);
      } catch (error) {
        console.error(`${location(cwd, file.file, block.startLine)}: ${error.message}`);
        return 2;
      }
    }
    const positions = new Map(block.tags.map((tag, index) => [tag, index]));
    const order = ordered.map((tag) => positions.get(tag));
    const changed = text !== block.raw;
    reports.push({ file: display(cwd, file.file), line: block.startLine, current, order, changed });
    if (changed) {
      if (!edits.has(file)) edits.set(file, []);
      edits.get(file).push({ block, text });
    }
  }

  if (fix) {
    for (const [file, changes] of edits) {
      let output = file.source;
      for (const { block, text } of changes.sort((a, b) => b.block.start - a.block.start)) {
        output = replaceBlock(output, block, text);
      }
      writeFileSync(file.file, output);
    }
  }
  if (has(args, '--json')) log(toJson(reports));
  else {
    for (const report of reports) {
      log(`${report.file}:${report.line}`);
      if (!report.current.length) log('  (no tags)');
      for (const entry of report.current) {
        log(`  [${entry.index}] line ${entry.line}  ${entry.text.split('\n')[0]}`);
      }
      if (mode || check)
        log(
          `  ${report.changed ? (fix ? 'applied' : 'proposed') : 'unchanged'}: [${report.order.join(', ')}]`,
        );
    }
    if (!reports.length) log('No JSDoc block matched.');
    if (!fix && !check && mode) log('Dry run. Re-run with --fix to write the changes.');
  }
  return check && edits.size ? 1 : 0;
}

/**
 * Edits the tags of the matching blocks.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandEdit({ args, cwd, parsed, query, colors }) {
  const matches = filterFiles(parsed, query);
  const operations = collectTagOperations(args);
  const sort = has(args, '--sort');
  const description = value(args, '--description');
  const dryRun = !has(args, '--fix');

  const prefix = value(args, '--prefix');
  const search = value(args, '--replace');
  const replacement = value(args, '--with');
  if (
    (search === undefined) !== (replacement === undefined) ||
    search === '' ||
    search?.includes('\n')
  )
    throw new Error('Use --replace with nonempty single-line text and --with.');
  if (prefix !== undefined && (!prefix.trim() || /[\r\n]/.test(prefix)))
    throw new Error('Invalid prefix.');
  if (
    operations.length === 0 &&
    !sort &&
    description === undefined &&
    prefix === undefined &&
    search === undefined
  ) {
    console.error('Nothing to do. Use --set, --add-tag, --remove-tag or --description.');
    return 2;
  }

  /** @type {Map<string, { source: string, edits: Array<{ start: number, end: number, text: string }> }>} */
  const byFile = new Map();

  for (const { file, block } of matches) {
    const entry = byFile.get(file.file) || { source: file.source, edits: [] };
    validateTags(file.file, operations, block.tags, file.source.slice(block.end, block.end + 1000));
    let text =
      operations.length || sort || description !== undefined || prefix !== undefined
        ? applyTagOperations(block, operations, { sort, description, prefix })
        : block.raw;
    if (search !== undefined) {
      const continuation = file.eol + block.indent + ' * ';
      const body = text.slice(3, -2).split(/(\r?\n[ \t]*\*? ?)/);
      for (let i = 0; i < body.length; i += 2)
        body[i] = body[i].replaceAll(search, () => replacement.split('\n').join(continuation));
      text = '/**' + body.join('') + '*/';
    }
    if (search !== undefined && text === block.raw) continue;
    if (text.slice(0, -2).includes('*/')) throw new Error('Unexpected comment delimiter.');
    entry.edits.push({ start: block.start, end: block.end, text });
    byFile.set(file.file, entry);
  }

  for (const [file, entry] of byFile) {
    let output = entry.source;
    for (const edit of entry.edits.sort((a, b) => b.start - a.start)) {
      output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
    }

    if (!dryRun) writeFileSync(file, output);
    log(
      `${dryRun ? 'would update' : 'updated'} ${display(cwd, file)} (${entry.edits.length} block(s))`,
    );
  }

  if (dryRun) log(colors.dim('\nDry run. Re-run with --fix to write the changes.'));
  return 0;
}

/**
 * Removes the matching blocks.
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandRemove({ args, cwd, parsed, query, colors }) {
  const matches = filterFiles(parsed, query);
  const dryRun = !has(args, '--fix');

  if (matches.length === 0) {
    log('No JSDoc block matched.');
    return 0;
  }

  /** @type {Map<string, { source: string, blocks: typeof matches }>} */
  const byFile = new Map();
  for (const entry of matches) {
    const current = byFile.get(entry.file.file) || { source: entry.file.source, blocks: [] };
    current.blocks.push(entry);
    byFile.set(entry.file.file, current);
  }

  for (const [file, entry] of byFile) {
    let output = entry.source;
    const ordered = [...entry.blocks].sort((a, b) => b.block.start - a.block.start);
    for (const { block } of ordered) output = removeBlock(output, block);

    if (!dryRun) writeFileSync(file, output);
    log(
      `${dryRun ? 'would remove' : 'removed'} ${entry.blocks.length} block(s) from ${display(cwd, file)}`,
    );
  }

  if (dryRun) log(colors.dim('\nDry run. Re-run with --fix to write the changes.'));
  return 0;
}

/**
 * Moves a description that was written below the first tag back above it.
 *
 * A `@tag` has no closing delimiter, so every line after it belongs to the tag.
 * A sentence placed between two tags is therefore invisible to every tool, which
 * is what `--no-description` reports. This command rewrites the block; it never
 * invents text.
 *
 * @param {CommandContext} context - Parsed command arguments and execution settings.
 * @returns {number} - Exit status for the command.
 */
function commandDescribe({ args, cwd, parsed, colors }) {
  const dryRun = !has(args, '--fix');
  let touched = 0;
  let total = 0;

  for (const file of parsed) {
    const { source, changed } = fixSource(file.source, file.blocks);
    if (changed === 0) continue;

    touched += 1;
    total += changed;
    if (!dryRun) writeFileSync(file.file, source);
    log(
      `${dryRun ? 'would move' : 'moved'} ${changed} description(s) in ${display(cwd, file.file)}`,
    );
  }

  if (total === 0) {
    log('OK: every description is already above the first tag.');
    return 0;
  }

  if (dryRun) log(colors.dim('\nDry run. Re-run with --fix to write the changes.'));
  return 0;
}

/**
 * Converts `--set tag=value` and friends into writer operations.
 *
 * @param {import('./args.mjs').ParsedArgs} args - Parsed command-line flags, values and positional arguments.
 * @returns {Array<object>} - Requested tag changes in execution order.
 */
function collectTagOperations(args) {
  /** @type {Array<object>} */
  const operations = [];

  for (const entry of values(args, '--set')) {
    operations.push({ op: 'set', ...parseTagValue(entry) });
  }
  for (const entry of values(args, '--add-tag')) {
    operations.push({ op: 'add', ...parseTagValue(entry) });
  }
  for (const entry of values(args, '--remove-tag')) {
    operations.push({ op: 'remove', tag: entry });
  }

  return operations;
}

/**
 * Parses a `tag=value` pair.
 * @param {string} entry - Entry for `parseTagValue`.
 * @returns {{ tag: string, type?: string, name?: string, description?: string }} - Parsed tag name and value.
 */
function parseTagValue(entry) {
  const index = entry.indexOf('=');
  const tag = (index === -1 ? entry : entry.slice(0, index)).trim();
  const rest = index === -1 ? '' : entry.slice(index + 1).trim();

  if (!/^[\w$-]+$/.test(tag)) throw new Error('Invalid tag: ' + tag);
  if (!rest) return { tag };

  const { type, name, description } = parseTag(`@${tag} ${rest}`, 0);
  if (rest.startsWith('{') && !type) throw new Error('Invalid type for @' + tag);
  const separator = description && rest.slice(0, -description.length).match(/\s([—–-])\s*$/);
  return {
    tag,
    type,
    name,
    description: separator ? separator[1] + ' ' + description : description,
  };
}

/**
 * Check new annotations before writing any files.
 * @param {string} file Target path.
 * @param {import('./writer.mjs').TagOperation[]} operations Requested changes.
 * @param {import('./parser.mjs').JsdocTag[]} tags Existing tags.
 * @param {string} declaration Source following the comment.
 */
function validateTags(file, operations, tags, declaration) {
  for (const op of operations) {
    if (op.op === 'remove') continue;
    const key = op.tag.toLowerCase();
    const named = /^(param|arg|argument|property|prop)$/.test(key);
    if ((named || /^(template|typedef|callback)$/.test(key)) && !op.name)
      throw new Error('@' + key + ' requires a name.');
    if (!(named || /^(returns?|type|yields?)$/.test(key)) || op.type) continue;
    const existing =
      op.op === 'set' &&
      tags.find(
        (tag) =>
          tag.tag.toLowerCase() === key &&
          (!named || tag.name === op.name || tag.name.replace(/^\[([^=\]]+).*$/, '$1') === op.name),
      );
    if (existing?.type) continue;
    if (/\.(?:[mc]?ts|tsx)$/i.test(file)) {
      const signature = declaration.split(/[;{]/)[0];
      const parameter = op.name?.replace(/^\[([^=\]]+).*$/, '$1');
      if (
        named &&
        [...signature.matchAll(/([\w$]+)\s*\??\s*:\s*\S/g)].some((match) => match[1] === parameter)
      )
        continue;
      if (!named && (key === 'type' ? /:\s*\S/.test(signature) : /\)\s*:\s*\S/.test(signature)))
        continue;
    }

    throw new Error('@' + key + ' requires a type in ' + file);
  }
}
