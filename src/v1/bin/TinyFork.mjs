#!/usr/bin/env node

import { copyFile, readFile, mkdir, writeFile } from 'fs/promises';
import { existsSync, realpathSync } from 'fs';
import { createRequire } from 'node:module';
import path from 'path';
import { createStyle } from './shared/style.mjs';
import { fileURLToPath } from 'url';

// npm packages only contain dist. A checkout can also run before the first build.
const packageRoot = new URL('../../../', import.meta.url);
const sourceEvents = new URL('src/v1/bin/BinEvents.mjs', packageRoot);
const builtEvents = new URL('dist/v1/bin/BinEvents.mjs', packageRoot);
const useSource =
  process.env.NODE_ENV !== 'production' &&
  (process.env.NODE_ENV === 'development' || !existsSync(builtEvents)) &&
  existsSync(sourceEvents);

/** @type {typeof import('./BinEvents.mjs')} */
const { observe, binEvents } = await import((useSource ? sourceEvents : builtEvents).href);

/**
 * EventEmitter for fork plugin callbacks.
 * @since — v1.30.9
 */
export const events = binEvents.fork;

const LATEST_VERSION = 1;

/**
 * Defines the current execution paths.
 * @typedef {Object} AppPaths
 * @property {string} cliRoot - The root directory of tiny-essentials.
 * @property {string} userProjectRoot - The root directory of the user's project invoking the CLI.
 */
const PATHS = {
  cliRoot: fileURLToPath(packageRoot),
  get userProjectRoot() {
    return process.cwd();
  },
  /**
   * Resolves the output directory.
   * @param {string|null} customPath - Optional custom path provided by the user.
   * @returns {string} The absolute path for the vendor directory.
   */
  getVendorDir(customPath) {
    return customPath
      ? path.resolve(this.userProjectRoot, customPath)
      : path.join(this.userProjectRoot, 'vendor', 'tiny-essentials');
  },
};

/**
 * @typedef {Object} ForkTarget
 * @property {number|null} targetVersion - The explicit version if provided.
 * @property {string} basePath - The relative path requested.
 * @property {string[]} functionsToExtract - The specific functions to pull via Babel.
 */

/**
 * Parses a single user input target into resolving segments.
 *
 * @param {string} rawTarget - The raw string input from CLI.
 * @returns {ForkTarget} Target descriptors.
 * @since — v1.26.0
 */
