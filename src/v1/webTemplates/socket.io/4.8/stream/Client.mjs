import TinyDebugger from '../../../../libs/tools/TinyDebugger.mjs';

/**
 * Options accepted by the TinySocketStreamClient constructor.
 *
 * @typedef {Object} TinySocketStreamClientOptions
 * @property {boolean} [debugMode=false] - Whether to enable internal debug logging.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {Partial<Console>} [logger=console] - A custom logger object (must implement console methods).
 * @property {number} [maxStreamBytes=Infinity] - Maximum amount of UTF-8 bytes a single reassembled payload may reach. Use `Infinity` to disable the limit.
 */

/**
 * Immutable snapshot of a single transfer, safe to log or serialize.
 *
 * @typedef {Object} StreamSnapshot
 * @property {string} id - Transfer id.
 * @property {string} event - Event replayed once the payload is complete.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {number} receivedChunks - Amount of distinct chunks stored so far.
 * @property {number} receivedBytes - Sum of the UTF-8 bytes stored so far.
 * @property {number} progress - Completion ratio, from `0` to `1`.
 * @property {number} startedAt - Unix timestamp (ms) of the `stream-start` event.
 * @property {number} updatedAt - Unix timestamp (ms) of the last accepted chunk.
 * @property {number} elapsedMs - Milliseconds since `startedAt`.
 * @property {number} idleMs - Milliseconds since `updatedAt`.
 * @property {number[]} missingIndexes - Up to `MAX_REPORTED_GAPS` chunk positions still missing.
 */

/**
 * Aggregated diagnostics of every transfer handled by this client.
 *
 * @typedef {Object} StreamReport
 * @property {number} pending - Transfers that started but did not finish yet.
 * @property {number} pendingBytes - Sum of the bytes held by the pending transfers.
 * @property {number} peakStreamBytes - Highest single-transfer byte count observed.
 * @property {number} maxStreamBytes - Configured limit, or `Infinity` when unlimited.
 * @property {number} started - Amount of `stream-start` events accepted.
 * @property {number} completed - Amount of transfers reassembled and dispatched.
 * @property {number} failed - Amount of transfers discarded because of an error.
 * @property {number} aborted - Amount of transfers dropped by `abortStream()`.
 * @property {number} chunksReceived - Amount of chunks accepted since the instance was created.
 * @property {number} bytesReceived - Amount of bytes accepted since the instance was created.
 * @property {StreamSnapshot[]} streams - One snapshot per pending transfer.
 */

/**
 * Names of the socket events used by the chunked stream protocol.
 *
 * @typedef {Object} EventNames
 * @property {string} streamStart - Event that opens a chunked transfer.
 * @property {string} streamChunk - Event that carries a single chunk.
 * @property {string} streamEnd - Event that closes a chunked transfer.
 */

/**
 * First event of a chunked payload.
 *
 * @typedef {Object} SocketStreamStart
 * @property {string} id - Transfer id, shared by every chunk.
 * @property {string} event - Event that will be replayed once the payload is complete.
 * @property {number} total - Amount of chunks that will be sent. Always a positive integer.
 * @property {number} [size] - Payload size in bytes. Absent when the server does not know it.
 */

/**
 * A single chunk of a chunked payload.
 *
 * @typedef {Object} SocketStreamChunk
 * @property {string} id - Transfer id, shared by every chunk.
 * @property {number} index - Zero-based position of the chunk inside the payload.
 * @property {string} data - Slice of the serialized payload.
 */

/**
 * Last event of a chunked payload.
 *
 * @typedef {Object} SocketStreamEnd
 * @property {string} id - Transfer id, shared by every chunk.
 */

/**
 * Mutable state of a transfer that is still being received.
 *
 * @typedef {Object} PendingStream
 * @property {string} event - Event replayed once the payload is complete.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {string[]} parts - Received chunks, indexed by their original position.
 * @property {number[]} sizes - Byte size of each received chunk, indexed by its original position.
 * @property {number} receivedChunks - Amount of distinct chunks stored so far.
 * @property {number} receivedBytes - Sum of the UTF-8 bytes stored so far.
 * @property {number} startedAt - Unix timestamp (ms) of the `stream-start` event.
 * @property {number} updatedAt - Unix timestamp (ms) of the last accepted chunk.
 */

/**
 * Configuration options for initializing the debugger.
 * @typedef {Object} TinyDebuggerOptions
 * @property {boolean} [debugMode=false] - Whether to enable internal debug logging.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {Partial<Console>} [logger=console] - A custom logger object (must implement console methods).
 */

