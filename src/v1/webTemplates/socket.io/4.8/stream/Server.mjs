import { hashText } from '../../../../basics/crypto.mjs';
import TinyDebugger from '../../../../libs/tools/TinyDebugger.mjs';

/**
 * Minimal structural type for a Socket.io emit target.
 *
 * `io`, `namespace` and `socket` all satisfy it, so the same option accepts
 * any of them.
 *
 * @typedef {Object} EmitTarget
 * @property {(eventName: string, payload: unknown) => unknown} emit - Sends one event to the target.
 */

/**
 * Metadata handed to a serializer.
 *
 * @typedef {Object} StreamSerializerContext
 * @property {string} event - Event name the client will receive.
 * @property {string} id - Transfer id.
 * @property {number} threshold - Threshold in bytes, after the overrides were applied.
 */

/**
 * Converts the payload into the string that will be sliced into chunks.
 *
 * Must be synchronous: the protocol announces the total size in `stream-start`,
 * so the whole payload has to exist in memory before the first chunk is sent.
 *
 * @typedef {(data: unknown, context: StreamSerializerContext) => string} StreamSerializer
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
 * @property {(sent: number, total: number) => void} [onProgress] - Called after each chunk.
 * @property {StreamSerializer} [serializer] - Overrides the registered serializer for this call only.
 */

/**
 * Options accepted by the constructor.
 *
 * @template {EmitTarget|null} OI
 * @typedef {Object} TinySocketStreamServerOptions
 * @property {number} [threshold] - Default threshold, in bytes.
 * @property {number} [chunkSize] - Default chunk size, in characters.
 * @property {Partial<EventNames>} [eventNames] - Overrides for the default event names.
 * @property {Record<string, StreamSerializer>} [serializers] - Serializer per event name. Use `'*'` to set the fallback. Defaults to `JSON.stringify`.
 * @property {OI} [io] - Default target for `createStreamBroadcastAll`. When omitted, the target must be passed on every call.
 * @property {boolean} [debugMode=false] - Whether to enable internal debug logging.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {boolean} [logConfigChanges=false] - Log debugger initialization and setting changes in debug mode.
 * @property {boolean} [useLogTimestamp=false] - Whether to prepend a timestamp to every log entry.
 * @property {import('../../../../libs/tools/TinyDebugger.mjs').LogTimestampFormatter|null} [formatLogTimestamp=null] - Custom timestamp formatter.
 * @property {Partial<Console>} [logger=console] - A custom logger object (must implement console methods).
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

/** Key used to register the fallback serializer. */
const SERIALIZER_WILDCARD = '*';

/**
 * Fallback serializer, used when no serializer is registered for an event.
 *
 * Wrapped in an arrow function on purpose: passing `JSON.stringify` directly
 * would forward the context object as the `replacer` argument.
 *
 * @type {StreamSerializer} - Type of the `DEFAULT_SERIALIZER` function.
 */
const DEFAULT_SERIALIZER = (data) => JSON.stringify(data);

/**
 * Builds the error thrown when a transfer is aborted.
 *
 * @param {string} id - Transfer id.
 * @param {string} reason - Why the transfer was aborted.
 * @returns {Error} An error whose `name` is `AbortError`.
 */
function createAbortError(id, reason) {
  const error = new Error(`Transfer "${id}" was aborted: ${reason}`);
  error.name = 'AbortError';
  return error;
}

/**
 * Asserts that a value can be used as a Socket.io emit target.
 *
 * Accepts functions as well as objects because some wrappers expose `emit` on
 * a callable, and both shapes work with `createStreamBroadcastAll`.
 *
 * @param {EmitTarget} value - Value under test.
 * @param {string} name - Dotted name used in the error message.
 * @returns {EmitTarget} The same value, narrowed.
 * @throws {TypeError} When `value` does not implement `emit`.
 */
function assertEmitTarget(value, name) {
  const isObject = typeof value === 'object' || typeof value === 'function';

  if (value === null || !isObject || typeof value.emit !== 'function') {
    throw new TypeError(`"${name}" must implement "emit".`);
  }

  return value;
}

/**
 * Validates the `serializers` option and copies it into a `Map`.
 *
 * @param {unknown} serializers - Value received by the constructor.
 * @returns {Map<string, StreamSerializer>} A detached copy, safe to mutate.
 * @throws {TypeError} When `serializers` is not a plain object.
 * @throws {TypeError} When any entry is not a function.
 */
