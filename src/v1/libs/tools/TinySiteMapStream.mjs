import { Transform } from 'node:stream';
import TinySiteMap from './TinySiteMap.mjs';

/**
 * @typedef {import('./TinySiteMap.mjs').SitemapEntry} SitemapEntry
 * @typedef {import('./TinySiteMap.mjs').SitemapIndexEntry} SitemapIndexEntry
 * @typedef {import('./TinySiteMap.mjs').SitemapNamespace} SitemapNamespace
 */

/**
 * @typedef {Object} TinySiteMapStreamOptions
 * @property {'silent'|'warn'|'error'} [level] - Error handling level. Defaults to 'warn'.
 * @property {import('./TinySiteMap.mjs').SitemapNamespace[]} [xmlns] - XML namespaces or attributes to include.
 */

/**
 * A Transform stream for generating XML sitemaps incrementally.
 * @extends Transform
 * @since — v1.29.0
 */
class TinySiteMapStream extends Transform {
  /** Indicates whether the XML declaration and header have already been pushed to the stream. @type {boolean} */
  #hasHeadOutput = false;
  /** The configuration options applied to the stream. @type {TinySiteMapStreamOptions} */
  #options;
  /** The parent TinySiteMap instance used for configuration inheritance. @type {TinySiteMap} */
  #instance;

  /**
   * Creates a new `TinySiteMapStream` instance.
   * @param {TinySiteMap} instance - An instance of TinySiteMap to inherit configuration.
   * @param {TinySiteMapStreamOptions} [options] - Stream-specific options.
   */
  constructor(instance, options = {}) {
    super({ objectMode: true });

    this.#instance = instance;
    this.#options = {
      level: 'warn',
      ...options,
    };
  }

  /**
   * Processes a sitemap entry, validates its content, and pushes the resulting XML fragment to the stream.
   * @param {SitemapEntry | SitemapIndexEntry} entry - Entry for `_transform`.
   * @param {string} encoding - Character encoding for the file contents.
   * @param {import('node:stream').TransformCallback} callback - Callback for `_transform`.
   * @since — v1.29.0
   */
  _transform(entry, encoding, callback) {
    try {
      if (!this.#hasHeadOutput) {
        // Stream sends XML declaration and header
        this.push('<?xml version="1.0" encoding="UTF-8"?>\n');
        this.push(
          TinySiteMap._generateHeader(
            this.#instance.namespaces,
            this.#instance.xslUrl ?? undefined,
            this.#instance.type,
          ),
        );
        this.#hasHeadOutput = true;
      }

      const validated = TinySiteMap.resolveAndValidate(
        entry,
        this.#instance.baseUrl,
        this.#instance.type,
        this.#instance.maxResolvedUrlSize,
        TinySiteMap.xmlNameRegex,
        this.#instance.urlVerifier,
      );

      // Use the static method that already handles the logic on each input
      const xmlFragment = TinySiteMap._generateEntry(
        validated,
        this.#instance.type,
        this.#instance.lastmodDateOnly,
      );

      this.push(xmlFragment);
      callback(); // Success
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));

      if (this.#options.level === 'error') {
        // Emit the error properly in the Node.js Stream
        callback(err);
      } else {
        if (this.#options.level === 'warn') {
          console.warn(`[TinySiteMapStream Warn]: Failed to process entry. Reason: ${err.message}`);
        }
        // If 'silent', we ignore the error and the invalid chunk is skipped.
        callback();
      }
    }
  }

  /**
   * Finalizes the stream by ensuring the XML footer is appended.
   * @param {import('node:stream').TransformCallback} cb - Cb used by `_flush`.
   * @since — v1.29.0
   */
  _flush(cb) {
    if (!this.#hasHeadOutput) {
      this.push('<?xml version="1.0" encoding="UTF-8"?>\n');
      this.push(
        TinySiteMap._generateHeader(
          this.#instance.namespaces,
          this.#instance.xslUrl ?? undefined,
          this.#instance.type,
        ),
      );
    }

    // Use static method to footer
    this.push(TinySiteMap._generateFooter(this.#instance.type));
    cb();
  }
}

export default TinySiteMapStream;