export function parseTarget(rawTarget) {
  return observe('fork', 'parseTarget', Array.from(arguments), () => {
    /**
     * Extracted version from the target string.
     * @type {number|null}
     */
    let targetVersion = null;

    /**
     * The target string without the version prefix.
     * @type {string}
     */
    let cleanTarget = rawTarget;

    /**
     * Regex match result for versioning.
     * @type {RegExpMatchArray|null}
     */
    const versionMatch = rawTarget.match(/^v(\d+)\//);

    if (versionMatch) {
      targetVersion = parseInt(versionMatch[1], 10);
      cleanTarget = rawTarget.replace(versionMatch[0], '');
    }

    /**
     * Indicates if specific functions are requested.
     * @type {boolean}
     */
    const hasFunctions = cleanTarget.includes(',');

    /**
     * List of specific function names to extract.
     * @type {string[]}
     */
    let functionsToExtract = [];

    /**
     * The base file path to search for.
     * @type {string}
     */
    let basePath = cleanTarget;

    if (hasFunctions) {
      const parts = cleanTarget.split('/');
      const lastPart = parts.pop();
      if (lastPart) {
        functionsToExtract = lastPart.split(',').map((f) => f.trim());
        basePath = parts.join('/');
      }
    }

    return { targetVersion, basePath, functionsToExtract };
  });
}

/**
 * Searches for the requested module file across versions.
 *
 * @param {number|null} targetVersion - The optional hardcoded version.
 * @param {string} basePath - The module path.
 * @returns {Promise<{ filePath: string, ext: string, versionDir: string, interceptedFunction?: string }>} Resolved file info.
 * @since — v1.26.0
 */
export async function resolveSourceFile(targetVersion, basePath) {
  return observe('fork', 'resolveSourceFile', Array.from(arguments), async () => {
    if (basePath.split(/[\\/]/).includes('..') || path.isAbsolute(basePath))
      throw new Error('Expected a relative module path within a version.');
    if (basePath.includes('/build/')) {
      throw new Error('Forbidden extraction: Cannot export files from the build directory.');
    }

    /**
     * Supported file extensions.
     * @type {string[]}
     */
    const extensions = ['.mjs', '.js'];

    /**
     * The starting version for the resolution search.
     * @type {number}
     */
    if (targetVersion !== null && (!Number.isSafeInteger(targetVersion) || targetVersion < 1))
      throw new Error('Expected a positive version number.');
    const startVersion = targetVersion ?? LATEST_VERSION;

    /**
     * The ending version for the resolution search limit.
     * @type {number}
     */
    const endVersion = targetVersion ? targetVersion : 1;

    for (let v = startVersion; v >= endVersion; v--) {
      const versionDir = path.join(PATHS.cliRoot, 'dist', `v${v}`);

      for (const ext of extensions) {
        // 1. Exact file match (path/to/folder/file.mjs)
        const exactPathFile = path.join(versionDir, `${basePath}${ext}`);
        if (existsSync(exactPathFile)) {
          return { filePath: exactPathFile, ext, versionDir };
        }

        // 2. Exact file match for directory index (path/to/folder/index.mjs)
        const exactPathFolder = path.join(versionDir, basePath, `index${ext}`);
        if (existsSync(exactPathFolder)) {
          return { filePath: exactPathFolder, ext, versionDir };
        }

        // 3. Intercepted function match (path/to/module/function -> path/to/module.mjs or path/to/folder/index.mjs)
        const parts = basePath.split('/');
        if (parts.length > 1) {
          const funcNameCandidate = parts.pop();
          const modulePath = parts.join('/');

          const nestedPathFile = path.join(versionDir, `${modulePath}${ext}`);
          if (existsSync(nestedPathFile)) {
            return {
              filePath: nestedPathFile,
              ext,
              versionDir,
              interceptedFunction: funcNameCandidate,
            };
          }

          const nestedPathFolder = path.join(versionDir, modulePath, `index${ext}`);
          if (existsSync(nestedPathFolder)) {
            return {
              filePath: nestedPathFolder,
              ext,
              versionDir,
              interceptedFunction: funcNameCandidate,
            };
          }
        }
      }
    }

    throw new Error(`Module not found: ${basePath}`);
  });
}

/**
 * Copies the LICENSE file from the project root to the destination vendor directory.
 *
 * @param {string} destDir - The final vendor output directory.
 * @returns {Promise<void>} Resolves when the file is copied (or skipped if missing).
 */
async function copyLicense(destDir) {
  /**
   * Absolute path to the original LICENSE file.
   * @type {string}
   */
  const licenseSrc = path.join(PATHS.cliRoot, 'LICENSE');

  /**
   * Absolute path to the destination LICENSE file.
   * @type {string}
   */
  const licenseDest = path.join(destDir, 'LICENSE');

  await copyFile(licenseSrc, licenseDest);
}

/**
 * Advanced Multi-File Dependency Extractor.
 * Parses files, traces dependencies, and extracts everything mirroring the original structure.
 */
class MultiFileExtractor {
  /**
   * @param {string} outDir - The base output directory.
   */
  constructor(outDir) {
    this.outDir = outDir;
    this.fileRequests = new Map();
    this.processedFiles = new Map();
    this.targets = new Map();
  }

  /**
   * Registers a file and the specific functions needed from it into the extraction queue.
   *
   * @param {string} filePath - Absolute path to the file.
   * @param {string[]} names - Specific exports to keep (empty array means full file).
   * @param {string} versionDir - The base version directory for structural mirroring.
   */
  requestExtraction(filePath, names, versionDir) {
    if (!this.fileRequests.has(filePath)) {
      this.fileRequests.set(filePath, { names: new Set(), versionDir, full: false });
    }
    const req = this.fileRequests.get(filePath);

    const previousSize = req.names.size;
    const wasFull = req.full;
    if (names.length === 0) {
      req.full = true;
    } else {
      names.forEach((n) => req.names.add(n));
    }
    // A later dependency may expand a previously processed selection.
    if (!wasFull && (req.full || previousSize !== req.names.size)) {
      this.processedFiles.delete(filePath);
    }
  }

  /**
   * Resolves local imports relative to the current file.
   *
   * @param {string} currentFilePath - The file importing the module.
   * @param {string} importStr - The import string.
   * @returns {string|null} Resolved absolute path or null if it's an external package.
   */
  resolveImportPath(currentFilePath, importStr) {
    if (!importStr.startsWith('.')) return null; // Ignore external/node_modules

    const dir = path.dirname(currentFilePath);
    let resolved = path.resolve(dir, importStr);

    if (!path.extname(resolved)) {
      for (const ext of ['.mjs', '.js']) {
        if (existsSync(resolved + ext)) return resolved + ext;
        if (existsSync(path.join(resolved, `index${ext}`)))
          return path.join(resolved, `index${ext}`);
      }
    }
    return resolved;
  }

  async processQueue() {
    do {
      for (const [filePath, req] of this.fileRequests) {
        if (this.processedFiles.has(filePath)) continue;
        const selection = { ...req, names: new Set(req.names) };
        const code = await this.parseAndPrune(filePath, selection);
        if (selection.full === req.full && selection.names.size === req.names.size)
          this.processedFiles.set(filePath, { code, versionDir: req.versionDir });
      }
    } while (this.processedFiles.size < this.fileRequests.size);
  }

  /**
   * Core AST manipulation: traces required imports and removes unused code.
   *
   * @param {string} filePath - Target file path.
   * @param {Object} req - Request object containing required export names.
   * @returns {Promise<string>} The generated module source.
   */
  async parseAndPrune(filePath, req) {
    const packages = ['@babel/parser', '@babel/traverse', '@babel/generator', '@babel/types'];
    const [{ parse }, { default: walker }, { default: printer }, t] = await Promise.all(
      packages.map((name) => import(name)),
    ).catch((error) => {
      if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
      const require = createRequire(import.meta.url);
      const missing = packages.filter((name) => {
        try {
          require.resolve(name);
          return false;
        } catch (cause) {
          return cause.code === 'MODULE_NOT_FOUND';
        }
      });
      if (!missing.length) throw error;
      throw new Error(
        `TinyFork is missing required Babel packages. Install them in your project and try again.\n` +
          `npm install ${missing.join(' ')}`,
        { cause: error },
      );
    });
    const traverse = walker.default || walker;
    const generate = printer.default || printer;
    const sourceCode = await readFile(filePath, 'utf-8');
    const ast = parse(sourceCode, { sourceType: 'module', plugins: ['classProperties'] });

    const localKeepNames = new Set();
    const requiredImports = new Map();

    // Phase 1: Deep traceability
    traverse(ast, {
      Program: (astPath) => {
        const bindings = astPath.scope.bindings;

        if (req.full) {
          Object.keys(bindings).forEach((name) => localKeepNames.add(name));
        }

        const queue = [];
        const addToKeep = (name) => {
          if (!localKeepNames.has(name)) {
            localKeepNames.add(name);
            queue.push(name);
          }
        };

        astPath.traverse({
          // Tracing Static Methods on any Class
          ClassDeclaration(classPath) {
            if (req.full) return;
            const bodyPaths = classPath.get('body.body');

            bodyPaths.forEach((itemPath) => {
              const item = itemPath.node;
              const keyName = t.isIdentifier(item.key) ? item.key.name : null;

              if (
                keyName &&
                item.static &&
                (itemPath.isClassMethod() || itemPath.isClassProperty()) &&
                req.names.has(keyName)
              ) {
                // Fixed Babel parent context mapping by traversing the specific Path node
                itemPath.traverse({
                  Identifier(idPath) {
                    if (idPath.isReferencedIdentifier() && bindings[idPath.node.name]) {
                      addToKeep(idPath.node.name);
                    }
                  },
                });
              }
            });
          },
          CallExpression(callPath) {
            if (callPath.node.callee.type === 'Import') {
              const arg = callPath.node.arguments[0];
              if (t.isStringLiteral(arg)) {
                const source = arg.value;
                if (!requiredImports.has(source)) requiredImports.set(source, new Set());
                requiredImports.get(source).add({ local: '*', imported: '*' });
              }
            }
          },
          ImportDeclaration(expPath) {
            const source = expPath.node.source.value;
            if (!requiredImports.has(source)) requiredImports.set(source, new Set());

            if (req.full) {
              if (expPath.node.specifiers.length === 0) {
                requiredImports.get(source).add({ local: null, imported: null });
              } else {
                expPath.node.specifiers.forEach((spec) => {
                  const importedName = t.isImportDefaultSpecifier(spec)
                    ? 'default'
                    : t.isImportNamespaceSpecifier(spec)
                      ? '*'
                      : spec.imported.name;
                  requiredImports
                    .get(source)
                    .add({ local: spec.local.name, imported: importedName });
                });
              }
            }
          },
          // Catch re-exports (export * from './module')
          ExportAllDeclaration(expPath) {
            if (expPath.node.source) {
              const source = expPath.node.source.value;
              if (!requiredImports.has(source)) requiredImports.set(source, new Set());
              // Always request '*' to trace export everything if needed
              requiredImports.get(source).add({ local: '*', imported: '*', isExportAll: true });
            }
          },
          ExportNamedDeclaration(expPath) {
            if (expPath.node.source) {
              // Tracing specific re-exports: export { target } from './module'
              const source = expPath.node.source.value;
              if (!requiredImports.has(source)) requiredImports.set(source, new Set());

              expPath.node.specifiers.forEach((spec) => {
                const exportedName = spec.exported.name;
                if (req.full || req.names.has(exportedName)) {
                  const importedName = spec.local ? spec.local.name : exportedName;
                  requiredImports
                    .get(source)
                    .add({ local: null, imported: importedName, isReExport: true, exportedName });
                }
              });
            } else {
              const dec = expPath.node.declaration;
              if (dec) {
                if (
                  (t.isFunctionDeclaration(dec) || t.isClassDeclaration(dec)) &&
                  (req.full || req.names.has(dec.id.name))
                ) {
                  addToKeep(dec.id.name);
                } else if (t.isVariableDeclaration(dec)) {
                  dec.declarations.forEach((d) => {
                    if (t.isIdentifier(d.id) && (req.full || req.names.has(d.id.name)))
                      addToKeep(d.id.name);
                  });
                }
              } else if (expPath.node.specifiers) {
                expPath.node.specifiers.forEach((spec) => {
                  if (req.full || req.names.has(spec.exported.name)) addToKeep(spec.local.name);
                });
              }
            }
          },
          ExportDefaultDeclaration(expPath) {
            const dec = expPath.node.declaration;
            if (req.full || req.names.has('default')) {
              if (t.isIdentifier(dec)) addToKeep(dec.name);
              else if (dec.id) addToKeep(dec.id.name);
            }
          },
        });

        // Trace local variables and imports inside the queue
        let i = 0;
        while (i < queue.length) {
          const currentName = queue[i++];
          const binding = bindings[currentName];

          if (binding) {
            // Namespace Specifier Fix Included!
            if (
              binding.path.isImportSpecifier() ||
              binding.path.isImportDefaultSpecifier() ||
              binding.path.isImportNamespaceSpecifier()
            ) {
              const importDecl = binding.path.parentPath.node;
              const source = importDecl.source.value;
              if (!requiredImports.has(source)) requiredImports.set(source, new Set());

              const importedName = binding.path.isImportDefaultSpecifier()
                ? 'default'
                : binding.path.isImportNamespaceSpecifier()
                  ? '*'
                  : binding.path.node.imported.name;
              requiredImports.get(source).add({ local: currentName, imported: importedName });
            } else {
              binding.path.traverse({
                Identifier(idPath) {
                  if (idPath.isReferencedIdentifier() && bindings[idPath.node.name]) {
                    addToKeep(idPath.node.name);
                  }
                },
              });
            }
          }
        }
      },
    });

    // Trigger extraction of all found deep dependencies
    for (const [source, specs] of requiredImports.entries()) {
      if (!specs.size) continue;
      const resolvedPath = this.resolveImportPath(filePath, source);
      if (resolvedPath) {
        // If it's a full export dependency (like side-effect imports or export *), request full extraction
        const isFullDependency = Array.from(specs).some(
          (s) => s.imported === null || s.imported === '*',
        );
        const importedNamesToRequest = isFullDependency
          ? []
          : Array.from(specs).map((s) => s.imported);

        this.requestExtraction(resolvedPath, importedNamesToRequest, req.versionDir);
      }
    }

    // Phase 2: Surgical Pruning
    if (!req.full) {
      // Helper function to extract Class Methods AND Class Properties natively
      const extractStaticMethods = (classNode) => {
        const newNodes = [];
        classNode.body.body.forEach((item) => {
          const keyName = t.isIdentifier(item.key) ? item.key.name : null;
          if (
            keyName &&
            item.static &&
            (t.isClassMethod(item) || t.isClassProperty(item)) &&
            req.names.has(keyName)
          ) {
            if (t.isClassMethod(item)) {
              const func = t.functionDeclaration(
                t.identifier(keyName),
                item.params,
                item.body,
                item.generator,
                item.async,
              );
              if (item.leadingComments) func.leadingComments = item.leadingComments;
              newNodes.push(t.exportNamedDeclaration(func));
            } else if (t.isClassProperty(item)) {
              const variableDec = t.variableDeclaration('const', [
                t.variableDeclarator(t.identifier(keyName), item.value),
              ]);
              if (item.leadingComments) variableDec.leadingComments = item.leadingComments;
              newNodes.push(t.exportNamedDeclaration(variableDec));
            }
          }
        });
        return newNodes;
      };

      traverse(ast, {
        Program(astPath) {
          const body = astPath.get('body');
          for (const statement of body) {
            let keep = false;

            if (statement.isImportDeclaration()) {
              const source = statement.node.source.value;
              if (requiredImports.has(source)) {
                const neededSpecs = requiredImports.get(source);
                const neededLocalNames = new Set(
                  Array.from(neededSpecs)
                    .map((s) => s.local)
                    .filter(Boolean),
                );

                if (statement.node.specifiers.length > 0) {
                  statement.node.specifiers = statement.node.specifiers.filter((spec) =>
                    neededLocalNames.has(spec.local.name),
                  );
                  if (statement.node.specifiers.length > 0) keep = true;
                }
              }
            } else if (statement.isExportNamedDeclaration()) {
              if (statement.node.source) {
                const source = statement.node.source.value;
                if (requiredImports.has(source)) {
                  const neededSpecs = requiredImports.get(source);
                  const neededExportedNames = new Set(
                    Array.from(neededSpecs)
                      .filter((s) => s.isReExport)
                      .map((s) => s.exportedName),
                  );

                  statement.node.specifiers = statement.node.specifiers.filter((spec) =>
                    neededExportedNames.has(spec.exported.name),
                  );
                  if (statement.node.specifiers.length > 0) keep = true;
                }
              } else {
                const dec = statement.get('declaration');
                if (
                  dec &&
                  dec.isFunctionDeclaration() &&
                  (req.names.has(dec.node.id.name) || localKeepNames.has(dec.node.id.name))
                ) {
                  keep = true;
                } else if (dec && dec.isVariableDeclaration()) {
                  const keepers = dec.node.declarations.filter(
                    (d) =>
                      t.isIdentifier(d.id) &&
                      (req.names.has(d.id.name) || localKeepNames.has(d.id.name)),
                  );
                  if (keepers.length > 0) {
                    dec.node.declarations = keepers;
                    keep = true;
                  }
                } else if (dec && dec.isClassDeclaration()) {
                  if (req.names.has(dec.node.id.name) || localKeepNames.has(dec.node.id.name)) {
                    keep = true;
                  } else {
                    const extractedNodes = extractStaticMethods(dec.node);
                    if (extractedNodes.length > 0) {
                      statement.replaceWithMultiple(extractedNodes);
                      keep = true;
                      continue;
                    }
                  }
                } else if (statement.node.specifiers && statement.node.specifiers.length > 0) {
                  statement.node.specifiers = statement.node.specifiers.filter(
                    (spec) =>
                      req.names.has(spec.exported.name) || localKeepNames.has(spec.local.name),
                  );
                  if (statement.node.specifiers.length > 0) keep = true;
                }
              }
            } else if (statement.isExportAllDeclaration()) {
              const source = statement.node.source.value;
              if (requiredImports.has(source)) {
                const neededSpecs = requiredImports.get(source);
                if (Array.from(neededSpecs).some((s) => s.isExportAll)) keep = true;
              }
            } else if (statement.isExportDefaultDeclaration()) {
              if (req.names.has('default')) {
                keep = true;
              } else if (t.isClassDeclaration(statement.node.declaration)) {
                const extractedNodes = extractStaticMethods(statement.node.declaration);
                if (extractedNodes.length > 0) {
                  statement.replaceWithMultiple(extractedNodes);
                  keep = true;
                  continue;
                }
              }
            } else if (statement.isClassDeclaration()) {
              if (localKeepNames.has(statement.node.id.name)) {
                keep = true;
              } else {
                const extractedNodes = extractStaticMethods(statement.node);
                if (extractedNodes.length > 0) {
                  statement.replaceWithMultiple(extractedNodes);
                  keep = true;
                  continue;
                }
              }
            } else if (
              statement.isFunctionDeclaration() &&
              localKeepNames.has(statement.node.id.name)
            ) {
              keep = true;
            } else if (statement.isVariableDeclaration()) {
              const keepers = statement.node.declarations.filter(
                (d) => t.isIdentifier(d.id) && localKeepNames.has(d.id.name),
              );
              if (keepers.length > 0) {
                statement.node.declarations = keepers;
                keep = true;
              }
            }

            if (!keep) statement.remove();
          }
        },
      });
    }

    // Validate user selections against the resulting exports before writing any files.
    const requested = this.targets.get(filePath);
    if (requested?.size && !ast.program.body.some((node) => t.isExportAllDeclaration(node))) {
      const missing = new Set(requested);
      for (const node of ast.program.body) {
        if (t.isExportDefaultDeclaration(node)) missing.delete('default');
        if (!t.isExportNamedDeclaration(node)) continue;
        if (node.declaration) {
          for (const name of Object.keys(t.getOuterBindingIdentifiers(node.declaration)))
            missing.delete(name);
        }
        for (const spec of node.specifiers)
          missing.delete(spec.exported.name ?? spec.exported.value);
      }
      if (missing.size)
        throw new Error(`Missing exports in ${filePath}: ${[...missing].join(', ')}`);
    }
    return generate(ast).code;
  }

  /** Returns paths relative to the selected version and their generated source. */
  files() {
    return Array.from(this.processedFiles, ([file, data]) => {
      const relative = path.relative(data.versionDir, file);
      if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
        throw new Error(`Module outside the selected version: ${file}`);
      }
      return { path: relative, code: data.code };
    });
  }
}

