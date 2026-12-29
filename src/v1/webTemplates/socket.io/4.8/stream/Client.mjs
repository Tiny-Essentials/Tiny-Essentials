import { hashText } from '../../../../basics/crypto.mjs';
import TinyDebugger from '../../../../libs/tools/TinyDebugger.mjs';

/**
 * Metadata handed to a parser alongside the raw payload.
 *
 * @typedef {Object} StreamParserContext
 * @property {string} id - Transfer id.
 * @property {string} event - Event name that will be replayed to the local listeners.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {number} receivedBytes - Sum of the UTF-8 bytes buffered.
 * @property {number} durationMs - Milliseconds between `stream-start` and `stream-end`.
 */

/**
 * Converts the reassembled payload into the value replayed to the listeners.
 *
 * May return a promise; when it does, the client awaits it before dispatching
 * and preserves the completion order of the transfers.
 *
 * @typedef {(raw: string, context: StreamParserContext) => unknown | Promise<unknown>} StreamParser
 */

/**
 * Reason attached to every `stream:error` event.
 *
 * @typedef {'invalid-start' | 'invalid-chunk' | 'invalid-end' | 'incomplete-stream' | 'hash-mismatch' | 'hash-error' | 'out-of-range' | 'limit-exceeded' | 'parse-error' | 'restarted' | 'unknown-stream'} StreamErrorCode
 */

/**
 * Payload of the `stream:start` event.
 *
 * @typedef {Object} StreamStartEvent
 * @property {string} id - Transfer id.
 * @property {string} event - Event replayed once the payload is complete.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {number | undefined} expectedBytes - Size announced by the server, when present.
 * @property {number} startedAt - Unix timestamp (ms) of the `stream-start` event.
 * @property {number} pending - Amount of transfers buffered after this one was accepted.
 */

/**
 * Payload of the `stream:chunk` event.
 *
 * @typedef {Object} StreamChunkEvent
 * @property {string} id - Transfer id.
 * @property {number} index - Zero-based position of the chunk.
 * @property {number} bytes - UTF-8 size of this chunk.
 * @property {number} receivedChunks - Distinct chunks stored so far.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {number} receivedBytes - Sum of the UTF-8 bytes stored so far.
 * @property {number} progress - Completion ratio, from `0` to `1`.
 * @property {boolean} duplicate - `true` when the index had already been received.
 */

/**
 * Payload of the `stream:end` event.
 *
 * @typedef {Object} StreamEndEvent
 * @property {string} id - Transfer id.
 * @property {string} event - Event replayed to the local listeners.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 * @property {number} receivedBytes - Sum of the UTF-8 bytes stored.
 * @property {number} durationMs - Milliseconds between `stream-start` and `stream-end`.
 * @property {unknown} data - Parsed payload that was replayed.
 * @property {string} parser - Name of the parser that produced `data`.
 */

/**
 * Payload of the `stream:error` event.
 *
 * @typedef {Object} StreamErrorEvent
 * @property {string} id - Transfer id, or an empty string when it could not be read.
 * @property {StreamErrorCode} code - Machine readable reason.
 * @property {string} message - Human readable reason.
 * @property {unknown} [cause] - Original error, when there is one.
 */

/**
 * Payload of the `stream:abort` event.
 *
 * @typedef {Object} StreamAbortEvent
 * @property {string} id - Transfer id.
 * @property {string} reason - Why the transfer was dropped.
 * @property {number} receivedChunks - Distinct chunks that had been stored.
 * @property {number} total - Amount of chunks announced by `stream-start`.
 */

/**
 * Payload of the `stream:clear` event.
 *
 * @typedef {Object} StreamClearEvent
 * @property {number} amount - Amount of dropped transfers.
 * @property {string[]} ids - Ids of the dropped transfers.
 */

/**
 * Payload of the `stream:destroy` event.
 *
 * @typedef {Object} StreamDestroyEvent
 * @property {number} dropped - Transfers discarded together with the client.
 * @property {number} started - Total `stream-start` events accepted.
 * @property {number} completed - Total transfers reassembled and dispatched.
 * @property {number} failed - Total transfers discarded because of an error.
 * @property {number} aborted - Total transfers dropped by `abortStream()`.
 */

