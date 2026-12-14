#!/usr/bin/env node
/**
 * @fileoverview Extracts the imports and the top-level declarations of a module.
 *
 * The parser is token based (see `lexer.mjs`) and never evaluates the file. It
 * understands the two things the tracer needs:
 *
 * - every `import` / `export ... from` statement, with the specifier and the
 *   range of lines it occupies;
 * - every top-level declaration (`function`, `class`, `const`, `let`, `var`),
 *   with the range of lines it spans and the identifiers it references.
 *
 * The range of a declaration is what makes the tracer useful: given a function
 * name, the tracer knows exactly which lines belong to it and can follow the
 * identifiers that appear there.
 *
 * @version 1.0.0
 */

import { readFileSync } from 'node:fs';

import { computeLineStarts, lineOfOffset, tokenize } from './lexer.mjs';

/**
 * @typedef {Object} ImportBinding
 * @property {string} local Name used inside the module.
 * @property {string} imported Name exported by the target (`default`, `*`, ...).
 */

/**
 * @typedef {Object} ImportRecord
 * @property {string} specifier Raw specifier, as written in the source.
 * @property {ImportBinding[]} bindings Local names introduced by the statement.
 * @property {number} startLine 1-based first line of the statement.
 * @property {number} endLine 1-based last line of the statement.
 * @property {boolean} typeOnly `true` for `import type`.
 */

/**
 * @typedef {Object} Declaration
 * @property {string} name
 * @property {'function' | 'class' | 'const' | 'let' | 'var'} kind
 * @property {number} startLine 1-based first line of the declaration itself.
 * @property {number} endLine 1-based last line.
 * @property {number | null} jsdocStartLine 1-based line of the JSDoc block that
 *   documents the declaration, or `null` when it has none.
 * @property {number} startOffset Absolute offset of the first character that
 *   belongs to the declaration (the JSDoc included, when present).
 * @property {number} endOffset Absolute offset just past the last character.
 * @property {string[]} identifiers Every identifier referenced by the body.
 * @property {Map<string, Set<string>>} members Static accesses or * for a whole binding.
 * @property {boolean} exported
 * @property {string[]} modifiers Modifiers that apply to the declaration
 *   (`export`, `default`, `async`, `generator`, `static`).
 */

/**
 * @typedef {Object} ParsedModule
 * @property {string} file Absolute path.
 * @property {string} source
 * @property {number} lineCount
 * @property {ImportRecord[]} imports
 * @property {Declaration[]} declarations
 */

/** Tokens that may start a top-level declaration. */
const DECLARATION_KEYWORDS = new Set(['function', 'class', 'const', 'let', 'var']);

/**
 * `true` when the token is the given punctuator (and not a string that happens
 * to contain the same character).
 *
 * @param {import('./lexer.mjs').Token | undefined} token - Token used by `isPunct`.
 * @param {string} value - Value to test.
 * @returns {boolean} - `true` when the token is the given punctuator (and not a string that happens to contain the same character).
 */
const isPunct = (token, value) => Boolean(token) && token.type === 'punct' && token.value === value;

/**
 * Checks whether the entry is a ident.
 * @param {import('./lexer.mjs').Token | undefined} token - Token used by `isIdent`.
 * @param {string} value - Value to test.
 * @returns {boolean} - Whether the entry is a ident.
 */
const isIdent = (token, value) => Boolean(token) && token.type === 'ident' && token.value === value;

/**
 * Parses a `{ a, b as c }` clause, returning the local names it binds.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index Index of the opening brace.
 * @returns {{ bindings: ImportBinding[], next: number }} - Bindings declared by the named clause.
 */
function parseNamedClause(tokens, index) {
  /** @type {ImportBinding[]} */
  const bindings = [];
  let cursor = index + 1;

  while (cursor < tokens.length && !isPunct(tokens[cursor], '}')) {
    const token = tokens[cursor];

    if (token.type === 'ident' && token.value !== 'as') {
      const next = tokens[cursor + 1];
      if (isIdent(next, 'as') && tokens[cursor + 2]?.type === 'ident') {
        bindings.push({ imported: token.value, local: tokens[cursor + 2].value });
        cursor += 3;
        continue;
      }
      bindings.push({ imported: token.value, local: token.value });
    }

    cursor += 1;
  }

  return { bindings, next: cursor + 1 };
}

