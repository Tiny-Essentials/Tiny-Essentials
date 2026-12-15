import runSuite from '../html/webTemplates/socket.io/4.8/stream/suite.js';
import { EventEmitter } from 'node:events';
import { TestRunner, section, color } from './_helpers.mjs';

/**
 * Node.js port of the browser based Socket.io stream test environment
 * (`test/html/webTemplates/socket.io/4.8/stream`).
 *
 * The suite wires `TinySocketStreamServer` and `TinySocketStreamClient`
 * together through an in-memory fake socket, so the whole chunked protocol
 * (start / chunk / end) runs without a real Socket.io server.
 *
 * @returns {Promise<void>}
 */

const { default: TinySocketStreamServer } =
  await import('../../dist/v1/webTemplates/socket.io/4.8/stream/Server.mjs');
const { default: TinySocketStreamClient } =
  await import('../../dist/v1/webTemplates/socket.io/4.8/stream/Client.mjs');
const { default: TinyDebugger } = await import('../../dist/v1/libs/tools/TinyDebugger.mjs');

/**
 * Minimal in-memory socket that satisfies the `SocketLike` contract used by the
 * client and the `(event, payload) => void` sink used by the server.
 */
class FakeSocket {
  constructor() {
    /** @type {Map<string, Set<(...args: any[]) => void>>} */
    this.handlers = new Map();
  }

  on(event, listener) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(listener);
    return this;
  }

  off(event, listener) {
    this.handlers.get(event)?.delete(listener);
    return this;
  }

  listeners(event) {
    return [...(this.handlers.get(event) ?? [])];
  }

  /**
   * Delivers an event to every registered listener, mirroring the server sink.
   *
   * @param {string} event - Event name.
   * @param {unknown} payload - Event payload.
   * @returns {void}
   */
  emit(event, payload) {
    for (const listener of this.listeners(event)) listener(payload);
  }
}

