import { realpathSync } from 'node:fs';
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