function resolveSerializers(serializers) {
  if (serializers === null || typeof serializers !== 'object' || Array.isArray(serializers)) {
    throw new TypeError('"serializers" must be a plain object.');
  }

  /** @type {Map<string, StreamSerializer>} */
  const resolved = new Map();

  for (const [event, serializer] of Object.entries(serializers)) {
    if (typeof serializer !== 'function') {
      throw new TypeError(`"serializers.${event}" must be a function.`);
    }

    resolved.set(event, /** @type {StreamSerializer} */ (serializer));
  }

  return resolved;
}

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
  return new Promise((resolve) => setTimeout(resolve, 0));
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
 *
 * @template {EmitTarget|null} IO
 * @since — v1.29.14
 */
class TinySocketStreamServer extends TinyDebugger {
  /** @type {number} */
  #threshold;

  /** @type {number} */
  #chunkSize;

  /** @type {EventNames} */
  #eventNames;

  /** @type {boolean} */
  #destroyed = false;

  /** @type {AbortController} */
  #controller = new AbortController();

  /**
   * Ids of the transfers that are currently being emitted.
   *
   * @type {Set<string>}
   */
  #active = new Set();

  /**
   * Serializers registered per event name. The `'*'` key is the fallback.
   *
   * @type {Map<string, StreamSerializer>}
   */
  #serializers = new Map();

  /**
   * Default target used by `createStreamBroadcastAll` when no explicit one is
   * given. `null` means "the caller must pass one on every call".
   *
   * @type {IO}
   */
  #io;

  /**
   * Creates a new `TinySocketStreamServer` instance.
   * @param {TinySocketStreamServerOptions<IO>} [options] - Defaults for every transfer.
   * @throws {RangeError} When `threshold` or `chunkSize` is invalid.
   * @throws {TypeError} When `eventNames` contains an invalid entry.
   */
  constructor(options = {}) {
    super({
      id: '[_main_class_TinySocketStreamServer_reset_]',
      logger: options.logger ?? console,
      debugMode: options.debugMode ?? false,
      useLogColors: options.useLogColors ?? false,
      logConfigChanges: options.logConfigChanges,
      useLogTimestamp: options.useLogTimestamp ?? false,
      formatLogTimestamp: options.formatLogTimestamp ?? null,
    });

    this.#threshold = assertNonNegativeNumber(options.threshold ?? DEFAULT_THRESHOLD, 'threshold');
    this.#chunkSize = assertPositiveInteger(options.chunkSize ?? DEFAULT_CHUNK_SIZE, 'chunkSize');
    this.#eventNames = resolveEventNames(options.eventNames);
    this.#serializers = resolveSerializers(options.serializers ?? {});
    if (options.io !== null && options.io !== undefined) assertEmitTarget(options.io, 'io');
    this.#io = /** @type {IO} */ (options.io ?? null);

    this.log(
      'info',
      `[stream] Server ready (threshold: ${this.#threshold} bytes, chunkSize: ${this.#chunkSize}).`,
    );
  }

