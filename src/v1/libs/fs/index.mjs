/**
 * @file Abstract, `node:fs/promises`-compatible file system.
 *
 * The class is a working implementation on its own: permissions, ownership and
 * timestamps are stored in an in-memory side table. Backends extend it and
 * override the `_`-prefixed protected hooks to delegate storage to a real
 * medium.
 *
 * @divergence Every protected hook receives and returns raw values. Encoding,
 * validation and metadata merging happen in the public methods.
 */

import {
  DEFAULT_DIRECTORY_MODE,
  DEFAULT_FILE_MODE,
  DEFAULT_UMASK,
  ROOT_PATH,
  constants,
} from './constants.mjs';
import {
  assertEncoding,
  assertInteger,
  assertMode,
  assertOptionsObject,
  assertPath,
  createFileSystemError,
} from './error.mjs';
import { decodeBytes, toUint8Array } from './encoding.mjs';
import { Dirent, Stats } from './stats.mjs';
import { FileHandle } from './handle.mjs';
import { isValidObj } from '../../basics/objChecker.mjs';
import { resolve, toSegments } from './path.mjs';

/**
 * @typedef {import('./stats.mjs').FSDirectoryEntry} FSDirectoryEntry
 * @typedef {import('./stats.mjs').Stats} StatsModule
 * @typedef {import('./stats.mjs').FSMetadata} FSMetadata
 * @typedef {import('./stats.mjs').FSStatDescriptor} FSStatDescriptor
 */

/**
 * @typedef {Object} FSIdentity
 * @property {number} uid Effective user id.
 * @property {number} gid Effective group id.
 * @property {number[]} groups Supplementary group ids.
 */

/**
 * @typedef {Object} FSOptions
 * @property {string} [cwd] Working directory used to resolve relative paths.
 * @property {number} [umask] Permission mask applied on creation.
 * @property {FSIdentity} [identity] Effective identity used by `access`.
 */

/**
 * @typedef {Object} FSCapabilities
 * @property {boolean} permissions
 * @property {boolean} ownership
 * @property {boolean} symlinks
 * @property {boolean} timestamps
 * @property {boolean} atomicRename
 * @property {boolean} seekableHandles
 */

/**
 * @typedef {Object} TReadFileOptions
 * @property {string | null} [encoding] When omitted or `null`, a `Uint8Array` is returned.
 */

/**
 * @typedef {Object} TWriteFileOptions
 * @property {string | null} [encoding] Encoding used to serialise string input.
 * @property {string} [flag] Open flag, for example wx or a+.
 * @property {boolean} [append] When `true`, the payload is appended.
 * @property {number} [mode] Permission bits applied when the file is created.
 */

/**
 * @typedef {Object} TReaddirOptions
 * @property {boolean} [withFileTypes] When `true`, resolves to `Dirent[]`.
 * @property {boolean} [recursive] When `true`, walks sub-directories depth-first.
 */

/**
 * @typedef {Object} TMkdirOptions
 * @property {boolean} [recursive] When `true`, missing parents are created.
 * @property {number} [mode] Permission bits applied to the new directory.
 */

/**
 * @typedef {Object} TRmOptions
 * @property {boolean} [recursive] When `true`, removes directories and their contents.
 * @property {boolean} [force] When `true`, a missing path is not an error.
 */

/**
 * @typedef {Object} TStatOptions
 * @property {boolean} [throwIfNoEntry] When `false`, resolves to `undefined` instead of throwing.
 */

/**
 * @typedef {Object} TCopyFileOptions
 * @property {number} [mode] Bitmask of `constants.COPYFILE_*` flags.
 */

/**
 * Creates the initial filesystem metadata.
 * @type {() => FSMetadata} - Type of the `createDefaultMetadata` function.
 */
const createDefaultMetadata = () => ({
  mode: null,
  uid: null,
  gid: null,
  atimeMs: null,
  mtimeMs: null,
  birthtimeMs: null,
});

