import { randomUUID } from 'crypto';

/**
 * Names of the socket events used by the chunked stream protocol.
 *
 * @typedef {Object} EventNames
 * @property {string} streamStart - Event that opens a chunked transfer.
 * @property {string} streamChunk - Event that carries a single chunk.
 * @property {string} streamEnd - Event that closes a chunked transfer.
 */

/**
 * Result of a single `emitStreamed` call.
 *
 * @typedef {Object} StreamResult
 * @property {boolean} streamed - `true` when the chunked path was used.
 * @property {string} id - Transfer id. Empty when `streamed` is `false`.
 * @property {number} size - Serialized size in bytes.
 * @property {number} chunks - Amount of events emitted for the payload.
 */

/**
 * Options accepted by `emitStreamed`.
 *
 * @typedef {Object} StreamOptions
 * @property {number} [threshold] - Payloads above this size, in bytes, are split into chunks.
 * @property {number} [chunkSize] - Size of each chunk, in characters.
 * @property {string} [streamId] - Explicit transfer id. Defaults to a random UUID.
 * @property {AbortSignal} [signal] - Cancels the transfer between chunks.
 * @property {(data: unknown) => string} [serializer] - Converts the payload to a string. Defaults to `JSON.stringify`.
 * @property {(sent: number, total: number) => void} [onProgress] - Called after each chunk.
 */

/**
 * Options accepted by the constructor.
 *
 * @typedef {Object} TinySocketStreamServerOptions
 * @property {number} [threshold] - Default threshold, in bytes.
 * @property {number} [chunkSize] - Default chunk size, in characters.
 * @property {Partial<EventNames>} [eventNames] - Overrides for the default event names.
 */

/** Payloads above this size, in bytes, are split into chunks. */
const DEFAULT_THRESHOLD = 256 * 1024;

/**
 * Size of each chunk, in characters.
 *
 * Kept far below the 1 MB Socket default so the JSON envelope added by the
 * transport never pushes a packet over the limit.
 */
const DEFAULT_CHUNK_SIZE = 64 * 1024;

/** Amount of chunks emitted between two yields to the event loop. */
const YIELD_EVERY_CHUNKS = 32;

/** Default event names, mirrored by the client. */
const DEFAULT_EVENT_NAMES = Object.freeze({
  streamStart: 'stream-start',
  streamChunk: 'stream-chunk',
  streamEnd: 'stream-end',
});

/**
 * Asserts that a value is a positive integer.
 *
 * @param {unknown} value - Value under test.
 * @param {string} name - Dotted name used in the error message.
 * @returns {number} The same value, narrowed to `number`.
 * @throws {RangeError} When `value` is not a positive integer.
 */
function assertPositiveInteger(value, name) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new RangeError(`"${name}" must be a positive integer.`);
  }
  return value;
}

/**
 * Asserts that a value is a non-negative finite number.
 *
 * @param {unknown} value - Value under test.
 * @param {string} name - Dotted name used in the error message.
 * @returns {number} The same value, narrowed to `number`.
 * @throws {RangeError} When `value` is not a non-negative finite number.
 */
function assertNonNegativeNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`"${name}" must be a finite number greater than or equal to zero.`);
  }
  return value;
}

/**
 * Merges the caller overrides with the default event names.
 *
 * @param {Partial<EventNames>} [eventNames] - Overrides for the default event names.
 * @returns {EventNames} A complete, frozen-by-copy set of event names.
 * @throws {TypeError} When any provided entry is not a non-empty string.
 */
function resolveEventNames(eventNames = {}) {
  /** @type {EventNames} */
  const resolved = { ...DEFAULT_EVENT_NAMES };

  for (const key of /** @type {(keyof EventNames)[]} */ (Object.keys(resolved))) {
    const value = eventNames[key];
    if (value === undefined) continue;

    if (typeof value !== 'string' || value.length === 0) {
      throw new TypeError(`"eventNames.${key}" must be a non-empty string.`);
    }

    resolved[key] = value;
  }

  return resolved;
}

/**
 * Yields to the event loop so the socket can flush its buffer.
 *
 * @returns {Promise<void>} Resolves on the next macrotask.
 */
function yieldToEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Chunked transfer for large payloads.
 *
 * Socket serializes the whole packet on the server and parses it back on the
 * client, both on the main thread. A multi-megabyte roleplay message freezes the
 * tab while that happens, and it also blows past the 1 MB `maxHttpBufferSize`
 * that Socket (and therefore the proxy) enforces per packet.
 *
 * Instead of sending one huge `new-message`, the payload is serialized once and
 * sliced into small `stream-chunk` events wrapped by `stream-start` and
 * `stream-end`. The client rebuilds the string and only then parses it, so the
 * browser never blocks for long and every packet stays well under the transport
 * limit.
 */
class TinySocketStreamServer {
  /** @type {number} */
  #threshold;

  /** @type {number} */
  #chunkSize;

  /** @type {EventNames} */
  #eventNames;