/**
 * Parses a single `import` statement.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index Index of the `import` keyword.
 * @returns {{ record: ImportRecord | null, next: number }} - Imported names and module reference.
 */
function parseImport(tokens, index) {
  /** @type {ImportBinding[]} */
  const bindings = [];
  let cursor = index + 1;
  let typeOnly = false;

  if (isIdent(tokens[cursor], 'type')) {
    typeOnly = true;
    cursor += 1;
  }

  // `import 'side-effect';`
  if (tokens[cursor]?.type === 'string') {
    return {
      record: {
        specifier: tokens[cursor].value,
        bindings,
        startLine: 0,
        endLine: 0,
        typeOnly,
      },
      next: cursor + 1,
    };
  }

  while (cursor < tokens.length) {
    const token = tokens[cursor];

    if (isPunct(token, ';')) break;

    if (isIdent(token, 'from')) {
      const specifier = tokens[cursor + 1];
      if (!specifier || specifier.type !== 'string') break;
      return {
        record: { specifier: specifier.value, bindings, startLine: 0, endLine: 0, typeOnly },
        next: cursor + 2,
      };
    }

    if (isPunct(token, '{')) {
      const parsed = parseNamedClause(tokens, cursor);
      bindings.push(...parsed.bindings);
      cursor = parsed.next;
      continue;
    }

    if (isPunct(token, '*')) {
      const alias = tokens[cursor + 2];
      if (isIdent(tokens[cursor + 1], 'as') && alias) {
        bindings.push({ imported: '*', local: alias.value });
        cursor += 3;
        continue;
      }
    }

    if (token.type === 'ident' && token.value !== 'from') {
      bindings.push({ imported: 'default', local: token.value });
    }

    cursor += 1;
  }

  return { record: null, next: index + 1 };
}

/**
 * Keywords that can only start a new top-level statement, used to close a
 * declaration that has no semicolon.
 */
const STATEMENT_KEYWORDS = new Set([...DECLARATION_KEYWORDS, 'export', 'import', 'async']);

/**
 * Finds the index just past the declaration that starts at `index`.
 *
 * The declaration ends at a `;` outside of any bracket, or when a `}` closes the
 * body of a function/class. A statement keyword that starts a new line also ends
 * the previous declaration, so semicolon-free code is handled too.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index - Source position of the declaration to inspect.
 * @param {string} source - Source text to inspect.
 * @returns {number} - The index just past the declaration that starts at `index`.
 */
function findDeclarationEnd(tokens, index, source) {
  let round = 0;
  let square = 0;
  let curly = 0;

  for (let cursor = index; cursor < tokens.length; cursor += 1) {
    const token = tokens[cursor];

    if (isPunct(token, '(')) round += 1;
    else if (isPunct(token, ')')) round -= 1;
    else if (isPunct(token, '[')) square += 1;
    else if (isPunct(token, ']')) square -= 1;
    else if (isPunct(token, '{')) {
      curly += 1;
    } else if (isPunct(token, '}')) {
      curly -= 1;
      if (
        curly === 0 &&
        round === 0 &&
        square === 0 &&
        ['function', 'class'].includes(tokens[index].value)
      ) {
        // `};` belongs to the declaration, `}` alone does not.
        return isPunct(tokens[cursor + 1], ';') ? cursor + 2 : cursor + 1;
      }
    } else if (isPunct(token, ';') && round === 0 && square === 0 && curly === 0) {
      return cursor + 1;
    }

    // Automatic semicolon insertion: a statement keyword that starts a new line
    // closes the declaration, so `const a = 1` does not swallow the `function`
    // that comes right after it.
    if (cursor > index && round === 0 && square === 0 && curly === 0) {
      const next = tokens[cursor + 1];
      if (
        next &&
        next.type === 'ident' &&
        STATEMENT_KEYWORDS.has(next.value) &&
        source.slice(token.end, next.start).includes('\n')
      ) {
        return cursor + 1;
      }
    }
  }

  return tokens.length;
}