/**
 * Abstract, `node:fs/promises`-compatible file system.
 * @beta
 * @since — v1.29.0
 */
class TinyFSCore {
  /** @type {Map<string, FSMetadata>} */
  #metadata = new Map();

  /** @type {string} */
  #cwd;

  /** @type {number} */
  #umask;

  /** @type {FSIdentity} */
  #identity;

  /**
   * Creates a new `TinyFSCore` instance.
   * @param {FSOptions} [options] Construction options.
   */
  constructor(options = {}) {
    const {
      cwd = ROOT_PATH,
      umask = DEFAULT_UMASK,
      identity,
    } = /** @type {FSOptions} */ (assertOptionsObject(options, 'constructor'));
    this.#cwd = typeof cwd === 'string' ? cwd : ROOT_PATH;
    this.#umask = typeof umask === 'number' ? umask : DEFAULT_UMASK;
    this.#identity = {
      uid: identity?.uid ?? 0,
      gid: identity?.gid ?? 0,
      groups: identity?.groups ?? [],
    };
  }

  /**
   * Reads the capabilities.
   * @returns {FSCapabilities} The capabilities advertised by the backend.
   * @since — v1.29.0
   */
  static get capabilities() {
    return Object.freeze({
      permissions: false,
      ownership: false,
      symlinks: false,
      timestamps: false,
      atomicRename: false,
      seekableHandles: false,
    });
  }

  /**
   * Reads the working directory.
   * @returns {string} Working directory used to resolve relative paths.
   * @since — v1.29.0
   */
  get cwd() {
    return this.#cwd;
  }

  /**
   * Reads the file creation mask.
   * @returns {number} Permission mask applied on creation.
   * @since — v1.29.0
   */
  get umask() {
    return this.#umask;
  }

  /**
   * Reads the identity.
   * @returns {FSIdentity} Effective identity used by `access`.
   * @since — v1.29.0
   */
  get identity() {
    return this.#identity;
  }

  /* ------------------------------------------------------------------ */
  /* Protected hooks — override in backends                             */
  /* ------------------------------------------------------------------ */

  /**
   * Reads the contents of the file.
   * @protected
   * @param {string} targetPath Absolute path of the file.
   * @returns {Promise<Uint8Array>} The raw file contents.
   * @since — v1.29.0
   */
  async _readFile(targetPath) {
    throw this.#unsupported('readFile', targetPath);
  }

  /**
   * Writes data to the file.
   * @protected
   * @param {string} targetPath Absolute path of the file.
   * @param {Uint8Array} bytes Payload to persist.
   * @param {TWriteFileOptions} options Write options.
   * @returns {Promise<void>} Resolves once the payload is committed.
   * @since — v1.29.0
   */
  async _writeFile(targetPath, bytes, options) {
    throw this.#unsupported('writeFile', targetPath);
  }

  /**
   * Lists the entries in the requested directory.
   * @protected
   * @param {string} targetPath Absolute path of the directory.
   * @returns {Promise<FSDirectoryEntry[]>} The directory entries.
   * @since — v1.29.0
   */
  async _readdir(targetPath) {
    throw this.#unsupported('readdir', targetPath);
  }

  /**
   * Creates the requested directory.
   * @protected
   * @param {string} targetPath Absolute path of the directory.
   * @param {TMkdirOptions} options Creation options.
   * @returns {Promise<void>} Resolves once the directory exists.
   * @since — v1.29.0
   */
  async _mkdir(targetPath, options) {
    throw this.#unsupported('mkdir', targetPath);
  }

  /**
   * Removes the entry at the requested path.
   * @protected
   * @param {string} targetPath Absolute path of the entry.
   * @param {TRmOptions} options Removal options.
   * @returns {Promise<void>} Resolves once the entry is gone.
   * @since — v1.29.0
   */
  async _rm(targetPath, options) {
    throw this.#unsupported('rm', targetPath);
  }

  /**
   * Retrieves metadata for the requested path.
   * @protected
   * @param {string} targetPath Absolute path of the entry.
   * @returns {Promise<FSStatDescriptor | undefined>} The raw descriptor, or `undefined`.
   * @since — v1.29.0
   */
  async _stat(targetPath) {
    throw this.#unsupported('stat', targetPath);
  }

  /**
   * Moves an entry to its new path.
   * @protected
   * @param {string} oldPath Current absolute path.
   * @param {string} newPath Target absolute path.
   * @returns {Promise<void>} Resolves once the move is complete.
   * @since — v1.29.0
   */
  async _rename(oldPath, newPath) {
    throw this.#unsupported('rename', oldPath);
  }

  /**
   * Copies file contents to the destination.
   * @protected
   * @param {string} sourcePath Absolute path of the source file.
   * @param {string} destinationPath Absolute path of the destination file.
   * @param {number} mode Bitmask of `constants.COPYFILE_*` flags.
   * @returns {Promise<void>} Resolves once the copy is complete.
   * @since — v1.29.0
   */
  async _copyFile(sourcePath, destinationPath, mode) {
    throw this.#unsupported('copyFile', sourcePath);
  }

  /**
   * Loads the stored filesystem metadata.
   * @protected
   * @param {string} targetPath Absolute path of the entry.
   * @returns {Promise<FSMetadata>} The stored metadata.
   * @since — v1.29.0
   */
  async _readMetadata(targetPath) {
    return this.#metadata.get(targetPath) ?? createDefaultMetadata();
  }

  /**
   * Persists the updated filesystem metadata.
   * @protected
   * @param {string} targetPath Absolute path of the entry.
   * @param {FSMetadata} metadata Metadata to persist.
   * @returns {Promise<void>} Resolves once the metadata is committed.
   * @since — v1.29.0
   */
  async _writeMetadata(targetPath, metadata) {
    this.#metadata.set(targetPath, metadata);
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Reads the entire contents of a file.
   *
   * @param {string} path Absolute path of the file.
   * @param {TReadFileOptions|string} [options] Read options.
   * @returns {Promise<string | Uint8Array>} The file contents.
   * @since — v1.29.0
   */
  async readFile(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { encoding } = assertOptionsObject(
      isValidObj(options) ? options : { encoding: options },
      'readFile',
    );
    const resolvedEncoding = assertEncoding(encoding, 'readFile');
    if (targetPath === '/') throw createFileSystemError('EISDIR', 'read', targetPath);
    const bytes = await this._readFile(targetPath);
    return decodeBytes(bytes, resolvedEncoding);
  }

  /**
   * Writes data to a file, replacing it when it already exists.
   *
   * @param {string} path Absolute path of the file.
   * @param {string | Uint8Array | ArrayBuffer} data Payload to persist.
   * @param {TWriteFileOptions|string} [options] Write options.
   * @returns {Promise<void>} Resolves once the payload is committed.
   * @since — v1.29.0
   */
  async writeFile(path, data, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { encoding, append, mode, flag } = assertOptionsObject(
      isValidObj(options) ? options : { encoding: options },
      'writeFile',
    );
    const resolvedEncoding = assertEncoding(encoding, 'writeFile');
    const payload = toUint8Array(data, resolvedEncoding);
    if (flag !== undefined) {
      const handle = await this.open(
        path,
        /** @type {string} */ (flag),
        mode === undefined ? DEFAULT_FILE_MODE : assertMode(mode, 'mode'),
      );
      try {
        await handle.writeFile(payload);
      } finally {
        await handle.close();
      }
      return;
    }
    const existing = await this.__stat(path, { throwIfNoEntry: false });
    if (path.endsWith('/') || existing?.isDirectory())
      throw createFileSystemError('EISDIR', 'open', targetPath);
    await this._writeFile(targetPath, payload, {
      append: append === true,
      mode: typeof mode === 'number' ? mode : undefined,
    });
    if (existing) {
      await this._writeMetadata(targetPath, {
        ...(await this._readMetadata(targetPath)),
        mtimeMs: Date.now(),
      });
    } else {
      const resolvedMode = typeof mode === 'number' ? mode : DEFAULT_FILE_MODE;
      await this._writeMetadata(targetPath, {
        ...createDefaultMetadata(),
        mode: resolvedMode & ~this.#umask,
        uid: this.#identity.uid,
        gid: this.#identity.gid,
        birthtimeMs: Date.now(),
        mtimeMs: Date.now(),
        atimeMs: Date.now(),
      });
    }
  }

  /**
   * Appends data to a file, creating it when missing.
   *
   * @param {string} path Absolute path of the file.
   * @param {string | Uint8Array | ArrayBuffer} data Payload to append.
   * @param {TWriteFileOptions|string} [options] Write options.
   * @returns {Promise<void>} Resolves once the payload is committed.
   * @since — v1.29.0
   */
  async appendFile(path, data, options = {}) {
    const validated = assertOptionsObject(
      isValidObj(options) ? options : { encoding: options },
      'appendFile',
    );
    return this.writeFile(path, data, { ...validated, append: true });
  }

  /**
   * Reads the contents of a directory.
   *
   * @param {string} path Absolute path of the directory.
   * @param {TReaddirOptions} [options] Read options.
   * @returns {Promise<Array<string | Dirent>>} The entry names, or `Dirent` objects.
   * @since — v1.29.0
   */
  async readdir(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { withFileTypes, recursive } = assertOptionsObject(options, 'readdir');
    const entries = await this._readdir(targetPath);
    /** @type {Array<string | Dirent>} */
    const output = [];
    for (const entry of entries) {
      output.push(
        withFileTypes === true ? new Dirent(entry.name, entry.kind, targetPath) : entry.name,
      );
      if (recursive === true && entry.kind === 'directory') {
        const nestedPath = `${targetPath.replace(/\/$/, '')}/${entry.name}`;
        const nested = await this.readdir(nestedPath, options);
        for (const nestedEntry of nested) {
          output.push(
            typeof nestedEntry === 'string' ? `${entry.name}/${nestedEntry}` : nestedEntry,
          );
        }
      }
    }
    return output;
  }

  /**
   * Creates a directory.
   *
   * @param {string} path Absolute path of the directory.
   * @param {TMkdirOptions} [options] Creation options.
   * @returns {Promise<string | undefined>} The first directory created in recursive mode, if any.
   * @since — v1.29.0
   */
  async mkdir(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { recursive, mode } = assertOptionsObject(options, 'mkdir');
    let first = targetPath;
    if (recursive === true) {
      const existing = await this.__stat(targetPath, { throwIfNoEntry: false });
      if (existing?.isDirectory()) return;
      if (existing) throw createFileSystemError('EEXIST', 'mkdir', targetPath);
      while (first !== '/' && !(await this.exists(resolve(first, '..'))))
        first = resolve(first, '..');
    }
    await this._mkdir(targetPath, { recursive: recursive === true });
    const resolvedMode = typeof mode === 'number' ? mode : DEFAULT_DIRECTORY_MODE;
    await this._writeMetadata(targetPath, {
      ...createDefaultMetadata(),
      mode: resolvedMode & ~this.#umask,
      uid: this.#identity.uid,
      gid: this.#identity.gid,
      birthtimeMs: Date.now(),
      mtimeMs: Date.now(),
      atimeMs: Date.now(),
    });
    return recursive === true ? first : undefined;
  }

  /**
   * Removes a file or, when `recursive` is `true`, a directory tree.
   *
   * @param {string} path Absolute path of the entry.
   * @param {TRmOptions} [options] Removal options.
   * @returns {Promise<void>} Resolves once the entry is gone.
   * @since — v1.29.0
   */
  async rm(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { recursive, force } = assertOptionsObject(options, 'rm');
    // Never delete a parent selected by a terminal dot component.
    if (/\/\.{1,2}\/*$/.test(path)) throw createFileSystemError('EINVAL', 'rm', path);
    const entry = await this.__stat(path, { throwIfNoEntry: false });
    if (!entry && force === true) return;
    if (entry?.isDirectory() && recursive !== true)
      throw createFileSystemError('ERR_FS_EISDIR', 'rm', targetPath);
    await this._rm(targetPath, { recursive: recursive === true, force: force === true });
    for (const key of this.#metadata.keys())
      if (key === targetPath || key.startsWith(targetPath + '/')) this.#metadata.delete(key);
  }

  /**
   * Removes a file.
   *
   * @param {string} path Absolute path of the file.
   * @returns {Promise<void>} Resolves once the file is gone.
   * @since — v1.29.0
   */
  async unlink(path) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const stats = await this.__stat(path);
    if (stats?.isDirectory()) {
      throw createFileSystemError('EISDIR', 'unlink', targetPath);
    }
    await this.rm(targetPath, { force: false });
  }

  /**
   * Removes a directory.
   *
   * @param {string} path Absolute path of the directory.
   * @param {TRmOptions} [options] Removal options.
   * @returns {Promise<void>} Resolves once the directory is gone.
   * @since — v1.29.0
   */
  async rmdir(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { recursive } = assertOptionsObject(options, 'rmdir');
    if (/\/\.{1,2}\/*$/.test(path)) throw createFileSystemError('EINVAL', 'rmdir', path);
    if (!(await this.stat(targetPath)).isDirectory())
      throw createFileSystemError('ENOTDIR', 'rmdir', targetPath);
    if (recursive === true) return this.rm(targetPath, { recursive: true });
    await this._rm(targetPath, { recursive: false });
    this.#metadata.delete(targetPath);
  }

  /**
   * Renames or moves a file or directory.
   *
   * @param {string} oldPath Current absolute path.
   * @param {string} newPath Target absolute path.
   * @returns {Promise<void>} Resolves once the move is complete.
   * @since — v1.29.0
   */
  async rename(oldPath, newPath) {
    const sourcePath = resolve(this.#cwd, assertPath(oldPath, 'oldPath'));
    const destinationPath = resolve(this.#cwd, assertPath(newPath, 'newPath'));
    const source = await this.stat(oldPath);
    if ([oldPath, newPath].some((value) => /\/\.{1,2}\/*$/.test(value)))
      throw createFileSystemError('EBUSY', 'rename', oldPath);
    if (!source.isDirectory() && newPath.endsWith('/'))
      throw createFileSystemError('ENOTDIR', 'rename', newPath);
    if (sourcePath === destinationPath) return;
    if (sourcePath === '/' || destinationPath === '/')
      throw createFileSystemError('EBUSY', 'rename', sourcePath);
    if (source.isDirectory() && destinationPath.startsWith(sourcePath + '/'))
      throw createFileSystemError('EINVAL', 'rename', sourcePath);
    const dest = await this.__stat(newPath, { throwIfNoEntry: false });
    if (dest && dest.isDirectory() !== source.isDirectory())
      throw createFileSystemError(
        source.isDirectory() ? 'ENOTDIR' : 'EISDIR',
        'rename',
        destinationPath,
      );
    if (dest?.isDirectory() && (await this._readdir(destinationPath)).length)
      throw createFileSystemError('ENOTEMPTY', 'rename', destinationPath);
    await this._rename(sourcePath, destinationPath);
    for (const [key, value] of this.#metadata) {
      if (key.startsWith(sourcePath + '/')) {
        this.#metadata.set(destinationPath + key.slice(sourcePath.length), value);
        this.#metadata.delete(key);
      }
    }
    const metadata = await this._readMetadata(sourcePath);
    await this._writeMetadata(destinationPath, metadata);
    this.#metadata.delete(sourcePath);
  }

  /**
   * Copies a file.
   *
   * @param {string} sourcePath Absolute path of the source file.
   * @param {string} destinationPath Absolute path of the destination file.
   * @param {number | TCopyFileOptions} [mode] Bitmask of `constants.COPYFILE_*` flags.
   * @returns {Promise<void>} Resolves once the copy is complete.
   * @since — v1.29.0
   */
  async copyFile(sourcePath, destinationPath, mode = 0) {
    const source = resolve(this.#cwd, assertPath(sourcePath, 'sourcePath'));
    const destination = resolve(this.#cwd, assertPath(destinationPath, 'destinationPath'));
    const flags = typeof mode === 'number' ? mode : (mode.mode ?? 0);
    if (!Number.isInteger(flags) || flags < 0 || flags > 7)
      throw createFileSystemError('EINVAL', 'copyfile', source);
    if ((await this.stat(sourcePath)).isDirectory() || destinationPath.endsWith('/'))
      throw createFileSystemError('EISDIR', 'copyfile', source);
    if ((await this.__stat(destination, { throwIfNoEntry: false }))?.isDirectory())
      throw createFileSystemError('EISDIR', 'copyfile', destination);
    if (flags & constants.COPYFILE_EXCL && (await this.exists(destination)))
      throw createFileSystemError('EEXIST', 'copyfile', destination);
    if (source === destination) return;
    if (flags & constants.COPYFILE_FICLONE_FORCE)
      throw createFileSystemError('ENOTSUP', 'copyfile', destination);
    await this._copyFile(source, destination, flags);
    const metadata = await this._readMetadata(source);
    await this._writeMetadata(destination, metadata);
  }

  /**
   * Retrieves metadata about a file or directory.
   *
   * @param {string} path Absolute path of the entry.
   * @param {TStatOptions} [options] Stat options.
   * @returns {Promise<Stats | undefined>} The metadata snapshot.
   * @since — v1.29.0
   */
  async __stat(path, options = {}) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const { throwIfNoEntry } = assertOptionsObject(options, 'stat');
    let descriptor;
    try {
      descriptor = await this._stat(targetPath);
    } catch (error) {
      if (/** @type {import('./error.mjs').FileSystemError} */ (error).code !== 'ENOENT')
        throw error;
    }
    if (descriptor === undefined) {
      if (throwIfNoEntry === false) {
        return undefined;
      }
      throw createFileSystemError('ENOENT', 'stat', targetPath);
    }
    if (/\/(?:\.)?$/.test(path) && descriptor.kind !== 'directory')
      throw createFileSystemError('ENOTDIR', 'stat', path);
    const metadata = await this._readMetadata(targetPath);
    const defaultMode =
      descriptor.kind === 'directory' ? DEFAULT_DIRECTORY_MODE : DEFAULT_FILE_MODE;
    return new Stats({
      path: targetPath,
      name: descriptor.name,
      kind: descriptor.kind,
      size: descriptor.size,
      mode: metadata.mode ?? defaultMode,
      uid: metadata.uid ?? 0,
      gid: metadata.gid ?? 0,
      atimeMs: metadata.atimeMs ?? descriptor.mtimeMs,
      mtimeMs: metadata.mtimeMs ?? descriptor.mtimeMs,
      birthtimeMs: metadata.birthtimeMs ?? descriptor.mtimeMs,
      ino: 0,
    });
  }

  /**
   * @overload
   * @param {string} path Path of the entry.
   * @param {{throwIfNoEntry?:true}} [options] Require an existing entry.
   * @returns {Promise<Stats>} The metadata snapshot.
   */
  /**
   * @overload
   * @param {string} path Path of the entry.
   * @param {TStatOptions} options Stat options.
   * @returns {Promise<Stats | undefined>} The optional metadata snapshot.
   */
  /**
   * Retrieves metadata about a file or directory.
   *
   * @param {string} path Absolute path of the entry.
   * @param {TStatOptions} [options] Stat options.
   * @returns {Promise<Stats | undefined>} The snapshot, or undefined for a missing optional entry.
   * @since — v1.29.0
   */
  async stat(path, options = {}) {
    return this.__stat(path, options);
  }

  /**
   * Alias of `stat`. The base class has no symbolic links.
   *
   * @param {string} path Absolute path of the entry.
   * @param {TStatOptions} [options] Stat options.
   * @returns {Promise<Stats | undefined>} The metadata snapshot.
   * @since — v1.29.0
   */
  async lstat(path, options = {}) {
    return this.stat(path, options);
  }

  /**
   * Checks whether a path is reachable.
   *
   * @param {string} path Absolute path of the entry.
   * @param {number} [mode] Bitmask of `constants.F_OK`, `R_OK`, `W_OK` and `X_OK`.
   * @returns {Promise<void>} Resolves when the path is reachable.
   * @throws {Error} With `code: 'EACCES'` when the permission is missing.
   * @since — v1.29.0
   */
  async access(path, mode = constants.F_OK) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    if (typeof mode !== 'number' || !Number.isInteger(mode)) {
      throw new TypeError('The "mode" argument must be an integer');
    }
    const stats = await this.__stat(targetPath);
    if (mode === constants.F_OK) {
      return;
    }
    if (!stats) throw createFileSystemError('ENOENT', 'access', targetPath);
    const shift = this.#resolvePermissionShift(stats.uid, stats.gid);
    const granted = (stats.mode >> shift) & 0o7;
    if (mode & constants.R_OK && !(granted & 0o4)) {
      throw createFileSystemError('EACCES', 'access', targetPath);
    }
    if (mode & constants.W_OK && !(granted & 0o2)) {
      throw createFileSystemError('EACCES', 'access', targetPath);
    }
    if (mode & constants.X_OK && !(granted & 0o1)) {
      throw createFileSystemError('EACCES', 'access', targetPath);
    }
  }

  /**
   * Changes the permission bits of an entry.
   *
   * @param {string} path Absolute path of the entry.
   * @param {number} mode New permission bits.
   * @returns {Promise<void>} Resolves once the mode is committed.
   * @since — v1.29.0
   */
  async chmod(path, mode) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const resolvedMode = assertMode(mode, 'mode');
    await this.__stat(targetPath);
    const metadata = await this._readMetadata(targetPath);
    await this._writeMetadata(targetPath, { ...metadata, mode: resolvedMode });
  }

  /**
   * Changes the owner of an entry.
   *
   * @param {string} path Absolute path of the entry.
   * @param {number} uid New owner user id.
   * @param {number} [gid] New owner group id. Defaults to `uid`.
   * @returns {Promise<void>} Resolves once the ownership is committed.
   * @since — v1.29.0
   */
  async chown(path, uid, gid) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const resolvedUid = assertInteger(uid, 'uid');
    const resolvedGid = gid === undefined ? resolvedUid : assertInteger(gid, 'gid');
    await this.__stat(targetPath);
    const metadata = await this._readMetadata(targetPath);
    await this._writeMetadata(targetPath, { ...metadata, uid: resolvedUid, gid: resolvedGid });
  }

  /**
   * Updates the access and modification times of an entry.
   *
   * @param {string} path Absolute path of the entry.
   * @param {number} atimeMs New access time in milliseconds since the epoch.
   * @param {number} [mtimeMs] New modification time. Defaults to `atimeMs`.
   * @returns {Promise<void>} Resolves once the timestamps are committed.
   * @since — v1.29.0
   */
  async utimes(path, atimeMs, mtimeMs) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const resolvedAtime = assertInteger(atimeMs, 'atimeMs');
    const resolvedMtime = mtimeMs === undefined ? resolvedAtime : assertInteger(mtimeMs, 'mtimeMs');
    await this.__stat(targetPath);
    const metadata = await this._readMetadata(targetPath);
    await this._writeMetadata(targetPath, {
      ...metadata,
      atimeMs: resolvedAtime,
      mtimeMs: resolvedMtime,
    });
  }

  /**
   * Truncates a file to the given length.
   *
   * @param {string} path Absolute path of the file.
   * @param {number} [length] Target length in bytes.
   * @returns {Promise<void>} Resolves once the file is truncated.
   * @since — v1.29.0
   */
  async truncate(path, length = 0) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    const resolvedLength = assertInteger(
      Number.isInteger(length) && length < 0 ? 0 : length,
      'length',
    );
    const current = await this.readFile(targetPath);
    const bytes = /** @type {Uint8Array} */ (current);
    const merged = new Uint8Array(resolvedLength);
    merged.set(bytes.subarray(0, resolvedLength));
    await this.writeFile(targetPath, merged);
  }

  /**
   * Resolves the canonical absolute path.
   *
   * @param {string} path Absolute path of the entry.
   * @returns {Promise<string>} The normalised absolute path.
   * @since — v1.29.0
   */
  async realpath(path) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    await this.__stat(targetPath);
    return `/${toSegments(targetPath).join('/')}`;
  }

  /**
   * Opens a file and returns a handle.
   *
   * @param {string} path Absolute path of the file.
   * @param {string} [flags] Access mode, e.g. `'r'`, `'w'`, `'a'`.
   * @param {number} [mode] Permission bits for new files.
   * @returns {Promise<FileHandle>} The opened handle.
   * @since — v1.29.0
   */
  async open(path, flags = 'r', mode = DEFAULT_FILE_MODE) {
    const targetPath = resolve(this.#cwd, assertPath(path, 'path'));
    if (typeof flags !== 'string') {
      throw new TypeError('The "flags" argument must be of type string');
    }
    if (!/^(?:r[s]?|sr|[wa]x?|x[wa]|as|sa)\+?$/.test(flags))
      throw Object.assign(new TypeError('Invalid file open flag'), {
        code: 'ERR_INVALID_ARG_VALUE',
      });
    const entry = await this.__stat(path, { throwIfNoEntry: false });
    if (entry && flags.includes('x')) throw createFileSystemError('EEXIST', 'open', targetPath);
    if (entry?.isDirectory() && (flags.includes('w') || flags.includes('a') || flags.includes('+')))
      throw createFileSystemError('EISDIR', 'open', targetPath);
    if (flags.includes('w') || (!entry && flags.includes('a')))
      await this.writeFile(path, new Uint8Array(), { mode: assertMode(mode, 'mode') });
    else if (!entry) throw createFileSystemError('ENOENT', 'open', targetPath);
    return new FileHandle(this, targetPath, flags);
  }

  /**
   * Reports whether a path exists.
   *
   * @param {string} path Absolute path of the entry.
   * @returns {Promise<boolean>} `true` when the entry exists.
   * @since — v1.29.0
   */
  async exists(path) {
    const stats = await this.__stat(path, { throwIfNoEntry: false });
    return stats !== undefined;
  }

  /**
   * Reports that the backend cannot perform the requested operation.
   * @param {string} syscall Name of the unsupported operation.
   * @param {string} targetPath Path the operation was applied to.
   * @returns {Error} The error to throw.
   * @since — v1.29.0
   */
  #unsupported(syscall, targetPath) {
    return createFileSystemError(
      'ENOSYS',
      syscall,
      targetPath,
      `${syscall}() is not implemented by ${this.constructor.name}`,
    );
  }

  /**
   * Selects the permission bits for the current identity.
   * @param {number} uid Owner user id of the entry.
   * @param {number} gid Owner group id of the entry.
   * @returns {number} Bit shift applied to the permission triad.
   * @since — v1.29.0
   */
  #resolvePermissionShift(uid, gid) {
    if (uid === this.#identity.uid) {
      return 6;
    }
    if (gid === this.#identity.gid || this.#identity.groups.includes(gid)) {
      return 3;
    }
    return 0;
  }
}

export default TinyFSCore;