/**
 * Every event emitted by `TinySocketStreamClient`.
 *
 * @typedef {{
 *   ['stream:start']: (payload: StreamStartEvent) => void,
 *   ['stream:chunk']: (payload: StreamChunkEvent) => void,
 *   ['stream:end']: (payload: StreamEndEvent) => void,
 *   ['stream:error']: (payload: StreamErrorEvent) => void,
 *   ['stream:abort']: (payload: StreamAbortEvent) => void,
 *   ['stream:clear']: (payload: StreamClearEvent) => void,
 *   ['stream:destroy']: (payload: StreamDestroyEvent) => void,
 * }} TinySocketStreamClientEvents
 */

/**
 * Options accepted by the TinySocketStreamClient constructor.
 *
 * @typedef {Object} TinySocketStreamClientOptions
 * @property {boolean} [debugMode=false] - Whether to enable internal debug logging.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {boolean} [logConfigChanges=false] - Log debugger initialization and setting changes in debug mode.
 * @property {boolean} [useLogTimestamp=false] - Whether to prepend a timestamp to every log entry.
 * @property {import('../../../../libs/tools/TinyDebugger.mjs').LogTimestampFormatter|null} [formatLogTimestamp=null] - Custom timestamp formatter.
 * @property {Partial<Console>} [logger=console] - A custom logger object (must implement console methods).
 * @property {number} [maxStreamBytes=Infinity] - Maximum amount of UTF-8 bytes a single reassembled payload may reach. Use `Infinity` to disable the limit.
 * @property {number} [maxReportedGaps=Infinity] - Maximum amount of missing chunk positions listed by `StreamSnapshot.missingIndexes`. Use `Infinity` to list every gap.
 * @property {Record<string, StreamParser>} [parsers={}] - Parser per event name. Use `'*'` to set the fallback. Defaults to `JSON.parse`.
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
 * @property {number[]} missingIndexes - Up to `maxReportedGaps` chunk positions still missing.
 * @property {boolean} missingIndexesTruncated - `true` when `missingIndexes` stopped early.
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
 * @property {unknown} hash - SHA-256 checked after locating the transfer.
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

/** @type {TextEncoder | null} */
let sharedEncoder = null;

/** Key used to register the fallback parser. */
const STREAM_PARSER_WILDCARD = '*';

/**
 * Fallback parser, used when no parser is registered for an event.
 *
 * Wrapped in an arrow function on purpose: passing `JSON.parse` directly would
 * forward the context object as the `reviver` argument.
 *
 * @type {StreamParser} - Type of the `DEFAULT_STREAM_PARSER` function.
 */
const DEFAULT_STREAM_PARSER = (raw) => JSON.parse(raw);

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
 * Validates the `parsers` option and copies it into a `Map`.
 *
 * @param {unknown} parsers - Value received by the constructor.
 * @returns {Map<string, StreamParser>} A detached copy, safe to mutate.
 * @throws {TypeError} When `parsers` is not a plain object.
 * @throws {TypeError} When any entry is not a function.
 */
function resolveParsers(parsers) {
  const source = assertPlainObject(parsers, 'parsers');

  /** @type {Map<string, StreamParser>} */
  const resolved = new Map();

  for (const [event, parser] of Object.entries(source)) {
    if (typeof parser !== 'function') {
      throw new TypeError(`"parsers.${event}" must be a function.`);
    }

    resolved.set(event, /** @type {StreamParser} */ (parser));
  }

  return resolved;
}

/**
 * Asserts that a value is a valid `maxReportedGaps` limit.
 *
 * @param {unknown} value - Value under test.
 * @returns {number} The same value, narrowed to `number`.
 * @throws {RangeError} When `value` is not a non-negative integer or `Infinity`.
 */
function assertMaxReportedGaps(value) {
  if (value === Infinity) return value;

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new RangeError('"maxReportedGaps" must be a non-negative integer or Infinity.');
  }

  return value;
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
 * @template {SocketLike} SocketBase - Socket base type.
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
  return { id: assertNonEmptyString(source.id, 'stream-end.id'), hash: source.hash };
}

