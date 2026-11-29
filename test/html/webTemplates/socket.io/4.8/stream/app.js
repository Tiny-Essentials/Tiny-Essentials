import TinySocketStreamServer from '/src/v1/webTemplates/socket.io/4.8/stream/Server.mjs';
import TinySocketStreamClient from '/src/v1/webTemplates/socket.io/4.8/stream/Client.mjs';

/** @type {HTMLPreElement} */
const output = document.getElementById('output');
const statusEl = document.getElementById('instance-status');
const chunkSizeInput = document.getElementById('chunk-size');
const thresholdInput = document.getElementById('threshold');
const dataInput = document.getElementById('input-data');

/**
 * Minimal in-memory socket shared by the client and the server.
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

  emit(event, payload) {
    for (const listener of this.listeners(event)) listener(payload);
  }
}

/** @type {TinySocketStreamServer | null} */
let server = null;
/** @type {TinySocketStreamClient | null} */
let client = null;
/** @type {FakeSocket | null} */
let socket = null;

/**
 * Appends a line to the visual console.
 *
 * @param {string} message - The message to display.
 * @param {'ok' | 'err' | 'info'} [level='info'] - The severity level.
 * @returns {void}
 */
function log(message, level = 'info') {
  const time = new Date().toLocaleTimeString();
  const prefix = { ok: '[OK]', err: '[ERR]', info: '[..]' }[level];
  output.textContent += `\n${time} ${prefix} ${message}`;
  output.scrollTop = output.scrollHeight;
}

/**
 * Sets the instance status text and color.
 *
 * @param {string} text - The status text.
 * @param {'ok' | 'err'} [level='ok'] - The status level.
 * @returns {void}
 */
function setStatus(text, level = 'ok') {
  statusEl.textContent = `Status: ${text}`;
  statusEl.className = `status ${level}`;
}

document.getElementById('btn-construct').addEventListener('click', () => {
  try {
    client?.destroy();
    server?.destroy();

    socket = new FakeSocket();
    const chunkSize = Math.max(1, Number(chunkSizeInput.value) || 16);
    const threshold = Math.max(0, Number(thresholdInput.value) || 0);

    server = new TinySocketStreamServer({ threshold, chunkSize });
    client = new TinySocketStreamClient(socket);

    client.on('stream:start', (event) =>
      log(`stream:start ${event.id} (${event.total} chunks)`, 'info'),
    );
    client.on('stream:end', (event) => log(`stream:end ${event.id} via ${event.parser}`, 'ok'));
    client.on('stream:error', (event) =>
      log(`stream:error ${event.code}: ${event.message}`, 'err'),
    );

    socket.on('message', (data) => log(`message received: ${JSON.stringify(data)}`, 'ok'));

    setStatus('instantiated', 'ok');
    log(`Client + server created (chunkSize=${chunkSize}, threshold=${threshold}).`, 'ok');
  } catch (error) {
    setStatus('error', 'err');
    log(`Constructor threw: ${error.message}`, 'err');
  }
});

document.getElementById('btn-send').addEventListener('click', async () => {
  if (!server || !socket) {
    log('No instance. Click "Instantiate client + server" first.', 'err');
    return;
  }

  try {
    const result = await server.emitStreamed(socket.emit.bind(socket), 'message', {
      text: dataInput.value,
    });
    log(`emitStreamed -> streamed=${result.streamed} chunks=${result.chunks}`, 'info');
  } catch (error) {
    log(`emitStreamed() threw: ${error.message}`, 'err');
  }
});

document.getElementById('btn-clear').addEventListener('click', () => {
  output.textContent = '';
});
