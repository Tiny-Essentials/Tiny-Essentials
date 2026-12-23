import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { isJsonObject } from '../../basics/objChecker.mjs';
import { pathToFileURL } from 'node:url';

/**
 * Checks the script path, including npm's symlinked executables.
 * @param {ImportMeta & {main?: boolean}} meta Metadata of the executable module.
 * @returns {boolean} - Whether the script is the process entry point.
 * @since — v1.30.9
 */
export function isMain(meta) {
  if (meta.main !== undefined) return meta.main;
  // Older Node versions lack import.meta.main. Match the entry even with piped output.
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === meta.url;
  } catch {
    return false;
  }
}

/**
 * Check every applicable working directory policy before the CLI starts.
 * @param {string} command Installed executable name.
 * @returns {boolean} Whether the command may run.
 * @since — v1.30.16
 */
export function canRun(command) {
  try {
    const cwd = realpathSync(process.cwd());
    const files = new Set();
    for (const name of ['tiny-essentials', command]) {
      const key = name.toUpperCase().replaceAll('-', '_') + '_CONFIG';
      const file = process.env[key];
      if (file !== undefined) {
        if (!file.trim()) throw new Error(`Missing path in ${key}`);
        files.add(resolve(file));
      }
      for (let dir = cwd; ; dir = dirname(dir)) {
        const local = resolve(dir, `.${name}.json`);
        if (lstatSync(local, { throwIfNoEntry: false })) files.add(local);
        if (dir === dirname(dir)) break;
      }
    }
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      let config;
      try {
        config = JSON.parse(source);
      } catch {
        throw new Error(`Invalid JSON in ${file}`);
      }
      if (!isJsonObject(config)) throw new Error(`Expected a JSON object in ${file}`);
      const roots = config.allowedCwd;
      if (roots === undefined) continue;
      if (!Array.isArray(roots) || roots.some((root) => typeof root !== 'string' || !root.trim()))
        throw new Error(`Expected allowedCwd to be an array of directory paths in ${file}`);
      const allowed = roots.some((root) => {
        const path = relative(realpathSync(resolve(dirname(file), root)), cwd);
        return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
      });
      if (!allowed) throw new Error(`Working directory ${cwd} denied by allowedCwd in ${file}`);
    }
    return true;
  } catch (error) {
    console.error(`${command}: ${error.message}`);
    process.exitCode = 2;
    return false;
  }
}