/**
 * Parses a module and returns its imports and top-level declarations.
 *
 * @param {string} file Absolute path.
 * @param {string} [source] Content of the file, read from disk when omitted.
 * @returns {ParsedModule} - Parsed module declarations and dependencies.
 * @since — v1.30.6
 */
export function parseModule(file, source = readFileSync(file, 'utf8')) {
  const tokens = tokenize(source);
  const lineStarts = computeLineStarts(source);
  const lineOf = (offset) => lineOfOffset(lineStarts, offset) + 1;

  /** @type {ImportRecord[]} */
  const imports = [];
  /** @type {Declaration[]} */
  const declarations = [];

  let depth = 0;
  let index = 0;

  while (index < tokens.length) {
    const token = tokens[index];

    if (isPunct(token, '{')) {
      depth += 1;
      index += 1;
      continue;
    }

    if (isPunct(token, '}')) {
      depth -= 1;
      index += 1;
      continue;
    }

    if (depth !== 0) {
      index += 1;
      continue;
    }

    if (
      isIdent(token, 'import') &&
      !isPunct(tokens[index + 1], '(') &&
      !isPunct(tokens[index + 1], '.')
    ) {
      const parsed = parseImport(tokens, index);
      if (parsed.record) {
        const last = tokens[Math.max(index, parsed.next - 1)] ?? token;
        parsed.record.startLine = lineOf(token.start);
        parsed.record.endLine = lineOf(last.end - 1);
        imports.push(parsed.record);
      }
      index = Math.max(parsed.next, index + 1);
      continue;
    }

    if (isIdent(token, 'export')) {
      index = parseExport(tokens, index, { declarations, imports, lineOf, source });
      continue;
    }

    if (token.type === 'ident' && DECLARATION_KEYWORDS.has(token.value)) {
      const next = parseDeclaration(tokens, index, {
        declarations,
        lineOf,
        source,
        exported: false,
      });
      if (next > index) {
        index = next;
        continue;
      }
    }

    index += 1;
  }

  return { file, source, lineCount: lineStarts.length, imports, declarations };
}

/**
 * Registers a re-export as an import, so the tracer follows the target module.
 *
 * @param {{ imports: ImportRecord[], lineOf: (offset: number) => number }} context - Context for `pushImport`.
 * @param {string} specifier - Module specifier to resolve.
 * @param {ImportBinding[]} bindings - Bindings used by `pushImport`.
 * @param {import('./lexer.mjs').Token} token - Token used by `pushImport`.
 * @returns {void} - No return value.
 */
function pushImport(context, specifier, bindings, token) {
  const startLine = context.lineOf(token.start);
  context.imports.push({ specifier, bindings, startLine, endLine: startLine, typeOnly: false });
}

/**
 * Handles `export ...`: either a re-export (which behaves like an import) or a
 * declaration that happens to be exported.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index Index of the `export` keyword.
 * @param {{
 *   declarations: Declaration[],
 *   imports: ImportRecord[],
 *   lineOf: (offset: number) => number,
 *   source: string,
 * }} context
 * @returns {number} Index of the next token to visit.
 */