/**
 * @typedef {Object} ForkOptions
 * @property {string} [outDir] Destination relative to the current working directory.
 * @property {boolean} [write] Save generated files and LICENSE. Defaults to preview.
 */

/**
 * Extract modules and their dependencies from the compiled library.
 * @param {string[]} targets Module paths with optional version and export names.
 * @param {ForkOptions} [options]
 * @returns {Promise<{outDir:string,files:Array<{path:string,code:string}>,written:boolean}>}
 * @since — v1.30.9
 */
export async function fork(targets, { outDir, write = false } = {}) {
  return observe('fork', 'fork', Array.from(arguments), async () => {
    if (!targets.length) throw new Error('At least one module is required.');
    const finalVendorDir = PATHS.getVendorDir(outDir);
    const extractor = new MultiFileExtractor(finalVendorDir);
    for (const rawTarget of targets) {
      let { targetVersion, basePath, functionsToExtract } = parseTarget(rawTarget);
      const resolved = await resolveSourceFile(targetVersion, basePath);

      if (resolved.interceptedFunction !== undefined) {
        if (!resolved.interceptedFunction || functionsToExtract.length)
          throw new Error(`Invalid target: ${rawTarget}`);
        functionsToExtract.push(resolved.interceptedFunction);
      }

      if (!basePath || functionsToExtract.includes(''))
        throw new Error(`Invalid target: ${rawTarget}`);
      const requested = extractor.targets.get(resolved.filePath) ?? new Set();
      for (const name of functionsToExtract) requested.add(name);
      extractor.targets.set(resolved.filePath, requested);
      extractor.requestExtraction(resolved.filePath, functionsToExtract, resolved.versionDir);
    }

    await extractor.processQueue();
    const files = extractor.files();
    if (write === true) {
      for (const file of files) {
        const dest = path.join(finalVendorDir, file.path);
        await mkdir(path.dirname(dest), { recursive: true });
        await writeFile(dest, file.code, 'utf-8');
      }
      await copyLicense(finalVendorDir);
    }
    return { outDir: finalVendorDir, files, written: write === true };
  });
}
export default fork;