  /**
   * @param {TinySocketStreamServerOptions} [options] - Defaults for every transfer.
   * @throws {RangeError} When `threshold` or `chunkSize` is invalid.
   * @throws {TypeError} When `eventNames` contains an invalid entry.
   */
  constructor(options = {}) {
    this.#threshold = assertNonNegativeNumber(options.threshold ?? DEFAULT_THRESHOLD, 'threshold');
    this.#chunkSize = assertPositiveInteger(options.chunkSize ?? DEFAULT_CHUNK_SIZE, 'chunkSize');
    this.#eventNames = resolveEventNames(options.eventNames);
  }

  /**
   * Measures the serialized size of a payload.
   *
   * @param {unknown} data - Payload to measure.
   * @param {(data: unknown) => string} [serializer] - Serializer used to measure. Defaults to `JSON.stringify`.
   * @returns {number} Size in bytes, or `0` when it cannot be serialized.
   */
  static getPayloadSize(data, serializer = JSON.stringify) {
    try {
      const json = serializer(data);
      return typeof json === 'string' ? Buffer.byteLength(json, 'utf8') : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Emits an event, splitting the payload when it is too large.
   *
   * Small payloads are sent untouched, so the chunked path is only paid for by
   * the messages that actually need it.
   *
   * @param {(eventName: string, payload: unknown) => void} emit - Sink for the events.
   * @param {string} eventName - Event the client should receive.
   * @param {unknown} data - Payload to send.
   * @param {StreamOptions} [options] - Overrides for the defaults.
   * @returns {Promise<StreamResult>} What was sent, and how.
   * @throws {TypeError} When `emit` is not a function.
   * @throws {TypeError} When `eventName` collides with a protocol event.
   * @throws {RangeError} When `chunkSize` is not a positive integer.
   * @throws {Error} When `signal` is aborted.
   */
  async emitStreamed(emit, eventName, data, options = {}) {
    if (typeof emit !== 'function') {
      throw new TypeError('"emit" must be a function.');
    }

    this.#assertNotReserved(eventName);

    const threshold = assertNonNegativeNumber(options.threshold ?? this.#threshold, 'threshold');
    const chunkSize = assertPositiveInteger(options.chunkSize ?? this.#chunkSize, 'chunkSize');
    const serializer = options.serializer ?? JSON.stringify;
    const signal = options.signal;

    const json = serializer(data);

    // `JSON.stringify` returns `undefined` for `undefined`, functions and
    // symbols. There is nothing to slice, so the payload goes out untouched.
    if (typeof json !== 'string') {
      emit(eventName, data);
      return { streamed: false, id: '', size: 0, chunks: 1 };
    }

    const size = Buffer.byteLength(json, 'utf8');

    if (size <= threshold) {
      emit(eventName, data);
      return { streamed: false, id: '', size, chunks: 1 };
    }

    const total = Math.max(1, Math.ceil(json.length / chunkSize));
    const id = options.streamId ?? randomUUID();

    emit(this.#eventNames.streamStart, { id, event: eventName, total, size });

    for (let index = 0; index < total; index += 1) {
      if (signal?.aborted) {
        const error = new Error(`Transfer "${id}" was aborted.`);
        error.name = 'AbortError';
        throw error;
      }

      emit(this.#eventNames.streamChunk, {
        id,
        index,
        data: json.slice(index * chunkSize, (index + 1) * chunkSize),
      });

      options.onProgress?.(index + 1, total);

      // A 200 MB payload is 3.200 chunks. Without yielding, the socket buffer
      // grows faster than the OS can drain it and the process runs out of
      // memory before the first byte leaves the machine.
      if ((index + 1) % YIELD_EVERY_CHUNKS === 0) {
        await yieldToEventLoop();
      }
    }

    emit(this.#eventNames.streamEnd, { id });

    return { streamed: true, id, size, chunks: total };
  }

  /**
   * Wraps a room broadcaster so it streams large payloads.
   *
   * @param {(roomId: string, eventName: string, payload: unknown) => void} broadcast - Room broadcaster.
   * @param {StreamOptions} [options] - Defaults for every transfer.
   * @returns {(roomId: string, eventName: string, data: unknown, overrides?: StreamOptions) => Promise<StreamResult>}
   */
  createStreamBroadcast(broadcast, options = {}) {
    return (roomId, eventName, data, overrides = {}) =>
      this.emitStreamed(
        (event, payload) => broadcast(roomId, event, payload),
        eventName,
        data,
        { ...options, ...overrides },
      );
  }

  /**
   * Resolved event names, as used by the socket listeners.
   *
   * @returns {EventNames} A defensive copy, safe to mutate.
   */
  get eventNames() {
    return { ...this.#eventNames };
  }

  /**
   * Throws when the event name would collide with the protocol.
   *
   * @param {string} eventName - Event the caller wants to emit.
   * @returns {void}
   * @throws {TypeError} When `eventName` is not a non-empty string.
   * @throws {Error} When `eventName` is reserved by the protocol.
   */
  #assertNotReserved(eventName) {
    if (typeof eventName !== 'string' || eventName.length === 0) {
      throw new TypeError('"eventName" must be a non-empty string.');
    }

    if (Object.values(this.#eventNames).includes(eventName)) {
      throw new Error(`"${eventName}" is reserved by the chunked stream protocol.`);
    }
  }
}

export default TinySocketStreamServer;
