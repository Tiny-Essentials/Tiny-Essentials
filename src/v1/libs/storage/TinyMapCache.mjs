import { EventEmitter } from 'events';

/**
 * @template T
 * @callback ForEachCallback
 * @param {T} data - The value of the current entry.
 * @param {string} key - The key of the current entry.
 * @param {TinyMapCache<T>} cache - The cache instance that is being iterated.
 * @returns {void}
 */

/**
 * @template T
 * @typedef {Object} SetEventPayload
 * @property {string} key - The key that was set.
 * @property {T} data - The data that was set.
 */

/**
 * @template T
 * @typedef {Object} GetEventPayload
 * @property {string} key - The key that was accessed.
 * @property {boolean} hit - True if the key was found and is valid, false otherwise.
 */

/**
 * @template T
 * @typedef {Object} DeleteEventPayload
 * @property {string} key - The key that was removed.
 */

/**
 * @template T
 * @typedef {Object} ExpireEventPayload
 * @property {string} key - The key that expired.
 * @property {T} data - The data that was removed due to expiration.
 */

/**
 * @typedef {Object} PurgeEventPayload
 * @property {number} count - The number of items removed during purge.
 */

/**
 * @template T
 * @typedef {Object} CacheEntry
 * @property {T} data - The actual data being stored.
 * @property {number} timestamp - The Unix timestamp (ms) when the data was stored.
 */

/**
 * A Map collection where keys are strings and values are CacheEntry objects.
 * @template T
 * @typedef {Map<string, CacheEntry<T>>} CacheMap
 */

/**
 * A plain object representation of the cache, where keys are strings and values are CacheEntry objects.
 * @template T
 * @typedef {Record<string, CacheEntry<T>>} CacheObject
 */

/**
 * Event map for {@link TinyMapCache}.
 * @template T
 * @typedef {Object} TinyMapCacheEvents
 * @property {(payload: SetEventPayload<T>) => void} set - Emitted when an item is stored.
 * @property {(payload: DeleteEventPayload<T>) => void} delete - Emitted when an item is removed.
 * @property {(payload: ExpireEventPayload<T>) => void} expire - Emitted when an item expires.
 * @property {(payload: PurgeEventPayload) => void} purge - Emitted after a purge cycle removes items.
 * @property {() => void} clear - Emitted when the cache is cleared.
 */

/**
 * @template T
 * @typedef {import('../../jsdoc/EventEmitter.mjs').ICustomEventEmitter<TinyMapCacheEvents<T>>} TinyMapCacheEmitter
 */

/** @type {new <T>() => TinyMapCacheEmitter<T>} */
const TypedEventEmitter = /** @type {any} */ (EventEmitter);

/**
 * In-memory cache manager to prevent duplicate requests.
 *
 * @template {any} T
 * @extends {TypedEventEmitter<T>}
 * @since — v1.29.0
 */
class TinyMapCache extends TypedEventEmitter {
  /**
   * A private collection of all active `TinyMapCache` instances.
   * This set is used to facilitate cascaded operations (like `purgeExpired`) across all existing cache instances.
   * @type {Set<TinyMapCache<any>>}
   */
  static #instances = new Set();

  /**
   * A collection of all active `TinyMapCache` instances.
   * This collection is used to facilitate cascaded operations (like `purgeExpired`) across all existing cache instances.
   * @type {Array<TinyMapCache<any>>} - Type of the `activeInstances` property.
   * @since — v1.29.0
   */
  static get activeInstances() {
    return Array.from(TinyMapCache.#instances);
  }

  /**
   * Returns the total number of active `TinyMapCache` instances currently being tracked.
   * @returns {number} The count of active instances.
   * @since — v1.29.0
   */
  static get activeInstancesSize() {
    return TinyMapCache.#instances.size;
  }

  constructor() {
    super();
  }

  /** @type {CacheMap<T>} */
  #cache = new Map();
  /**
   * Time-to-live: 5 minutes in milliseconds
   * @type {number}
   */
  #ttl = 300000;

  /**
   * Gets the current Time-To-Live (TTL) in milliseconds.
   * @returns {number} - Current value of the ttl.
   * @since — v1.29.0
   */
  get ttl() {
    return this.#ttl;
  }

  /**
   * Sets the Time-To-Live (TTL) in milliseconds.
   * @param {number} value - The new TTL value.
   * @throws {TypeError} If the value is not a number.
   * @throws {RangeError} If the value is less than 0.
   * @since — v1.29.0
   */
  set ttl(value) {
    if (typeof value !== 'number') {
      throw new TypeError('The TTL value must be a number.');
    }
    if (value < 0) {
      throw new RangeError('The TTL value cannot be negative.');
    }
    this.#ttl = value;
  }

  /**
   * Returns the number of items currently stored in the cache.
   * @returns {number} - Current value of the size.
   * @since — v1.29.0
   */
  get size() {
    return this.#cache.size;
  }

  /**
   * Checks if a specific key exists in the cache.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @param {string} key - The identifier for the data.
   * @returns {boolean} True if the key exists, false otherwise.
   * @throws {TypeError} If the key is not a string.
   * @since — v1.29.0
   */
  has(key) {
    if (typeof key !== 'string') {
      throw new TypeError('The cache key must be a string.');
    }
    this.purgeExpired(true);
    return this.#cache.has(key);
  }

  /**
   * Removes the item associated with the specified key from the cache.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @param {string} key - The identifier for the data.
   * @returns {boolean} True if an element in the Map existed and has been removed, false otherwise.
   * @throws {TypeError} If the key is not a string.
   * @since — v1.29.0
   */
  delete(key) {
    if (typeof key !== 'string') {
      throw new TypeError('The cache key must be a string.');
    }
    this.purgeExpired(true);
    const deleted = this.#cache.delete(key);
    if (deleted) {
      /** @type {DeleteEventPayload<T>} */
      const payload = { key };
      this.emit('delete', payload);
    }
    return deleted;
  }

  /**
   * Saves an item to the cache.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @param {string} key - The identifier for the data.
   * @param {T} data - The data to be stored.
   * @throws {TypeError} If the key is not a string.
   * @since — v1.29.0
   */
  set(key, data) {
    if (typeof key !== 'string') {
      throw new TypeError('The cache key must be a string.');
    }
    this.purgeExpired(true);
    if (!TinyMapCache.#instances.has(this)) TinyMapCache.#instances.add(this);

    this.#cache.set(key, {
      data,
      timestamp: Date.now(),
    });

    /** @type {SetEventPayload<T>} */
    const payload = { key, data };
    this.emit('set', payload);
  }