  /**
   * Measures the serialized size of a payload.
   *
   * @param {unknown} data - Payload to measure.
   * @param {StreamSerializer} [serializer] - Serializer used to measure. Defaults to `JSON.stringify`.
   * @returns {number} Size in bytes, or `0` when it cannot be serialized.
   * @since — v1.29.14
   */
  static getPayloadSize(data, serializer = DEFAULT_SERIALIZER) {
    try {
      const json = serializer(data, { event: '', id: '', threshold: 0 });
      return typeof json === 'string' ? new TextEncoder().encode(json).byteLength : 0;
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
   * @since — v1.29.14
   */
  async emitStreamed(emit, eventName, data, options = {}) {
    if (this.#destroyed) {
      throw new Error('Cannot emit a stream after "destroy()" was called.');
    }

    if (typeof emit !== 'function') {
      throw new TypeError('"emit" must be a function.');
    }

    this.#assertNotReserved(eventName);

    const threshold = assertNonNegativeNumber(options.threshold ?? this.#threshold, 'threshold');
    const chunkSize = assertPositiveInteger(options.chunkSize ?? this.#chunkSize, 'chunkSize');
    const id = options.streamId ?? crypto.randomUUID();

    // `AbortSignal.any` keeps the caller signal and the instance signal in a
    // single object, so the loop below only has to check one of them.
    const signal = options.signal
      ? AbortSignal.any([this.#controller.signal, options.signal])
      : this.#controller.signal;

    const serializer = options.serializer ?? this.#resolveSerializer(eventName);
    const json = serializer(data, { event: eventName, id, threshold });

    // `JSON.stringify` returns `undefined` for `undefined`, functions and
    // symbols. There is nothing to slice, so the payload goes out untouched.
    if (typeof json !== 'string') {
      this.log('debug', `[stream] "${eventName}" is not serializable, sending it untouched.`);
      emit(eventName, data);
      return { streamed: false, id: '', size: 0, chunks: 1 };
    }

    const size = new TextEncoder().encode(json).byteLength;

    if (size <= threshold) {
      this.log(
        'debug',
        `[stream] "${eventName}" has ${size} bytes, below the ${threshold} bytes threshold.`,
      );
      emit(eventName, data);
      return { streamed: false, id: '', size, chunks: 1 };
    }

    // UTF-8 would silently replace isolated surrogates with U+FFFD.
    if (/[\uD800-\uDFFF]/u.test(json)) {
      throw new TypeError('Stream serializers must return well-formed Unicode.');
    }
    const total = Math.max(1, Math.ceil(json.length / chunkSize));

    this.log(
      'info',
      `[stream] Streaming "${eventName}" (${size} bytes) as ${total} chunks [${id}].`,
    );

    this.#active.add(id);

    try {
      const hash = await hashText(json, 'SHA-256');
      if (signal.aborted) throw createAbortError(id, 'the signal was aborted.');
      emit(this.#eventNames.streamStart, { id, event: eventName, total, size });

      for (let index = 0; index < total; index += 1) {
        if (signal.aborted) {
          throw createAbortError(id, 'the signal was aborted.');
        }

        emit(this.#eventNames.streamChunk, {
          id,
          index,
          data: json.slice(index * chunkSize, (index + 1) * chunkSize),
        });

        options.onProgress?.(index + 1, total);

        if ((index + 1) % YIELD_EVERY_CHUNKS === 0) {
          await yieldToEventLoop();
        }
      }

      emit(this.#eventNames.streamEnd, { id, hash });
    } finally {
      // Runs on success, on abort and on a throwing `emit`, so `#active` never
      // leaks an id and `destroy()` never reports a transfer that already ended.
      this.#active.delete(id);
    }

    return { streamed: true, id, size, chunks: total };
  }

  /**
   * Wraps a room broadcaster so it streams large payloads.
   *
   * @template {(roomId: string, eventName: string, payload: unknown) => void} Broadcast - Broadcast type.
   * @param {Broadcast} broadcast - Room broadcaster.
   * @param {StreamOptions} [options] - Defaults for every transfer.
   * @returns {(roomId: string, eventName: string, data: unknown, overrides?: StreamOptions) => Promise<StreamResult>} - Function that sends a stream to a room.
   * @throws {TypeError} When `broadcast` is not a function.
   * @since — v1.29.14
   */
  createStreamBroadcast(broadcast, options = {}) {
    if (typeof broadcast !== 'function') {
      throw new TypeError('"broadcast" must be a function.');
    }

    return (roomId, eventName, data, overrides = {}) => {
      if (typeof roomId !== 'string' || roomId.length === 0) {
        return Promise.reject(new TypeError('"roomId" must be a non-empty string.'));
      }

      return this.emitStreamed(
        (event, payload) => broadcast(roomId, event, payload),
        eventName,
        data,
        { ...options, ...overrides },
      );
    };
  }

  /**
   * Wraps a plain emit function so it streams large payloads.
   *
   * This is the universal form: it accepts any `(eventName, payload) => void`
   * sink, such as `io.emit.bind(io)`, `socket.emit.bind(socket)` or
   * `namespace.emit.bind(namespace)`. Every other factory in this class is a
   * specialization of this one.
   *
   * @template {(eventName: string, payload: unknown) => void} Emit - Emit type.
   * @param {Emit} emit - Sink for the events.
   * @param {StreamOptions} [options] - Defaults for every transfer.
   * @returns {(eventName: string, data: unknown, overrides?: StreamOptions) => Promise<StreamResult>} - Function that sends a stream to the socket.
   * @throws {TypeError} When `emit` is not a function.
   * @since — v1.29.14
   */
  createStreamEmit(emit, options = {}) {
    if (typeof emit !== 'function') {
      throw new TypeError('"emit" must be a function.');
    }

    return (eventName, data, overrides = {}) =>
      this.emitStreamed(emit, eventName, data, { ...options, ...overrides });
  }

  /**
   * Wraps an `io` server so it streams large payloads to every connected client.
   *
   * Shorthand for `createStreamEmit((event, payload) => io.emit(event, payload))`.
   *
   * @param {EmitTarget} [io] - Socket.io server or namespace. Defaults to the one given to the constructor.
   * @param {StreamOptions} [options] - Defaults for every transfer.
   * @returns {(eventName: string, data: unknown, overrides?: StreamOptions) => Promise<StreamResult>} - Function that sends a stream to all recipients.
   * @throws {TypeError} When neither `io` nor the constructor option is set.
   * @throws {TypeError} When the resolved target does not implement `emit`.
   * @since — v1.29.14
   */
  createStreamBroadcastAll(io, options = {}) {
    const target = io ?? this.#io;

    if (target === null) {
      throw new TypeError(
        '"io" must be provided either in the constructor or as the first argument.',
      );
    }

    const resolved = assertEmitTarget(target, 'io');

    return this.createStreamEmit((event, payload) => resolved.emit(event, payload), options);
  }

  /**
   * Registers (or replaces) the serializer of an event name.
   *
   * @param {string} event - Event name, or `'*'` to set the fallback serializer.
   * @param {StreamSerializer} serializer - Function that converts the payload into a string.
   * @returns {this} The same instance, to allow chaining.
   * @throws {TypeError} When `event` is not a non-empty string.
   * @throws {TypeError} When `serializer` is not a function.
   * @since — v1.29.14
   */
  registerSerializer(event, serializer) {
    if (typeof event !== 'string' || event.length === 0) {
      throw new TypeError('"event" must be a non-empty string.');
    }

    if (typeof serializer !== 'function') {
      throw new TypeError('"serializer" must be a function.');
    }

    this.#serializers.set(event, serializer);
    return this;
  }

  /**
   * Removes the serializer of an event name.
   *
   * @param {string} event - Event name, or `'*'` to remove the fallback serializer.
   * @returns {boolean} `true` when a serializer was removed.
   * @throws {TypeError} When `event` is not a non-empty string.
   * @since — v1.29.14
   */
  unregisterSerializer(event) {
    if (typeof event !== 'string' || event.length === 0) {
      throw new TypeError('"event" must be a non-empty string.');
    }

    return this.#serializers.delete(event);
  }

  /**
   * Aborts every in-flight transfer and drops the registered serializers.
   *
   * The method is idempotent: calling it more than once is safe and returns an
   * empty report after the first call.
   *
   * @returns {{ aborted: number, ids: string[] }} Ids of the aborted transfers.
   * @since — v1.29.14
   */
  destroy() {
    if (this.#destroyed) {
      return { aborted: 0, ids: [] };
    }

    this.#destroyed = true;
    this.#controller.abort();

    const ids = [...this.#active];
    this.#active.clear();
    this.#serializers.clear();

    this.log('info', `[stream] Server destroyed, ${ids.length} transfer(s) aborted.`);

    return { aborted: ids.length, ids };
  }

  /**
   * Default Socket.io target used by `createStreamBroadcastAll`.
   *
   * @returns {IO} The stored target, or `null` when there is none.
   * @since — v1.29.14
   */
  get io() {
    return this.#io;
  }

  /**
   * Registered serializers, keyed by event name.
   *
   * @returns {Map<string, StreamSerializer>} A defensive copy, safe to mutate.
   * @since — v1.29.14
   */
  get serializers() {
    return new Map(this.#serializers);
  }

  /**
   * Resolved event names, as used by the socket listeners.
   *
   * Named `streamEventNames` (and not `eventNames`) because `EventEmitter`
   * already declares an `eventNames()` method.
   *
   * @returns {EventNames} A defensive copy, safe to mutate.
   * @since — v1.30.0
   */
  get streamEventNames() {
    return { ...this.#eventNames };
  }

  /**
   * Whether `destroy()` has already run.
   *
   * @returns {boolean} `true` after `destroy()` has been called.
   * @since — v1.29.14
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Amount of transfers that are currently being emitted.
   *
   * @returns {number} Number of in-flight transfers.
   * @since — v1.29.14
   */
  get activeCount() {
    return this.#active.size;
  }

  /**
   * Picks the serializer for an event name.
   *
   * Resolution order: exact match, then the `'*'` wildcard, then `JSON.stringify`.
   *
   * @param {string} event - Event name that will be sent.
   * @returns {StreamSerializer} The serializer to use.
   * @since — v1.29.14
   */
  #resolveSerializer(event) {
    return (
      this.#serializers.get(event) ??
      this.#serializers.get(SERIALIZER_WILDCARD) ??
      DEFAULT_SERIALIZER
    );
  }

  /**
   * Throws when the event name would collide with the protocol.
   *
   * @param {string} eventName - Event the caller wants to emit.
   * @returns {void} - No return value.
   * @throws {TypeError} When `eventName` is not a non-empty string.
   * @throws {Error} When `eventName` is reserved by the protocol.
   * @since — v1.29.14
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
