/**
 * @file Immutable metadata snapshots returned by {@link TinyFSCore#stat}.
 */

import { FILE_TYPE } from './constants.mjs';

/**
 * @typedef {'file' | 'directory' | 'symbolic-link'} FSEntryKind
 */

/**
 * @typedef {Object} FSStatDescriptor
 * @property {string} name Base name of the entry.
 * @property {FSEntryKind} kind Entry kind.
 * @property {number} size Size in bytes. Ignored for directories.
 * @property {number} mtimeMs Last modification time in milliseconds since the epoch.
 */

/**
 * @typedef {Object} FSDirectoryEntry
 * @property {string} name Base name of the entry.
 * @property {FSEntryKind} kind Entry kind.
 */

/**
 * @typedef {Object} FSMetadata
 * @property {number | null} mode POSIX permission bits, or `null` when unset.
 * @property {number | null} uid Owner user id.
 * @property {number | null} gid Owner group id.
 * @property {number | null} atimeMs Last access time in milliseconds since the epoch.
 * @property {number | null} mtimeMs Last modification time in milliseconds since the epoch.
 * @property {number | null} birthtimeMs Creation time in milliseconds since the epoch.
 */

/**
 * @typedef {Object} StatsOptions
 * @property {string} path Absolute path of the entry.
 * @property {string} name Base name of the entry.
 * @property {FSEntryKind} kind Entry kind.
 * @property {number} size Size in bytes.
 * @property {number} mode POSIX permission bits.
 * @property {number} uid Owner user id.
 * @property {number} gid Owner group id.
 * @property {number} atimeMs Last access time in milliseconds since the epoch.
 * @property {number} mtimeMs Last modification time in milliseconds since the epoch.
 * @property {number} birthtimeMs Creation time in milliseconds since the epoch.
 * @property {number} ino Inode number. `0` when the backend has no inodes.
 */

/**
 * Immutable snapshot of a file system entry, shaped like `node:fs.Stats`.
 * @since — v1.29.0
 */
export class Stats {
  /** @type {StatsOptions} */
  #options;

  /**
   * Creates a new `Stats` instance.
   * @param {StatsOptions} options Snapshot values.
   */
  constructor(options) {
    this.#options = Object.freeze({ ...options });
  }

  /**
   * Reads the path.
   * @returns {string} Absolute path of the entry.
   * @since — v1.29.0
   */
  get path() {
    return this.#options.path;
  }

  /**
   * Reads the name.
   * @returns {string} Base name of the entry.
   * @since — v1.29.0
   */
  get name() {
    return this.#options.name;
  }

  /**
   * Reads the size.
   * @returns {number} Size in bytes, or `0` for directories.
   * @since — v1.29.0
   */
  get size() {
    return this.#options.kind === 'directory' ? 0 : this.#options.size;
  }

  /**
   * Reads the mode.
   * @returns {number} POSIX permission bits.
   * @since — v1.29.0
   */
  get mode() {
    return this.#options.mode;
  }

  /**
   * Reads the owner user ID.
   * @returns {number} Owner user id.
   * @since — v1.29.0
   */
  get uid() {
    return this.#options.uid;
  }

  /**
   * Reads the owner group ID.
   * @returns {number} Owner group id.
   * @since — v1.29.0
   */
  get gid() {
    return this.#options.gid;
  }

  /**
   * Reads the inode number.
   * @returns {number} Inode number, or `0` when unsupported.
   * @since — v1.29.0
   */
  get ino() {
    return this.#options.ino;
  }

  /**
   * Reads the hard link count.
   * @returns {number} Number of hard links. Always `1`.
   * @since — v1.29.0
   */
  get nlink() {
    return 1;
  }

  /**
   * Reads the access time in milliseconds.
   * @returns {number} Last access time in milliseconds since the epoch.
   * @since — v1.29.0
   */
  get atimeMs() {
    return this.#options.atimeMs;
  }

  /**
   * Reads the modification time in milliseconds.
   * @returns {number} Last modification time in milliseconds since the epoch.
   * @since — v1.29.0
   */
  get mtimeMs() {
    return this.#options.mtimeMs;
  }