/**
 * Main execution function for the CLI tool.
 */
async function runCLI() {
  const argv = process.argv.slice(2);
  const style = createStyle(argv.includes('--no-color') ? false : undefined);
  const args = argv.filter((arg) => arg !== '--no-color');

  const usage = `${style.heading('Usage:')} npx tiny-essentials-fork [--no-color] [--out-dir=path] <target> [target ...]
${style.heading('Targets:')} [v1/]module/path[/name[,name...]] (omit the file extension)
  ${style.cyan('--out-dir=path')}  Write modules and LICENSE here (default: ./vendor/tiny-essentials)
  ${style.cyan('--no-color')}      Disable ANSI colors
  ${style.cyan('-h, --help')}      Show this help without writing files

${style.heading('Examples:')}
  npx tiny-essentials-fork basics/array
  npx tiny-essentials-fork v1/basics/array/multiplyArrayBlocks,diffArrayList
  npx tiny-essentials-fork --out-dir=vendor libs/array/TinyArrayComparator/generateHash`;
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  let customOutDir = null;
  const rawTargets = [];
  for (const arg of args) {
    if (!arg.startsWith('-')) rawTargets.push(arg);
    else if (arg.startsWith('--out-dir=') && !customOutDir && arg.slice(10).trim()) {
      customOutDir = arg.slice(10);
    } else {
      console.error(style.status('error', `Invalid or repeated option: ${style.bold(arg)}`));
      console.error(usage);
      return 1;
    }
  }
  if (!rawTargets.length) {
    console.error(usage);
    return 1;
  }

  try {
    console.log(
      style.status(
        'info',
        `Starting extraction to: ${style.cyan(PATHS.getVendorDir(customOutDir))}\n`,
      ),
    );
    const { files } = await fork(rawTargets, { outDir: customOutDir, write: true });
    for (const file of files)
      console.log(style.status('success', `Created: ${style.cyan(file.path)}`));
    console.log(style.status('success', `Copied: ${style.cyan('LICENSE')}`));
    console.log(`\n${style.heading('Generated modules:')} ${style.bold(String(files.length))}`);
  } catch (error) {
    console.error('\n' + style.status('error', style.bold('Error extracting modules:')));
    console.error(error.message);
    return 1;
  }
  return 0;
}

// TinyFork also runs before dist exists, so keep the Node 20 fallback local.
if (
  import.meta.main ??
  (process.argv[1] &&
    existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
)
  process.exitCode = await observe('fork', 'cli', process.argv.slice(2), runCLI);