const testTinySocketStream = async () => {
  const t = new TestRunner('TinySocketStream');
  for (const check of await runSuite({
    Sender: TinySocketStreamServer,
    Receiver: TinySocketStreamClient,
    Socket: EventEmitter,
  })) {
    if ('group' in check) section(check.group);
    else t.ok(check.pass, check.name + (check.message ? ' ' + check.message : ''));
  }

  // -------------------------------------------------------------------
  // Construction
  // -------------------------------------------------------------------
  section('TinySocketStream - construction', '🧬');
  t.equal(typeof TinySocketStreamServer, 'function', 'Server is a class');
  t.equal(typeof TinySocketStreamClient, 'function', 'Client is a class');

  const socket = new FakeSocket();
  const server = new TinySocketStreamServer({ threshold: 0, chunkSize: 8 });
  const client = new TinySocketStreamClient(socket, {}, { debugMode: false });

  t.ok(server instanceof TinySocketStreamServer, 'Server instantiates');
  t.ok(client instanceof TinySocketStreamClient, 'Client instantiates');
  t.equal(client.destroyed, false, 'Client starts alive');
  t.equal(server.destroyed, false, 'Server starts alive');

  // -------------------------------------------------------------------
  // Small payloads bypass the chunked path
  // -------------------------------------------------------------------
  section('TinySocketStream - small payload', '📦');
  const smallServer = new TinySocketStreamServer({ threshold: 1024, chunkSize: 8 });
  const smallResult = await smallServer.emitStreamed(socket.emit.bind(socket), 'small', { a: 1 });
  t.equal(smallResult.streamed, false, 'Payload under the threshold is not streamed');
  t.equal(smallResult.chunks, 1, 'A single event is emitted');

  // -------------------------------------------------------------------
  // Large payloads are chunked and reassembled
  // -------------------------------------------------------------------
  section('TinySocketStream - chunked round-trip', '🔗');
  const payload = { message: 'x'.repeat(500), list: [1, 2, 3] };
  let received = null;
  socket.on('big', (data) => {
    received = data;
  });

  const result = await server.emitStreamed(socket.emit.bind(socket), 'big', payload);
  t.equal(result.streamed, true, 'Payload above the threshold is streamed');
  t.ok(result.chunks > 1, 'More than one chunk is emitted');

  await client.flush();
  t.deepEqual(received, payload, 'Client reassembles the payload');

  const report = client.getReport();
  t.equal(report.completed, 1, 'Report counts the completed transfer');
  t.equal(report.failed, 0, 'No transfer failed');
  t.equal(report.pending, 0, 'No transfer is left pending');

  section('TinySocketStream - integrity');
  const errors = [];
  const deliveries = [];
  client.on('stream:error', ({ code }) => errors.push(code));
  client.on('stream:end', () => deliveries.push('end'));
  client.registerParser('verified', (raw) => {
    deliveries.push('parse');
    return JSON.parse(raw);
  });
  socket.on('verified', (value) => deliveries.push(value));
  // The opening quote and six letters place the surrogate pair across chunks.
  const value = 'abcdef🌍';
  for (const fault of ['edit', 'drop', 'missing', 'malformed', 'wrong']) {
    await server.emitStreamed(
      (name, packet) => {
        if (name === 'stream-chunk' && packet.index === 0) {
          if (fault === 'drop') return;
          if (fault === 'edit') packet.data = packet.data.replace('a', 'z');
        }
        if (name === 'stream-end') {
          if (fault === 'missing') delete packet.hash;
          if (fault === 'malformed') packet.hash = 'xyz';
          if (fault === 'wrong') packet.hash = '0'.repeat(64);
        }
        socket.emit(name, packet);
      },
      'verified',
      value,
    );
    await client.flush();
  }
  t.deepEqual(
    errors,
    ['hash-mismatch', 'incomplete-stream', 'invalid-end', 'invalid-end', 'hash-mismatch'],
    'Each damaged transfer reports its failure',
  );
  t.deepEqual(deliveries, [], 'No parser or listener receives unverified data');
  t.equal(client.getReport().failed, 5, 'Failures counted once');
  t.equal(client.getReport().pending, 0, 'Failed streams released');
  await server.emitStreamed(socket.emit.bind(socket), 'verified', value);
  await client.flush();
  t.deepEqual(
    deliveries,
    ['parse', 'end', value],
    'Valid Unicode survives split chunks after failures',
  );

  // -------------------------------------------------------------------
  // Custom parser
  // -------------------------------------------------------------------
  section('TinySocketStream - custom parser', '🧩');
  const parserSocket = new FakeSocket();
  const parserClient = new TinySocketStreamClient(
    parserSocket,
    {},
    { parsers: { upper: (raw) => raw.toUpperCase() } },
  );
  let upper = null;
  parserSocket.on('upper', (data) => {
    upper = data;
  });

  const parserServer = new TinySocketStreamServer({ threshold: 0, chunkSize: 4 });
  await parserServer.emitStreamed(parserSocket.emit.bind(parserSocket), 'upper', 'hello');
  await parserClient.flush();
  t.equal(upper, '"HELLO"', 'Custom parser receives the raw JSON string');

  // -------------------------------------------------------------------
  // Byte limit
  // -------------------------------------------------------------------
  section('TinySocketStream - byte limit', '🛡️');
  const limitSocket = new FakeSocket();
  const limitClient = new TinySocketStreamClient(limitSocket, {}, { maxStreamBytes: 4 });
  /** @type {string[]} */
  const limitCodes = [];
  limitClient.on('stream:error', (event) => {
    limitCodes.push(event.code);
  });

  const limitServer = new TinySocketStreamServer({ threshold: 0, chunkSize: 4 });
  await limitServer.emitStreamed(limitSocket.emit.bind(limitSocket), 'limited', 'a'.repeat(64));
  await limitClient.flush();
  t.ok(limitCodes.length > 0, 'A payload over the byte limit raises stream:error');
  t.ok(limitCodes.includes('limit-exceeded'), 'The error code is limit-exceeded');

  // -------------------------------------------------------------------
  // TinyDebugger integration
  // -------------------------------------------------------------------
  section('TinySocketStream - debugger integration', '🐞');
  /** @type {string[]} */
  const debugLines = [];
  const debugLogger = {
    log: (...args) => debugLines.push(args.join(' ')),
    info: (...args) => debugLines.push(args.join(' ')),
    warn: (...args) => debugLines.push(args.join(' ')),
    error: (...args) => debugLines.push(args.join(' ')),
    debug: (...args) => debugLines.push(args.join(' ')),
  };

  const debugSocket = new FakeSocket();
  const debugServer = new TinySocketStreamServer({
    threshold: 0,
    chunkSize: 8,
    debugMode: true,
    logger: debugLogger,
  });
  const debugClient = new TinySocketStreamClient(debugSocket, {}, { debugMode: false });

  t.ok(debugServer instanceof TinyDebugger, 'Server extends TinyDebugger');
  t.equal(debugServer.debugMode, true, 'Server forwards debugMode to TinyDebugger');
  t.equal(typeof debugServer.log, 'function', 'Server exposes log()');
  t.equal(typeof debugServer.toConsole, 'function', 'Server exposes toConsole()');

  let debugReceived = null;
  debugSocket.on('debugged', (data) => {
    debugReceived = data;
  });

  await debugServer.emitStreamed(debugSocket.emit.bind(debugSocket), 'debugged', 'y'.repeat(64));
  await debugClient.flush();

  t.equal(debugReceived, 'y'.repeat(64), 'Streaming still works with the debugger enabled');
  t.ok(
    debugLines.some((line) => line.includes('Streaming "debugged"')),
    'Server logs the chunked transfer',
  );

  debugServer.destroy();
  t.ok(
    debugLines.some((line) => line.includes('Server destroyed')),
    'Server logs the teardown',
  );
  t.deepEqual(
    debugServer.streamEventNames,
    { streamStart: 'stream-start', streamChunk: 'stream-chunk', streamEnd: 'stream-end' },
    'Server exposes the resolved event names',
  );

  // -------------------------------------------------------------------
  // Teardown
  // -------------------------------------------------------------------
  section('TinySocketStream - teardown', '🧹');
  client.destroy();
  t.equal(client.destroyed, true, 'Client reports destroyed');
  t.equal(socket.listeners('stream-start').length, 0, 'Client detaches its listeners');

  const destroyed = server.destroy();
  t.equal(server.destroyed, true, 'Server reports destroyed');
  t.equal(Array.isArray(destroyed.ids), true, 'Server destroy returns the aborted ids');

  console.log(`\n${color('gray', 'TinySocketStream test-suite finished.')}`);

  return t.summary();
};

export default testTinySocketStream;
