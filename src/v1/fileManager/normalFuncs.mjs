import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  lstatSync,
  rmSync,
  unlinkSync,
  copyFileSync,
  statSync,
  renameSync,
} from 'fs';
import { join, dirname, basename, extname } from 'path';
import { toTitleCase } from '../basics/text.mjs';

/*========================*
 * JSON Operations
 *========================*/

/**
 * Reads and parses a JSON file.
 * Throws an error if the file content is not valid JSON.
 * @param {string} filePath - Path to the target file.
 * @returns {any} - And parses a JSON file.
 * @since — v1.12.0
 */
export function readJsonFile(filePath) {
  if (!existsSync(filePath)) throw new Error(`File not found: ${filePath}`);
  const content = readFileSync(filePath, 'utf-8');
  return JSON.parse(content);
}

/**
 * Saves an object as JSON to a file.
 * Automatically creates the directory if it does not exist.
 * @param {string} filePath - Path to the target file.
 * @param {any} data - Data for `writeJsonFile`.
 * @param {number} [spaces=2] - Spaces used by `writeJsonFile`.
 * @since — v1.12.0
 */
export function writeJsonFile(filePath, data, spaces = 2) {
  const json = JSON.stringify(data, null, spaces);
  writeFileSync(filePath, json, 'utf-8');
}

/*========================*
 * Directory Management
 *========================*/

/**
 * Ensures that the directory exists, creating it recursively if needed.
 * @param {string} dirPath - Path to the target directory.
 * @since — v1.12.0
 */