/**
 * Minimal structural type for the Socket methods used by this class.
 *
 * `socket.io` and `socket.io-client` expose incompatible overloads for `on`,
 * `off` and `listeners`, so a union of both cannot be called directly. This
 * interface keeps the class usable with either one.
 *
 * @typedef {Object} SocketLike
 * @property {(event: string, listener: (...args: any[]) => void) => unknown} on - Registers an event listener.
 * @property {(event: string, listener: (...args: any[]) => void) => unknown} off - Removes an event listener.
 * @property {(event: string) => ((...args: any[]) => void)[]} listeners - Lists the listeners of an event.
 */

/** Maximum amount of gap positions reported by a single `StreamSnapshot`. */
const MAX_REPORTED_GAPS = 100;

/** @type {TextEncoder | null} */
let sharedEncoder = null;

/**
 * Counts the UTF-8 bytes of a string.
 *
 * @param {string} value - Text under test.
 * @returns {number} Amount of bytes needed to encode `value`.
 */
function byteLength(value) {
  if (typeof TextEncoder === 'undefined') return value.length;
  sharedEncoder ??= new TextEncoder();
  return sharedEncoder.encode(value).length;
}

/**
 * Asserts that a value is a valid `maxStreamBytes` limit.
 *
 * @param {unknown} value - Value under test.
 * @returns {number} The same value, narrowed to `number`.
 * @throws {RangeError} When `value` is not a number greater than or equal to zero.
 */
function assertMaxStreamBytes(value) {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
    throw new RangeError('"maxStreamBytes" must be a number greater than or equal to zero.');
  }
  return value;
}

/**
 * Asserts that a value is a non-empty string.
 *
 * @param {unknown} value - Value under test.
 * @param {string} name - Dotted name used in the error message.
 * @returns {string} The same value, narrowed to `string`.
 * @throws {TypeError} When `value` is not a non-empty string.
 */
function assertNonEmptyString(value, name) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`"${name}" must be a non-empty string.`);
  }
  return value;
}

/**
 * Asserts that a value is a plain object and returns it as an indexable record.
 *
 * @param {unknown} value - Value under test.
 * @param {string} name - Dotted name used in the error message.
 * @returns {Record<string, unknown>} The same value, narrowed to an indexable object.
 * @throws {TypeError} When `value` is not a plain object.
 */
function assertPlainObject(value, name) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`"${name}" must be a plain object.`);
  }
  return /** @type {Record<string, unknown>} */ (value);
}

/**
 * Validates the Socket instance received by the client.
 *
 * @template {SocketLike} SocketBase
 * @param {SocketBase} socket - Candidate instance.
 * @returns {SocketBase} The same instance, narrowed to `Socket`.
 * @throws {TypeError} When `socket` does not implement `on`, `off` and `listeners`.
 */
function assertSocket(socket) {
  const candidate = assertPlainObject(socket, 'socket');

  for (const method of ['on', 'off', 'listeners']) {
    if (typeof candidate[method] !== 'function') {
      throw new TypeError(`"socket.${method}" must be a function.`);
    }
  }

  return socket;
}

/**
 * Merges the caller overrides with the default event names.
 *
 * @param {Partial<EventNames>} socketNames - Overrides for the default event names.
 * @returns {EventNames} A complete, frozen-by-copy set of event names.
 * @throws {TypeError} When `socketNames` is not a plain object.
 * @throws {TypeError} When any provided entry is not a non-empty string.
 */
function resolveEventNames(socketNames) {
  const source = assertPlainObject(socketNames, 'socketNames');

  /** @type {EventNames} */
  const resolved = {
    streamStart: 'stream-start',
    streamChunk: 'stream-chunk',
    streamEnd: 'stream-end',
  };

  for (const key of /** @type {(keyof EventNames)[]} */ (Object.keys(resolved))) {
    const value = source[key];
    if (value === undefined) continue;
    resolved[key] = assertNonEmptyString(value, `socketNames.${key}`);
  }

  return resolved;
}

/**
 * Validates a raw `stream-start` payload.
 *
 * @param {unknown} payload - Raw payload emitted by the server.
 * @returns {SocketStreamStart} The validated payload.
 * @throws {TypeError} When `id` or `event` is not a non-empty string.
 * @throws {RangeError} When `total` is not a positive integer.
 * @throws {RangeError} When `size` is present and is not a finite number greater than or equal to zero.
 */
