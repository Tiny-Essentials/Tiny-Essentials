/**
 * @file Thin facade returned by {@link TinyFSCore#open}.
 */

import { createFileSystemError } from './error.mjs';

/**
 * Handle returned by `open()`, shaped like `node:fs/promises.FileHandle`.
 *
 * The handle is a facade over the originating {@link TinyFSCore} instance.
 * Every method delegates back to the file system, so no file descriptor is
 * actually held open.
 * @since — v1.29.0
 */
export class FileHandle {
  /** @type {import('./index.mjs').default} */
  #fs;

  /** @type {string} */
  #path;

  /** @type {string} */
  #flags;

  /** @type {boolean} */
  #closed;

  /**
   * Creates a new `FileHandle` instance.
   * @param {import('./index.mjs').default} fs Originating file system.
   * @param {string} path Absolute path of the opened file.
   * @param {string} flags Access mode the handle was opened with.
   */
  constructor(fs, path, flags) {
    this.#fs = fs;
    this.#path = path;
    this.#flags = flags;
    this.#closed = false;
  }

  /**
   * Reads the path.
   * @returns {string} Absolute path of the opened file.
   * @since — v1.29.0
   */
  get path() {
    return this.#path;
  }

  /**
   * Reads the flags.
   * @returns {string} Access mode the handle was opened with.
   * @since — v1.29.0
   */
  get flags() {
    return this.#flags;
  }

  /**
   * Reads the closed.
   * @returns {boolean} `true` once `close()` has been awaited.
   * @since — v1.29.0
   */
  get closed() {
    return this.#closed;
  }

  /**
   * Reads the contents of the file.
   * @param {import('./index.mjs').TReadFileOptions} [options] Read options.
   * @returns {Promise<string | Uint8Array>} The file contents.
   * @since — v1.29.0
   */
  async readFile(options) {
    this.#assertOpen();
    return this.#fs.readFile(this.#path, options);
  }

  /**
   * Writes data to the file.
   * @param {string | Uint8Array | ArrayBuffer} data Payload to persist.
   * @param {import('./index.mjs').TWriteFileOptions} [options] Write options.
   * @returns {Promise<void>} Resolves once the payload is committed.
   * @since — v1.29.0
   */
  async writeFile(data, options) {
    this.#assertOpen();
    return this.#fs.writeFile(this.#path, data, options);
  }

  /**
   * Adds data to the end of the file.
   * @param {string | Uint8Array | ArrayBuffer} data Payload to append.
   * @param {import('./index.mjs').TWriteFileOptions} [options] Write options.
   * @returns {Promise<void>} Resolves once the payload is committed.
   * @since — v1.29.0
   */
  async appendFile(data, options) {
    this.#assertOpen();
    return this.#fs.appendFile(this.#path, data, options);
  }

  /**
   * Retrieves metadata for the requested path.
   * @returns {Promise<import('./stats.mjs').Stats>} A fresh snapshot of the file metadata.
   * @since — v1.29.0
   */
  async stat() {
    this.#assertOpen();
    return this.#fs.stat(this.#path);
  }

  /**
   * Shortens the text to fit the display limit.
   * @param {number} [length] Target length in bytes.
   * @returns {Promise<void>} Resolves once the file is truncated.
   * @since — v1.29.0
   */
  async truncate(length) {
    this.#assertOpen();
    return this.#fs.truncate(this.#path, length);
  }

  /**
   * Closes the file handle.
   * @returns {Promise<void>} Resolves once the handle is released.
   * @since — v1.29.0
   */
  async close() {
    this.#closed = true;
  }

  /**
   * Rejects operations on a closed file handle.
   * @returns {void} - No return value.
   * @throws {Error} When the handle has already been closed.
   * @since — v1.29.0
   */
  #assertOpen() {
    if (this.#closed) {
      throw createFileSystemError('EBADF', 'read', this.#path, 'file handle is closed');
    }
  }
}