  /**
   * Retrieves an item if it is still valid.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @param {string} key - The identifier for the data.
   * @returns {T | null} The data if valid, or null if expired/not found.
   * @throws {TypeError} If the key is not a string.
   * @since — v1.29.0
   */
  get(key) {
    if (typeof key !== 'string') {
      throw new TypeError('The cache key must be a string.');
    }
    this.purgeExpired(true);
    const cached = this.#cache.get(key);
    if (!cached) return null;

    return cached.data;
  }

  /**
   * Returns the string tag used by `Object.prototype.toString`.
   * @returns {string} The string tag for this class.
   */
  get [Symbol.toStringTag]() {
    return 'TinyMapCache';
  }

  /**
   * Returns a new iterator that yields the keys of all valid (non-expired) entries.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @returns {IterableIterator<string>} An iterator over the cache keys.
   * @since — v1.29.0
   */
  keys() {
    this.purgeExpired(true);
    return this.#validEntries()
      .map(([key]) => key)
      .values();
  }

  /**
   * Returns a new iterator that yields the values of all valid (non-expired) entries.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @returns {IterableIterator<T>} An iterator over the cache values.
   * @since — v1.29.0
   */
  values() {
    this.purgeExpired(true);
    return this.#validEntries()
      .map(([, data]) => data)
      .values();
  }

  /**
   * Returns a new iterator that yields the `[key, value]` pairs of all valid (non-expired) entries.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @returns {IterableIterator<[string, T]>} An iterator over the cache entries.
   * @since — v1.29.0
   */
  entries() {
    this.purgeExpired(true);
    return this.#validEntries().values();
  }

  /**
   * Returns a new iterator over the `[key, value]` pairs of all valid (non-expired) entries.
   * Alias for `entries()`, enabling `for...of` and spread syntax.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @returns {IterableIterator<[string, T]>} An iterator over the cache entries.
   */
  [Symbol.iterator]() {
    return this.entries();
  }

  /**
   * Executes a provided function once for each valid (non-expired) entry.
   *
   * Note: This method triggers a full purge of all expired items in the cache.
   * @param {ForEachCallback<T>} callbackFn - The function to execute for each entry.
   * @param {any} [thisArg] - The value to use as `this` when executing `callbackFn`.
   * @returns {void} - No return value.
   * @throws {TypeError} If the callback is not a function.
   * @since — v1.29.0
   */
  forEach(callbackFn, thisArg) {
    if (typeof callbackFn !== 'function') {
      throw new TypeError('The callback must be a function.');
    }
    this.purgeExpired(true);
    for (const [key, data] of this.#validEntries()) {
      callbackFn.call(thisArg, data, key, this);
    }
  }

  /**
   * Builds a snapshot of all valid (non-expired) entries as `[key, value]` pairs.
   * Expired entries are expected to be removed beforehand via `purgeExpired`.
   * @returns {Array<[string, T]>} The list of valid entries.
   * @since — v1.29.0
   */
  #validEntries() {
    /** @type {Array<[string, T]>} */
    const entries = [];
    for (const [key, entry] of this.#cache.entries()) {
      entries.push([key, entry.data]);
    }
    return entries;
  }

  /**
   * Iterates through the current cache and removes all entries that have exceeded the TTL.
   * @param {boolean} [clearAll=true] - If true, triggers a purge on all other active cache instances.
   * @returns {void} - No return value.
   * @since — v1.29.0
   */
  purgeExpired(clearAll = false) {
    const now = Date.now();
    let purgedCount = 0;

    for (const [key, entry] of this.#cache.entries()) {
      if (now - entry.timestamp > this.#ttl) {
        this.#cache.delete(key);
        purgedCount++;

        /** @type {ExpireEventPayload<T>} */
        const expirePayload = { key, data: entry.data };
        this.emit('expire', expirePayload);
      }
    }

    if (purgedCount > 0) {
      /** @type {PurgeEventPayload} */
      const purgePayload = { count: purgedCount };
      this.emit('purge', purgePayload);
    }

    if (this.#cache.size < 1) TinyMapCache.#instances.delete(this);

    if (clearAll)
      TinyMapCache.#instances.forEach((i) => {
        if (i !== this) i.purgeExpired(false);
      });
  }

  /**
   * Removes all items from the cache.
   * @returns {void} - No return value.
   * @since — v1.29.0
   */
  clear() {
    TinyMapCache.#instances.delete(this);
    this.#cache.clear();
    this.emit('clear');
  }
}

export default TinyMapCache;