function assertStreamStart(payload) {
  const source = assertPlainObject(payload, 'stream-start');

  const id = assertNonEmptyString(source.id, 'stream-start.id');
  const event = assertNonEmptyString(source.event, 'stream-start.event');

  const { total, size } = source;

  if (typeof total !== 'number' || !Number.isInteger(total) || total <= 0) {
    throw new RangeError('"stream-start.total" must be a positive integer.');
  }

  if (size !== undefined && (typeof size !== 'number' || !Number.isFinite(size) || size < 0)) {
    throw new RangeError(
      '"stream-start.size" must be a finite number greater than or equal to zero.',
    );
  }

  return { id, event, total, size: /** @type {number | undefined} */ (size) };
}

/**
 * Validates a raw `stream-chunk` payload.
 *
 * @param {unknown} payload - Raw payload emitted by the server.
 * @returns {SocketStreamChunk} The validated payload.
 * @throws {TypeError} When `id` or `data` is not a string.
 * @throws {RangeError} When `index` is not a non-negative integer.
 */
function assertStreamChunk(payload) {
  const source = assertPlainObject(payload, 'stream-chunk');

  const id = assertNonEmptyString(source.id, 'stream-chunk.id');
  const { index, data } = source;

  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
    throw new RangeError('"stream-chunk.index" must be a non-negative integer.');
  }

  if (typeof data !== 'string') {
    throw new TypeError('"stream-chunk.data" must be a string.');
  }

  return { id, index, data };
}

/**
 * Validates a raw `stream-end` payload.
 *
 * @param {unknown} payload - Raw payload emitted by the server.
 * @returns {SocketStreamEnd} The validated payload.
 * @throws {TypeError} When `id` is not a non-empty string.
 */
function assertStreamEnd(payload) {
  const source = assertPlainObject(payload, 'stream-end');
  return { id: assertNonEmptyString(source.id, 'stream-end.id') };
}

/**
 * Reassembles the chunked payloads sent by a Socket server.
 *
 * The server splits any payload above a size threshold into a
 * `stream-start` / `stream-chunk` / `stream-end` sequence. This class buffers
 * the chunks and, once the payload is complete, replays it to the local
 * listeners registered on the same socket, so the rest of the application keeps
 * using plain `socket.on('some-event', handler)`.
 *
 * @template {SocketLike} SocketBase
 *
 * @example
 * const client = new TinySocketStreamClient(socket);
 * socket.on('message', (payload) => console.log(payload));
 * // Later, when the component unmounts:
 * client.destroy();
 */
class TinySocketStreamClient extends TinyDebugger {
  /** @type {SocketLike} */
  #socket;

  /** @type {EventNames} */
  #socketNames;

  /**
   * Payloads that are still being received.
   *
   * @type {Map<string, PendingStream>}
   */
  #streams = new Map();

  /** @type {boolean} */
  #destroyed = false;

  /** @type {number} */
  #maxStreamBytes;

  /** @type {number} */
  #peakStreamBytes = 0;

  /** @type {number} */
  #startedCount = 0;

  /** @type {number} */
  #completedCount = 0;

  /** @type {number} */
  #failedCount = 0;

  /** @type {number} */
  #abortedCount = 0;

  /** @type {number} */
  #chunksReceived = 0;

  /** @type {number} */
  #bytesReceived = 0;