/**
 * @type {import('../../../../jsdoc/EventEmitter.mjs').ITypedEventEmitter<TinySocketStreamClientEvents, typeof TinyDebugger<TinySocketStreamClientEvents>>}
 */
const TypedTinyDebugger = TinyDebugger;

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
 * @since — v1.29.14
 */
class TinySocketStreamClient extends TypedTinyDebugger {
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

  /**
   * Parsers registered per event name. The `'*'` key is the fallback.
   *
   * @type {Map<string, StreamParser>}
   */
  #parsers = new Map();

  /** @type {Promise<void>} */
  #parseQueue = Promise.resolve();

  /** @type {boolean} */
  #destroyed = false;

  /** @type {number} */
  #maxStreamBytes;

  /** @type {number} */
  #maxReportedGaps;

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
   * @returns {void} - No return value.
   */
  #handleStreamStart = (payload) => {
    if (this.#destroyed) return;

    let parsed;
    try {
      parsed = assertStreamStart(payload);
    } catch (error) {
      this.#emitError('', 'invalid-start', 'Malformed "stream-start" event.', error);
      return;
    }

    const { id, event, total, size } = parsed;

    if (this.#streams.has(id)) {
      this.#failStream(id, 'restarted', 'A new transfer reused this id before it finished.');
    }

    // The server announces the final size up front, so a payload that can never
    // fit the limit is refused before a single byte is buffered.
    if (size !== undefined && size > this.#maxStreamBytes) {
      this.#failedCount += 1;
      this.#emitError(
        id,
        'limit-exceeded',
        `announced size (${size}) exceeds the ${this.#maxStreamBytes} bytes limit.`,
      );
      return;
    }

    const now = Date.now();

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