  /**
   * Reads the creation time in milliseconds.
   * @returns {number} Creation time in milliseconds since the epoch.
   * @since — v1.29.0
   */
  get birthtimeMs() {
    return this.#options.birthtimeMs;
  }

  /**
   * Reads the atime.
   * @returns {Date} Last access time.
   * @since — v1.29.0
   */
  get atime() {
    return new Date(this.#options.atimeMs);
  }

  /**
   * Reads the mtime.
   * @returns {Date} Last modification time.
   * @since — v1.29.0
   */
  get mtime() {
    return new Date(this.#options.mtimeMs);
  }

  /**
   * Reads the ctime.
   * @returns {Date} Change time. Alias of `mtime`.
   * @since — v1.29.0
   */
  get ctime() {
    return new Date(this.#options.mtimeMs);
  }

  /**
   * Reads the birthtime.
   * @returns {Date} Creation time.
   * @since — v1.29.0
   */
  get birthtime() {
    return new Date(this.#options.birthtimeMs);
  }

  /**
   * Checks whether the entry is a file.
   * @returns {boolean} `true` when the entry is a regular file.
   * @since — v1.29.0
   */
  isFile() {
    return this.#options.kind === 'file';
  }

  /**
   * Checks whether the entry is a directory.
   * @returns {boolean} `true` when the entry is a directory.
   * @since — v1.29.0
   */
  isDirectory() {
    return this.#options.kind === 'directory';
  }

  /**
   * Checks whether the entry is a symbolic link.
   * @returns {boolean} `true` when the entry is a symbolic link.
   * @since — v1.29.0
   */
  isSymbolicLink() {
    return this.#options.kind === 'symbolic-link';
  }

  /**
   * Checks whether the entry is a block device.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isBlockDevice() {
    return false;
  }

  /**
   * Checks whether the entry is a character device.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isCharacterDevice() {
    return false;
  }

  /**
   * Checks whether the entry is a fifo.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isFIFO() {
    return false;
  }

  /**
   * Checks whether the entry is a socket.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isSocket() {
    return false;
  }

  /**
   * Reads the mode with type.
   * @returns {number} The `st_mode` field, including the file type bits.
   * @since — v1.29.0
   */
  get modeWithType() {
    const type = this.isDirectory() ? FILE_TYPE.DIRECTORY : FILE_TYPE.FILE;
    return type | this.#options.mode;
  }
}

/**
 * Directory entry returned by `readdir` when `withFileTypes` is `true`.
 * @since — v1.29.0
 */
export class Dirent {
  /** @type {string} */
  #name;

  /** @type {FSEntryKind} */
  #kind;

  /**
   * Creates a new `Dirent` instance.
   * @param {string} name Base name of the entry.
   * @param {FSEntryKind} kind Entry kind.
   * @param {string} [parentPath] Directory containing this entry.
   */
  constructor(name, kind, parentPath = '/') {
    this.parentPath = parentPath;
    this.#name = name;
    this.#kind = kind;
  }

  /**
   * Reads the name.
   * @returns {string} Base name of the entry.
   * @since — v1.29.0
   */
  get name() {
    return this.#name;
  }

  /**
   * Checks whether the entry is a file.
   * @returns {boolean} `true` when the entry is a regular file.
   * @since — v1.29.0
   */
  isFile() {
    return this.#kind === 'file';
  }

  /**
   * Checks whether the entry is a directory.
   * @returns {boolean} `true` when the entry is a directory.
   * @since — v1.29.0
   */
  isDirectory() {
    return this.#kind === 'directory';
  }

  /**
   * Checks whether the entry is a symbolic link.
   * @returns {boolean} `true` when the entry is a symbolic link.
   * @since — v1.29.0
   */
  isSymbolicLink() {
    return this.#kind === 'symbolic-link';
  }

  /**
   * Checks whether the entry is a block device.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isBlockDevice() {
    return false;
  }

  /**
   * Checks whether the entry is a character device.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isCharacterDevice() {
    return false;
  }

  /**
   * Checks whether the entry is a fifo.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isFIFO() {
    return false;
  }

  /**
   * Checks whether the entry is a socket.
   * @returns {boolean} Always `false`.
   * @since — v1.29.0
   */
  isSocket() {
    return false;
  }
}