export function ensureDirectory(dirPath) {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Clears all contents inside a directory but keeps the directory.
 * @param {string} dirPath - Path to the target directory.
 * @since — v1.12.0
 */
export function clearDirectory(dirPath) {
  if (!existsSync(dirPath)) return;
  const files = readdirSync(dirPath);
  for (const file of files) {
    const fullPath = join(dirPath, file);
    const statData = lstatSync(fullPath);
    if (statData.isDirectory()) {
      rmSync(fullPath, { recursive: true, force: true });
    } else {
      unlinkSync(fullPath);
    }
  }
}

/*========================*
 * File Checks
 *========================*/

/**
 * Checks whether a file exists.
 * @param {string} filePath - Path to the target file.
 * @returns {boolean} - Whether a file exists.
 * @since — v1.12.0
 */
export function fileExists(filePath) {
  return existsSync(filePath) && lstatSync(filePath).isFile();
}

/**
 * Checks whether a directory exists.
 * @param {string} dirPath - Path to the target directory.
 * @returns {boolean} - Whether a directory exists.
 * @since — v1.12.0
 */
export function dirExists(dirPath) {
  return existsSync(dirPath) && lstatSync(dirPath).isDirectory();
}

/**
 * Checks whether a directory is empty.
 * @param {string} dirPath - Path to the target directory.
 * @returns {boolean} - Whether a directory is empty.
 * @since — v1.12.0
 */
export function isDirEmpty(dirPath) {
  return readdirSync(dirPath).length === 0;
}

/*========================*
 * File Operations
 *========================*/

/**
 * Copies a file to a destination.
 * @param {string} src - Source path.
 * @param {string} dest - Destination path.
 * @param {number} [mode] - Mode used by `ensureCopyFile`.
 * @since — v1.12.0
 */
export function ensureCopyFile(src, dest, mode) {
  ensureDirectory(dirname(dest));
  copyFileSync(src, dest, mode);
}

/**
 * Deletes a file (If the file exists).
 * @param {string} filePath - Path to the target file.
 * @returns {boolean} - Whether the file was deleted.
 * @since — v1.12.0
 */
export function tryDeleteFile(filePath) {
  if (fileExists(filePath)) {
    unlinkSync(filePath);
    return true;
  }
  return false;
}

/*========================*
 * Text Operations
 *========================*/

/**
 * Writes text to a file (Ensures that the directory exists, creating it recursively if needed).
 * @param {string} filePath - Path to the target file.
 * @param {string} content - Content used by `writeTextFile`.
 * @param {import('fs').WriteFileOptions} [ops='utf-8'] - File access options or encoding.
 * @since — v1.12.0
 */
export function writeTextFile(filePath, content, ops = 'utf-8') {
  const dir = dirname(filePath);
  ensureDirectory(dir);
  writeFileSync(filePath, content, ops);
}

/*========================*
 * Directory Listings
 *========================*/

/**
 * Lists all files and dirs in a directory (optionally recursive).
 * @param {string} dirPath - Path to the target directory.
 * @param {boolean} [recursive=false] - Whether to include nested directories.
 * @returns {{ files: string[]; dirs: string[] }} - Files and directories discovered during traversal.
 * @since — v1.12.0
 */
export function listFiles(dirPath, recursive = false) {
  /** @type {{ files: string[]; dirs: string[] }} */
  const results = { files: [], dirs: [] };
  if (!dirExists(dirPath)) return results;

  const entries = readdirSync(dirPath);
  for (const entry of entries) {
    const fullPath = join(dirPath, entry);
    const statData = lstatSync(fullPath);
    if (statData.isDirectory()) {
      results.dirs.push(fullPath);
      if (recursive) {
        const results2 = listFiles(fullPath, true);
        results.files.push(...results2.files);
        results.dirs.push(...results2.dirs);
      }
    } else {
      results.files.push(fullPath);
    }
  }
  return results;
}

/**
 * Lists all directories in a directory (optionally recursive).
 * @param {string} dirPath - Path to the target directory.
 * @param {boolean} [recursive=false] - Whether to include nested directories.
 * @returns {string[]} - Paths of the discovered directories.
 * @since — v1.12.0
 */
export function listDirs(dirPath, recursive = false) {
  /** @type {string[]} */
  const results = [];
  if (!dirExists(dirPath)) return results;

  const entries = readdirSync(dirPath);
  for (const entry of entries) {
    const fullPath = join(dirPath, entry);
    const statData = lstatSync(fullPath);
    if (statData.isDirectory()) {
      results.push(fullPath);
      if (recursive) {
        results.push(...listDirs(fullPath, true));
      }
    }
  }
  return results;
}

/*========================*
 * File Info
 *========================*/

/**
 * Returns the size of a file in bytes.
 * @param {string} filePath - Path to the target file.
 * @returns {number} - The size of a file in bytes.
 * @since — v1.12.0
 */
export function fileSize(filePath) {
  if (!fileExists(filePath)) return 0;
  const stats = statSync(filePath);
  return stats.size;
}

/**
 * Returns the total size of a directory in bytes.
 * @param {string} dirPath - Path to the target directory.
 * @returns {number} - The total size of a directory in bytes.
 * @since — v1.12.0
 */
export function dirSize(dirPath) {
  let total = 0;
  const files = listFiles(dirPath, true).files;
  for (const file of files) {
    total += fileSize(file);
  }
  return total;
}

/*========================*
 * Backup Utilities
 *========================*/

/**
 * Creates a backup copy of a file with .bak timestamp suffix.
 * @param {string} filePath - Path to the target file.
 * @param {string} [ext='bak'] - Extension used for the backup file.
 * @since — v1.12.0
 */
export function backupFile(filePath, ext = 'bak') {
  if (!fileExists(filePath)) return;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${filePath}.${ext}.${timestamp}`;
  ensureCopyFile(filePath, backupPath);
}

/**
 * Returns the most recent backup file path for a given file.
 * @param {string} filePath - Path to the target file.
 * @param {string} [ext='bak'] - Extension used for the backup file.
 * @returns {string} Full path to the most recent backup
 * @since — v1.12.0
 */
export function getLatestBackupPath(filePath, ext = 'bak') {
  const dir = dirname(filePath);
  const baseName = basename(filePath);
  const backups = readdirSync(dir)
    .filter((name) => name.startsWith(`${baseName}.${ext}.`))
    .sort()
    .reverse();

  if (backups.length === 0) throw new Error(`No backups found for ${filePath}`);

  return join(dir, backups[0]);
}

/**
 * Restores the most recent backup of a file.
 * @param {string} filePath - Path to the target file.
 * @param {string} [ext='bak'] - Extension used for the backup file.
 * @since — v1.12.0
 */
export function restoreLatestBackup(filePath, ext = 'bak') {
  const latestBackup = getLatestBackupPath(filePath, ext);
  ensureCopyFile(latestBackup, filePath);
}

/*========================*
 * Rename Utilities
 *========================*/

/**
 * Renames multiple files in a directory using a rename function.
 * @param {string} dirPath - The target directory.
 * @param {(original: string, index: number) => string} renameFn - Function that returns new filename.
 * @param {string[]} [extensions] - Optional: Only rename files with these extensions.
 *
 * @throws {TypeError} If any argument has an invalid type.
 * @throws {Error} If the directory does not exist or contains invalid files.
 * @since — v1.12.0
 */
export function renameFileBatch(dirPath, renameFn, extensions = []) {
  // Validate types
  if (typeof dirPath !== 'string') throw new TypeError('dirPath must be a string');
  if (typeof renameFn !== 'function') throw new TypeError('renameFn must be a function');
  if (!Array.isArray(extensions)) throw new TypeError('extensions must be an array of strings');
  if (!existsSync(dirPath) || !statSync(dirPath).isDirectory())
    throw new Error(`Directory not found or invalid: ${dirPath}`);
  for (const ext of extensions) {
    if (typeof ext !== 'string' || !ext.startsWith('.'))
      throw new TypeError(`Invalid extension: ${ext}`);
  }

  const files = listFiles(dirPath).files;
  let index = 0;

  for (const file of files) {
    const ext = extname(file);
    if (extensions.length && !extensions.includes(ext)) continue;

    const originalName = basename(file);
    const newName = renameFn(originalName, index++);
    const newPath = join(dirPath, newName);

    if (originalName === newName) continue;

    renameSync(file, newPath);
  }
}

/**
 * Renames files using regex replacement.
 * @param {string} dirPath - Path to the target directory.
 * @param {RegExp} pattern - Regex to match in the filename.
 * @param {string} replacement - Replacement string.
 * @param {string[]} [extensions] - File extensions to include.
 * @since — v1.12.0
 */
export function renameFileRegex(dirPath, pattern, replacement, extensions = []) {
  renameFileBatch(
    dirPath,
    (filename) => {
      const ext = extname(filename);
      const name = basename(filename, ext).replace(pattern, replacement);
      return `${name}${ext}`;
    },
    extensions,
  );
}

/**
 * Adds a prefix or suffix to filenames.
 * @param {string} dirPath - Path to the target directory.
 * @param {{ prefix?: string, suffix?: string }} options - Configuration for `renameFileAddPrefixSuffix`.
 * @param {string[]} [extensions] - File extensions to include.
 * @since — v1.12.0
 */
export function renameFileAddPrefixSuffix(dirPath, { prefix = '', suffix = '' }, extensions = []) {
  renameFileBatch(
    dirPath,
    (filename) => {
      const ext = extname(filename);
      const name = basename(filename, ext);
      return `${prefix}${name}${suffix}${ext}`;
    },
    extensions,
  );
}

/**
 * Normalizes all filenames to lowercase (or uppercase).
 * @param {string} dirPath - Path to the target directory.
 * @param {'lower' | 'upper' | 'title'} mode - Mode used by `renameFileNormalizeCase`.
 * @param {string[]} [extensions] - File extensions to include.
 * @param {boolean} [normalizeExt=false] - Whether to apply case change to file extensions too.
 * @throws {Error} If mode is invalid.
 * @since — v1.12.0
 */
export function renameFileNormalizeCase(
  dirPath,
  mode = 'lower',
  extensions = [],
  normalizeExt = false,
) {
  if (typeof mode !== 'string' || !['lower', 'upper', 'title'].includes(mode))
    throw new Error(`Invalid mode "${mode}". Must be 'lower', 'upper' or 'title'.`);
  renameFileBatch(
    dirPath,
    (filename) => {
      /**
       * Converts the color to the selected mode.
       * @param {string} text - Text for `changeToMode`.
       * @returns {string} - Color expressed in the selected mode.
       */
      const changeToMode = (text) => {
        if (mode === 'lower') return text.toLowerCase();
        else if (mode === 'upper') return text.toUpperCase();
        else if (mode === 'title') return toTitleCase(text);
        else return text;
      };

      const rawExt = extname(filename);
      const ext = normalizeExt ? changeToMode(rawExt) : rawExt;
      const name = changeToMode(basename(filename, rawExt));
      return `${name}${ext}`;
    },
    extensions,
  );
}

/**
 * Pads numbers in filenames (e.g., "img1.jpg" -> "img001.jpg").
 * @param {string} dirPath - Path to the target directory.
 * @param {number} totalDigits - Total digits used by `renameFilePadNumbers`.
 * @param {string[]} [extensions] - File extensions to include.
 * @since — v1.12.0
 */
export function renameFilePadNumbers(dirPath, totalDigits = 3, extensions = []) {
  renameFileBatch(
    dirPath,
    (filename) => {
      return filename.replace(/\d+/, (match) => match.padStart(totalDigits, '0'));
    },
    extensions,
  );
}
