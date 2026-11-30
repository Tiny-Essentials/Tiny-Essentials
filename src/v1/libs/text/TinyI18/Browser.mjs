import { join } from '../../fs/path.mjs';
import { readFile } from './browser-utils.mjs';
import TinyI18 from './index.mjs';

/**
 * @typedef {import('./index.mjs').TinyI18Options} TinyI18Options
 */

/**
 * TinyI18 — Professional and flexible i18n manager with dual mode (local/file),
 * regex-based keys, and function-based entries for advanced rendering (incl. HTML).
 *
 * - Mode "local": in-memory resources.
 * - Keeps only default + selected locale in memory.
 * - Selected locale overrides default; fallback resolves to default.
 * - Supports string entries, regex pattern entries, and function-backed entries.
 * - Safe: no dynamic code eval from files; functions in file mode are referenced by name ("$fn").
 * @since — v1.29.0
 */
class TinyI18Browser extends TinyI18 {
  /**
   * Creates a new TinyI18 instance for managing localized strings and patterns.
   *
   * Supports two modes:
   * - "local": loads translations directly from provided objects.
   * - "file": loads translations from JSON files on demand.
   *
   * Ensures the default locale is always initialized. In "file" mode, `basePath` is required.
   *
   * @param {TinyI18Options} options - Configuration options for the instance.
   */
  constructor(options) {
    super(options);
  }
}

/**
 * Triggers a file download in the browser.
 *
 * @param {string} path - The file name (or path) used for the downloaded file.
 * @param {string} data - The file contents.
 * @returns {Promise<void>} A promise that resolves once the download has been triggered.
 */
const writeFile = async (path, data) => {
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = path.split('/').pop() || 'download.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

/** @type {(...paths: string[]) => string} */
TinyI18Browser._join = join;
/** @type {false} */
TinyI18Browser._existsSync = false;
/** @type {(path: string, options?: string) => Promise<string>} */
TinyI18Browser._readFile = readFile;
/** @type {(path: string, data: string, options?: string) => Promise<void>} */
TinyI18Browser._writeFile = writeFile;

export default TinyI18Browser;