  /**
   * Handles the `stream-start` event.
   *
   * @param {unknown} payload - Raw payload emitted by the server.
   * @returns {void}
   */
  #handleStreamStart = (payload) => {
    if (this.#destroyed) return;

    try {
      const { id, event, total } = assertStreamStart(payload);
      const now = Date.now();

      if (this.#streams.has(id)) {
        this.log('warn', `[stream] Transfer "${id}" restarted before finishing.`);
        this.#failedCount += 1;
      }

      this.#streams.set(id, {
        event,
        total,
        parts: [],
        sizes: [],
        receivedChunks: 0,
        receivedBytes: 0,
        startedAt: now,
        updatedAt: now,
      });
      this.#startedCount += 1;
    } catch (error) {
      this.log('error', '[stream] Discarded an invalid "stream-start" event.', error);
    }
  };

  /**
   * Handles the `stream-chunk` event.
   *
   * @param {unknown} payload - Raw payload emitted by the server.
   * @returns {void}
   */
  #handleStreamChunk = (payload) => {
    if (this.#destroyed) return;

    let parsed;
    try {
      parsed = assertStreamChunk(payload);
    } catch (error) {
      this.log('error', '[stream] Discarded an invalid "stream-chunk" event.', error);
      return;
    }

    const { id, index, data } = parsed;
    const stream = this.#streams.get(id);
    if (!stream) return;

    // A chunk outside the announced range would create a sparse array and let a
    // single malformed packet allocate an unbounded amount of memory.
    if (index >= stream.total) {
      this.#failStream(id, `chunk index ${index} is out of range (total: ${stream.total}).`);
      return;
    }

    const bytes = byteLength(data);
    const isDuplicate = stream.sizes[index] !== undefined;
    const nextBytes = stream.receivedBytes - (isDuplicate ? stream.sizes[index] : 0) + bytes;

    if (nextBytes > this.#maxStreamBytes) {
      this.#failStream(id, `payload exceeded the ${this.#maxStreamBytes} bytes limit.`);
      return;
    }

    stream.parts[index] = data;
    stream.sizes[index] = bytes;
    stream.receivedBytes = nextBytes;
    stream.updatedAt = Date.now();
    if (!isDuplicate) stream.receivedChunks += 1;

    this.#chunksReceived += 1;
    this.#bytesReceived += bytes;
    this.#peakStreamBytes = Math.max(this.#peakStreamBytes, nextBytes);
  };

  /**
   * Handles the `stream-end` event.
   *
   * @param {unknown} payload - Raw payload emitted by the server.
   * @returns {void}
   */
  #handleStreamEnd = (payload) => {
    if (this.#destroyed) return;

    let stream;
    try {
      const { id } = assertStreamEnd(payload);
      stream = this.#streams.get(id);
      if (!stream) return;
      this.#streams.delete(id);
    } catch (error) {
      this.log('error', '[stream] Discarded an invalid "stream-end" event.', error);
      return;
    }

    if (stream.receivedChunks < stream.total) {
      this.log(
        'warn',
        `[stream] Transfer finished with ${stream.receivedChunks}/${stream.total} chunks.`,
      );
    }

    let data;
    try {
      data = JSON.parse(stream.parts.join(''));
    } catch (error) {
      this.#failedCount += 1;
      this.log('error', '[stream] Failed to parse payload', error);
      return;
    }

    this.#completedCount += 1;

    // Dispatch to the local listeners only. `socket.emit` would send the
    // payload back to the server instead of notifying this tab.
    for (const listener of this.#socket.listeners(stream.event)) listener(data);
  };

  /**
   * Drops a pending transfer and records the failure.
   *
   * @param {string} id - Transfer id.
   * @param {string} reason - Human readable cause, used in the log entry.
   * @returns {void}
   */
  #failStream(id, reason) {
    this.#streams.delete(id);
    this.#failedCount += 1;
    this.log('error', `[stream] Transfer "${id}" was discarded: ${reason}`);
  }

  /**
   * Builds an immutable snapshot of a pending transfer.
   *
   * @param {string} id - Transfer id.
   * @param {PendingStream} stream - Transfer state.
   * @returns {StreamSnapshot} A detached copy, safe to mutate.
   */
  #toSnapshot(id, stream) {
    const now = Date.now();
    /** @type {number[]} */
    const missingIndexes = [];

    for (let index = 0; index < stream.total; index += 1) {
      if (missingIndexes.length >= MAX_REPORTED_GAPS) break;
      if (stream.parts[index] === undefined) missingIndexes.push(index);
    }

    return {
      id,
      event: stream.event,
      total: stream.total,
      receivedChunks: stream.receivedChunks,
      receivedBytes: stream.receivedBytes,
      progress: stream.receivedChunks / stream.total,
      startedAt: stream.startedAt,
      updatedAt: stream.updatedAt,
      elapsedMs: now - stream.startedAt,
      idleMs: now - stream.updatedAt,
      missingIndexes,
    };
  }

  /**
   * Creates a client bound to a single Socket connection.
   *
   * @param {SocketBase} socket - Socket instance whose events will be observed.
   * @param {Partial<EventNames>} [socketNames] - Overrides for the default event names.
   * @param {TinySocketStreamClientOptions} [options] - Debug and stream options.
   * @throws {TypeError} When `socket` does not implement `on`, `off` and `listeners`.
   * @throws {TypeError} When `socketNames` is not a plain object.
   * @throws {TypeError} When any `socketNames` entry is not a non-empty string.
   */
  constructor(socket, socketNames = {}, options = {}) {
    super({
      id: '[_main_class_TinySocketIOStreamClient_reset_]',
      logger: options.logger ?? console,
      debugMode: options.debugMode ?? false,
      useLogColors: options.useLogColors ?? false,
    });

    this.#maxStreamBytes = assertMaxStreamBytes(options.maxStreamBytes ?? Infinity);

    this.#socket = assertSocket(socket);
    this.#socketNames = resolveEventNames(socketNames);

    this.#socket.on(this.#socketNames.streamStart, this.#handleStreamStart);
    this.#socket.on(this.#socketNames.streamChunk, this.#handleStreamChunk);
    this.#socket.on(this.#socketNames.streamEnd, this.#handleStreamEnd);
  }

  /**
   * Maximum amount of UTF-8 bytes a single reassembled payload may reach.
   *
   * @returns {number} The configured limit, or `Infinity` when unlimited.
   */
  get maxStreamBytes() {
    return this.#maxStreamBytes;
  }

  /**
   * Updates the byte limit. Transfers already in memory are not revalidated.
   *
   * @param {number} value - New limit in bytes. Use `Infinity` to disable it.
   * @returns {void}
   * @throws {RangeError} When `value` is not a number greater than or equal to zero.
   */
  set maxStreamBytes(value) {
    this.#maxStreamBytes = assertMaxStreamBytes(value);
  }

  /**
   * Lists every transfer that is still being received.
   *
   * @returns {StreamSnapshot[]} One snapshot per pending transfer.
   */
  getStreams() {
    return [...this.#streams].map(([id, stream]) => this.#toSnapshot(id, stream));
  }

  /**
   * Reads a single pending transfer.
   *
   * @param {string} id - Transfer id.
   * @returns {StreamSnapshot | null} The snapshot, or `null` when the id is unknown.
   * @throws {TypeError} When `id` is not a non-empty string.
   */
  getStream(id) {
    assertNonEmptyString(id, 'id');
    const stream = this.#streams.get(id);
    return stream ? this.#toSnapshot(id, stream) : null;
  }

  /**
   * Builds the full diagnostics report of this client.
   *
   * @returns {StreamReport} Aggregated counters plus one snapshot per pending transfer.
   */
  getReport() {
    const streams = this.getStreams();

    return {
      pending: streams.length,
      pendingBytes: streams.reduce((total, stream) => total + stream.receivedBytes, 0),
      peakStreamBytes: this.#peakStreamBytes,
      maxStreamBytes: this.#maxStreamBytes,
      started: this.#startedCount,
      completed: this.#completedCount,
      failed: this.#failedCount,
      aborted: this.#abortedCount,
      chunksReceived: this.#chunksReceived,
      bytesReceived: this.#bytesReceived,
      streams,
    };
  }

  /**
   * Drops a single pending transfer.
   *
   * @param {string} id - Transfer id.
   * @returns {boolean} `true` when a transfer was dropped.
   * @throws {TypeError} When `id` is not a non-empty string.
   */
  abortStream(id) {
    assertNonEmptyString(id, 'id');
    if (!this.#streams.delete(id)) return false;
    this.#abortedCount += 1;
    return true;
  }

  /**
   * Drops every pending transfer without touching the socket listeners.
   *
   * @returns {number} Amount of dropped transfers.
   */
  clearStreams() {
    const amount = this.#streams.size;
    this.#streams.clear();
    return amount;
  }

  /**
   * Resolved event names, as used by the socket listeners.
   *
   * @returns {EventNames} A defensive copy, safe to mutate.
   */
  get socketNames() {
    return { ...this.#socketNames };
  }

  /**
   * Whether `destroy()` has already run.
   *
   * @returns {boolean} `true` after `destroy()` has been called.
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Amount of transfers that started but did not finish yet.
   *
   * @returns {number} Number of buffered, incomplete transfers.
   */
  get pendingCount() {
    return this.#streams.size;
  }

  /**
   * Detaches every socket listener and drops all partially received payloads.
   *
   * The method is idempotent: calling it more than once is safe and does not
   * touch the socket again.
   *
   * @returns {void}
   */
  destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;

    this.#socket.off(this.#socketNames.streamStart, this.#handleStreamStart);
    this.#socket.off(this.#socketNames.streamChunk, this.#handleStreamChunk);
    this.#socket.off(this.#socketNames.streamEnd, this.#handleStreamEnd);

    this.#streams.clear();
  }
}

export default TinySocketStreamClient;