function parseExport(tokens, index, context) {
  const next = tokens[index + 1];

  if (!next) return index + 1;

  if (isIdent(next, 'default')) return index + 2;

  // `export * from './x'` re-exports every name of the target module, so the
  // record has no binding and the tracer follows it unconditionally.
  if (isPunct(next, '*')) {
    let cursor = index + 2;
    while (cursor < tokens.length && !isIdent(tokens[cursor], 'from')) cursor += 1;
    const specifier = tokens[cursor + 1];
    if (specifier && specifier.type === 'string') {
      pushImport(context, specifier.value, [], tokens[index]);
      return Math.min(cursor + 2, tokens.length);
    }
    return Math.min(cursor + 2, tokens.length);
  }

  // `export { a, b as c } from './x'` behaves like an import of the names it
  // re-exports, so a barrel file keeps the trace alive.
  if (isPunct(next, '{')) {
    let cursor = index + 1;
    let depth = 0;
    for (; cursor < tokens.length; cursor += 1) {
      if (isPunct(tokens[cursor], '{')) depth += 1;
      else if (isPunct(tokens[cursor], '}')) {
        depth -= 1;
        if (depth === 0) {
          cursor += 1;
          break;
        }
      }
    }

    const specifier = tokens[cursor + 1];
    if (isIdent(tokens[cursor], 'from') && specifier && specifier.type === 'string') {
      const parsed = parseNamedClause(tokens, index + 1);
      pushImport(context, specifier.value, parsed.bindings, tokens[index]);
      return Math.min(cursor + 2, tokens.length);
    }

    return cursor;
  }

  if (next.type === 'ident' && DECLARATION_KEYWORDS.has(next.value)) {
    return parseDeclaration(tokens, index + 1, {
      ...context,
      exported: true,
      docOffset: tokens[index].start,
    });
  }

  return index + 2;
}

/**
 * Finds the JSDoc block that documents the declaration starting at `offset`.
 *
 * A block only counts when it is separated from the declaration by whitespace
 * alone, so a license header or a detached comment is not mistaken for the
 * documentation of the symbol below it.
 *
 * @param {string} source - Source text to inspect.
 * @param {number} offset - Starting offset in the input.
 * @param {(offset: number) => number} lineOf - Line of used by `findJsdocAbove`.
 * @returns {{ start: number, startLine: number } | null} - The JSDoc block that documents the declaration starting at `offset`.
 */
function findJsdocAbove(source, offset, lineOf) {
  let cursor = offset - 1;

  while (cursor >= 0 && /\s/.test(source[cursor])) cursor -= 1;

  if (cursor < 1 || source[cursor] !== '/' || source[cursor - 1] !== '*') return null;

  const end = cursor + 1;
  const start = source.lastIndexOf('/*', cursor - 1);

  if (start < 0) return null;
  // `/**/` is an empty comment, not a JSDoc block.
  if (end - start <= 4) return null;
  if (source[start + 2] !== '*') return null;

  return { start, startLine: lineOf(start) };
}

/**
 * Parses a top-level declaration and pushes it into `context.declarations`.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index Index of the `function`/`class`/`const`/... keyword.
 * @param {{
 *   declarations: Declaration[],
 *   lineOf: (offset: number) => number,
 *   source: string,
 *   exported: boolean,
 *   docOffset?: number,
 * }} context
 * @returns {number} Index of the next token to visit.
 */