    this.#emit('stream:start', {
      id,
      event,
      total,
      expectedBytes: size,
      startedAt: now,
      pending: this.#streams.size,
    });
  };

  /**
   * Handles the `stream-chunk` event.
   *
   * @param {unknown} payload - Raw payload emitted by the server.
   * @returns {void} - No return value.
   */
  #handleStreamChunk = (payload) => {
    if (this.#destroyed) return;

    let parsed;
    try {
      parsed = assertStreamChunk(payload);
    } catch (error) {
      this.#emitError('', 'invalid-chunk', 'Malformed "stream-chunk" event.', error);
      return;
    }

    const { id, index, data } = parsed;
    const stream = this.#streams.get(id);
    if (!stream) return;

    // A chunk outside the announced range would create a sparse array and let a
    // single malformed packet allocate an unbounded amount of memory.
    if (index >= stream.total) {
      this.#failStream(
        id,
        'out-of-range',
        `chunk index ${index} is out of range (total: ${stream.total}).`,
      );
      return;
    }

    const bytes = byteLength(data);
    const isDuplicate = stream.sizes[index] !== undefined;
    const nextBytes = stream.receivedBytes - (isDuplicate ? stream.sizes[index] : 0) + bytes;

    if (nextBytes > this.#maxStreamBytes) {
      this.#failStream(
        id,
        'limit-exceeded',
        `payload exceeded the ${this.#maxStreamBytes} bytes limit.`,
      );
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

    // `stream:chunk` fires once per network packet, so the payload is only
    // built when a plugin is actually listening.
    if (this.listenerCount('stream:chunk') === 0) return;

    this.#emit('stream:chunk', {
      id,
      index,
      bytes,
      receivedChunks: stream.receivedChunks,
      total: stream.total,
      receivedBytes: stream.receivedBytes,
      progress: stream.receivedChunks / stream.total,
      duplicate: isDuplicate,
    });
  };

  /**
   * Handles the `stream-end` event.
   *
   * @param {unknown} payload - Raw payload emitted by the server.
   * @returns {void} - No return value.
   */
  #handleStreamEnd = (payload) => {
    if (this.#destroyed) return;

    let end;
    try {
      end = assertStreamEnd(payload);
    } catch (error) {
      this.#emitError('', 'invalid-end', 'Malformed "stream-end" event.', error);
      return;
    }

    const { id, hash } = end;
    const stream = this.#streams.get(id);
    if (!stream) {
      this.#emitError(id, 'unknown-stream', 'no transfer is buffered under this id.');
      return;
    }

    if (stream.receivedChunks !== stream.total) {
      this.#failStream(id, 'incomplete-stream', 'Missing one or more chunks.');
      return;
    }

    let expectedHash;
    try {
      expectedHash = assertNonEmptyString(hash, 'stream-end.hash');
      if (!/^[a-f0-9]{64}$/.test(expectedHash)) throw new TypeError('Invalid SHA-256 digest.');
    } catch (error) {
      this.#failStream(id, 'invalid-end', 'Missing or malformed SHA-256 digest.', error);
      return;
    }

    this.#streams.delete(id);
    const parser = this.#resolveParser(stream.event);

    /** @type {StreamParserContext} */
    const context = {
      id,
      event: stream.event,
      total: stream.total,
      receivedBytes: stream.receivedBytes,
      durationMs: Date.now() - stream.startedAt,
    };

    this.#enqueue(() =>
      this.#finishStream(stream, stream.parts.join(''), expectedHash, parser, context),
    );
  };

  /**
   * Runs the parser and replays the result to the local listeners.
   *
   * Never throws: every failure becomes a `stream:error` event, so the parse
   * queue is never left in a rejected state.
   *
   * @param {PendingStream} stream - Transfer that just finished.
   * @param {string} raw - Reassembled payload.
   * @param {string} expectedHash - Server SHA-256 digest.
   * @param {StreamParser} parser - Parser resolved for this event name.
   * @param {StreamParserContext} context - Metadata handed to the parser.
   * @returns {Promise<void>} Resolves once the listeners were notified.
   * @since — v1.29.14
   */
  async #finishStream(stream, raw, expectedHash, parser, context) {
    if (this.#destroyed) return;
    let actualHash;
    try {
      if (/[\uD800-\uDFFF]/u.test(raw)) throw new TypeError('Invalid Unicode payload.');
      actualHash = await hashText(raw, 'SHA-256');
    } catch (error) {
      if (this.#destroyed) return;
      this.#failedCount += 1;
      this.#emitError(context.id, 'hash-error', 'Cannot verify the payload.', error);
      return;
    }
    if (this.#destroyed) return;
    if (actualHash !== expectedHash) {
      this.#failedCount += 1;
      this.#emitError(
        context.id,
        'hash-mismatch',
        'Payload SHA-256 differs from the server digest.',
      );
      return;
    }

    let data;
    try {
      data = await parser(raw, context);
    } catch (error) {
      this.#failedCount += 1;
      this.#emitError(
        context.id,
        'parse-error',
        `the "${context.event}" parser rejected the payload.`,
        error,
      );
      return;
    }

    // `destroy()` may have run while an async parser was pending.
    if (this.#destroyed) return;

    this.#completedCount += 1;

    this.#emit('stream:end', {
      id: context.id,
      event: stream.event,
      total: stream.total,
      receivedBytes: stream.receivedBytes,
      durationMs: Date.now() - stream.startedAt,
      parser: parser.name || 'anonymous',
      data,
    });

    // Dispatch to the local listeners only. `socket.emit` would send the
    // payload back to the server instead of notifying this tab.
    for (const listener of this.#socket.listeners(stream.event)) {
      try {
        listener(data);
      } catch (error) {
        this.log('error', `[stream] A "${stream.event}" listener threw.`, error);
      }
    }
  }

  /**
   * Picks the parser for an event name.
   *
   * Resolution order: exact match, then the `'*'` wildcard, then `JSON.parse`.
   *
   * @param {string} event - Event name that will be replayed.
   * @returns {StreamParser} The parser to use.
   * @since — v1.29.14
   */
  #resolveParser(event) {
    return (
      this.#parsers.get(event) ?? this.#parsers.get(STREAM_PARSER_WILDCARD) ?? DEFAULT_STREAM_PARSER
    );
  }

  /**
   * Serializes the parsers so async ones cannot reorder the dispatches.
   *
   * @param {() => Promise<void>} task - Work to run after the previous parse.
   * @returns {void} - No return value.
   * @since — v1.29.14
   */
  #enqueue(task) {
    this.#parseQueue = this.#parseQueue.then(task, task);
  }
  /**
   * Emits an event without letting a broken plugin break the socket handler.
   *
   * @param {string} name - Event name.
   * @param {unknown} payload - Event payload.
   * @returns {void} - No return value.
   * @since — v1.29.14
   */
  #emit(name, payload) {
    try {
      this.emit(name, payload);
    } catch (error) {
      this.log('error', `[stream] A "${name}" listener threw.`, error);
    }
  }

  /**
   * Emits `stream:error` and records the failure.
   *
   * @param {string} id - Transfer id, or an empty string when unknown.
   * @param {StreamErrorCode} code - Machine readable reason.
   * @param {string} message - Human readable reason.
   * @param {unknown} [cause] - Original error, when there is one.
   * @returns {void} - No return value.
   * @since — v1.29.14
   */
  #emitError(id, code, message, cause) {
    this.log('error', `[stream] Transfer "${id}" was discarded: ${message}`);
    this.#emit('stream:error', { id, code, message, cause });
  }

  /**
   * Drops a pending transfer and records the failure.
   *
   * @param {string} id - Transfer id.
   * @param {StreamErrorCode} code - Machine readable reason.
   * @param {string} message - Human readable reason.
   * @param {unknown} [cause] - Original error, when there is one.
   * @returns {void} - No return value.
   * @since — v1.29.14
   */
  #failStream(id, code, message, cause) {
    this.#streams.delete(id);
    this.#failedCount += 1;
    this.#emitError(id, code, message, cause);
  }

  /**
   * Builds an immutable snapshot of a pending transfer.
   *
   * @param {string} id - Transfer id.
   * @param {PendingStream} stream - Transfer state.
   * @returns {StreamSnapshot} A detached copy, safe to mutate.
   * @since — v1.29.14
   */
  #toSnapshot(id, stream) {
    const now = Date.now();
    /** @type {number[]} */
    const missingIndexes = [];
    let missingIndexesTruncated = false;

    for (let index = 0; index < stream.total; index += 1) {
      if (stream.parts[index] !== undefined) continue;

      if (missingIndexes.length >= this.#maxReportedGaps) {
        missingIndexesTruncated = true;
        break;
      }

      missingIndexes.push(index);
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
      missingIndexesTruncated,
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
      logConfigChanges: options.logConfigChanges,
      useLogTimestamp: options.useLogTimestamp ?? false,
      formatLogTimestamp: options.formatLogTimestamp ?? null,
    });

    this.#socket = assertSocket(socket);
    this.#socketNames = resolveEventNames(socketNames);

    this.#maxStreamBytes = assertMaxStreamBytes(options.maxStreamBytes ?? Infinity);
    this.#maxReportedGaps = assertMaxReportedGaps(options.maxReportedGaps ?? Infinity);
    this.#parsers = resolveParsers(options.parsers ?? {});

    this.#socket.on(this.#socketNames.streamStart, this.#handleStreamStart);
    this.#socket.on(this.#socketNames.streamChunk, this.#handleStreamChunk);
    this.#socket.on(this.#socketNames.streamEnd, this.#handleStreamEnd);
  }

  /**
   * Maximum amount of UTF-8 bytes a single reassembled payload may reach.
   *
   * @returns {number} The configured limit, or `Infinity` when unlimited.
   * @since — v1.29.14
   */
  get maxStreamBytes() {
    return this.#maxStreamBytes;
  }

  /**
   * Updates the byte limit. Transfers already in memory are not revalidated.
   *
   * @param {number} value - New limit in bytes. Use `Infinity` to disable it.
   * @throws {RangeError} When `value` is not a number greater than or equal to zero.
   * @since — v1.29.14
   */
  set maxStreamBytes(value) {
    this.#maxStreamBytes = assertMaxStreamBytes(value);
  }

  /**
   * Lists every transfer that is still being received.
   *
   * @returns {StreamSnapshot[]} One snapshot per pending transfer.
   * @since — v1.29.14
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
   * @since — v1.29.14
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
   * @since — v1.29.14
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
   * @since — v1.29.14
   */
  abortStream(id) {
    assertNonEmptyString(id, 'id');

    const stream = this.#streams.get(id);
    if (!stream) return false;

    this.#streams.delete(id);
    this.#abortedCount += 1;

    this.#emit('stream:abort', {
      id,
      reason: 'aborted by the caller.',
      receivedChunks: stream.receivedChunks,
      total: stream.total,
    });

    return true;
  }

  /**
   * Drops every pending transfer without touching the socket listeners.
   *
   * @returns {number} Amount of dropped transfers.
   * @since — v1.29.14
   */
  clearStreams() {
    if (this.#streams.size === 0) return 0;

    const ids = [...this.#streams.keys()];
    this.#streams.clear();
    this.#emit('stream:clear', { amount: ids.length, ids });

    return ids.length;
  }

  /**
   * Registers (or replaces) the parser of an event name.
   *
   * @param {string} event - Event name, or `'*'` to set the fallback parser.
   * @param {StreamParser} parser - Function that converts the raw payload.
   * @returns {this} The same instance, to allow chaining.
   * @throws {TypeError} When `event` is not a non-empty string.
   * @throws {TypeError} When `parser` is not a function.
   * @since — v1.29.14
   */
  registerParser(event, parser) {
    assertNonEmptyString(event, 'event');

    if (typeof parser !== 'function') {
      throw new TypeError('"parser" must be a function.');
    }

    this.#parsers.set(event, parser);
    return this;
  }

  /**
   * Removes the parser of an event name.
   *
   * @param {string} event - Event name, or `'*'` to remove the fallback parser.
   * @returns {boolean} `true` when a parser was removed.
   * @throws {TypeError} When `event` is not a non-empty string.
   * @since — v1.29.14
   */
  unregisterParser(event) {
    assertNonEmptyString(event, 'event');
    return this.#parsers.delete(event);
  }

  /**
   * Registered parsers, keyed by event name.
   *
   * @returns {Map<string, StreamParser>} A defensive copy, safe to mutate.
   * @since — v1.29.14
   */
  get parsers() {
    return new Map(this.#parsers);
  }

  /**
   * Resolves once every queued parser has settled.
   *
   * Useful for tests and for `beforeunload` handlers that need to know whether
   * a payload is still being decoded.
   *
   * @returns {Promise<void>} Resolves when the queue is empty.
   * @since — v1.29.14
   */
  async flush() {
    await this.#parseQueue;
  }

  /**
   * Maximum amount of missing chunk positions listed by `StreamSnapshot.missingIndexes`.
   *
   * @returns {number} The configured limit, or `Infinity` when unlimited.
   * @since — v1.29.14
   */
  get maxReportedGaps() {
    return this.#maxReportedGaps;
  }

  /**
   * Updates the gap limit. Already built snapshots are not affected.
   *
   * @param {number} value - New limit. Use `Infinity` to list every gap.
   * @throws {RangeError} When `value` is not a non-negative integer or `Infinity`.
   * @since — v1.29.14
   */
  set maxReportedGaps(value) {
    this.#maxReportedGaps = assertMaxReportedGaps(value);
  }

  /**
   * Resolved event names, as used by the socket listeners.
   *
   * @returns {EventNames} A defensive copy, safe to mutate.
   * @since — v1.29.14
   */
  get socketNames() {
    return { ...this.#socketNames };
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
   * Amount of transfers that started but did not finish yet.
   *
   * @returns {number} Number of buffered, incomplete transfers.
   * @since — v1.29.14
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
   * @returns {void} - No return value.
   * @since — v1.29.14
   */
  destroy() {
    if (this.#destroyed) return;
    this.#destroyed = true;

    this.#socket.off(this.#socketNames.streamStart, this.#handleStreamStart);
    this.#socket.off(this.#socketNames.streamChunk, this.#handleStreamChunk);
    this.#socket.off(this.#socketNames.streamEnd, this.#handleStreamEnd);

    const dropped = this.#streams.size;
    this.#streams.clear();

    this.#emit('stream:destroy', {
      dropped,
      started: this.#startedCount,
      completed: this.#completedCount,
      failed: this.#failedCount,
      aborted: this.#abortedCount,
    });
  }
}

export default TinySocketStreamClient;