function parseDeclaration(tokens, index, context) {
  const keyword = tokens[index];
  const kind = /** @type {Declaration['kind']} */ (keyword.value);
  let cursor = index + 1;

  if (isPunct(tokens[cursor], '*')) cursor += 1;

  const nameToken = tokens[cursor];
  if (!nameToken || nameToken.type !== 'ident') return index + 1;

  const end = findDeclarationEnd(tokens, index, context.source);
  const variable = kind !== 'function' && kind !== 'class';
  const starts = [cursor];
  let depth = 0;
  for (let i = cursor; variable && i < end; i++) {
    if (tokens[i].type !== 'punct') continue;
    const value = tokens[i].value;
    if (['(', '[', '{'].includes(value)) depth++;
    else if ([')', ']', '}'].includes(value)) depth--;
    else if (!depth && value === ',') starts.push(i + 1);
  }

  const anchor = context.docOffset ?? keyword.start;
  const jsdoc = findJsdocAbove(context.source, anchor, context.lineOf);
  for (const [position, start] of starts.entries()) {
    if (tokens[start]?.type !== 'ident') continue;
    const stop = starts[position + 1] ? starts[position + 1] - 1 : end;
    const body = tokens.slice(start + 1, stop);
    const modifiers = collectModifiers(tokens, index, context);
    const asyncInitializer = variable && isIdent(body[1], 'async');
    // Only treat the leading parentheses as parameters for a function or arrow.
    const params = variable ? (asyncInitializer ? 2 : 1) : 0;
    const fn = kind === 'function' || isIdent(body[params], 'function');
    const open = fn ? body.findIndex((token) => isPunct(token, '(')) : params;
    const shadowed = new Set();
    let isArrow = false;
    if (kind !== 'class' && open >= 0 && isPunct(body[open], '(')) {
      let nesting = 1;
      let binding = true;
      for (let i = open + 1; i < body.length; i++) {
        const token = body[i];
        if (token.type === 'punct') {
          if (['(', '[', '{'].includes(token.value)) nesting++;
          if ([')', ']', '}'].includes(token.value)) nesting--;
          if (!nesting) {
            isArrow = isPunct(body[i + 1], '=>');
            break;
          }
          if (nesting === 1 && token.value === ',') binding = true;
        } else if (binding && nesting === 1 && token.type === 'ident') {
          shadowed.add(token.value);
          binding = false;
        }
      }
      if (!fn && !isArrow) shadowed.clear();
    } else if (variable && isPunct(body[params + 1], '=>') && body[params]?.type === 'ident') {
      isArrow = true;
      shadowed.add(body[params].value);
    }
    if (asyncInitializer && (fn || isArrow)) modifiers.push('async');

    const identifiers = new Set();
    const members = new Map();
    /**
     * Collects bindings from a token sequence.
     * @param {import('./lexer.mjs').Token[]} sequence - Sequence used by `collect`.
     */
    const collect = (sequence) => {
      sequence.forEach((token, i) => {
        token.expressions?.forEach(collect);
        if (token.type !== 'ident' || shadowed.has(token.value)) return;
        if (isPunct(sequence[i - 1], '.') || isPunct(sequence[i - 1], '?.')) return;
        identifiers.add(token.value);
        const property = sequence[i + 2];
        const dot = isPunct(sequence[i + 1], '.') || isPunct(sequence[i + 1], '?.');
        const member = dot && property?.type === 'ident' ? property.value : '*';
        if (!members.has(token.value)) members.set(token.value, new Set());
        members.get(token.value).add(member);
      });
    };
    collect(body);

    const first = position ? tokens[start].start : keyword.start;
    const last = tokens[stop - 1].end;
    context.declarations.push({
      name: tokens[start].value,
      kind,
      startLine: context.lineOf(first),
      endLine: context.lineOf(last - 1),
      jsdocStartLine: !position && jsdoc ? jsdoc.startLine : null,
      startOffset: !position && jsdoc ? jsdoc.start : first,
      endOffset: last,
      identifiers: [...identifiers],
      members,
      exported: context.exported,
      modifiers,
    });
  }

  return end;
}

/**
 * Collects the modifiers that apply to the declaration at `index`.
 *
 * The lexer drops comments, so the tokens right before the declaration are the
 * only thing that has to be inspected: `export`, `default`, `async` and the `*`
 * of a generator all sit between the previous statement and the keyword.
 *
 * @param {import('./lexer.mjs').Token[]} tokens - Source tokens in lexical order.
 * @param {number} index Index of the `function`/`class`/`const`/... keyword.
 * @param {{ exported: boolean }} context - Context for `collectModifiers`.
 * @returns {string[]} - The modifiers that apply to the declaration at `index`.
 */
function collectModifiers(tokens, index, context) {
  const modifiers = [];

  if (context.exported) modifiers.push('export');

  // Walk back over the tokens that can only be a modifier of this declaration.
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const token = tokens[cursor];

    if (token.type === 'ident' && token.value === 'async') {
      modifiers.push('async');
      continue;
    }

    if (token.type === 'ident' && token.value === 'default') {
      modifiers.push('default');
      continue;
    }

    if (token.type === 'ident' && token.value === 'static') {
      modifiers.push('static');
      continue;
    }

    if (token.type === 'ident' && token.value === 'export') {
      modifiers.push('export');
      continue;
    }

    break;
  }

  // `function*` and `async function*` put the `*` after the keyword, so the
  // generator marker has to be looked up in front of the declaration too.
  if (isPunct(tokens[index + 1], '*')) modifiers.push('generator');

  return [...new Set(modifiers)];
}
