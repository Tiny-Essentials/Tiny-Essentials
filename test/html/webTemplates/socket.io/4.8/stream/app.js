import { EventEmitter } from 'events';
import Sender from '/src/v1/webTemplates/socket.io/4.8/stream/Server.mjs';
import Receiver from '/src/v1/webTemplates/socket.io/4.8/stream/Client.mjs';
import runSuite from './suite.js';

const mod = { Sender, Receiver, Socket: EventEmitter };
window.TinySocketStream = mod;
/** @param {string} id */
const el = (id) => /** @type {any} */ (document.getElementById(id));
let peers;

/* Configuration ------------------------------------------------------------ */
function log(message) {
  const output = el('output');
  output.textContent += message + '\n';
  output.scrollTop = output.scrollHeight;
}

function createPeer(name, options) {
  const socket = new EventEmitter();
  const sender = new Sender(options);
  const receiver = new Receiver(socket);
  receiver.on('stream:start', ({ id }) => log(name + ' started ' + id));
  receiver.on('stream:end', ({ id }) => log(name + ' verified SHA-256 for ' + id));
  receiver.on('stream:error', ({ code, message }) =>
    log(name + ' rejected ' + code + ' — ' + message),
  );
  socket.on('message', (data) => log(name + ' received ' + JSON.stringify(data)));
  return { name, socket, sender, receiver };
}

function renderPeers() {
  const status = el('instance-status');
  try {
    const options = {
      chunkSize: el('chunk-size').valueAsNumber,
      threshold: el('threshold').valueAsNumber,
    };
    for (const peer of Object.values(peers ?? {})) {
      peer.sender.destroy();
      peer.receiver.destroy();
    }
    peers = null;
    peers = { client: createPeer('Client', options), server: createPeer('Server', options) };
    status.textContent =
      'Ready · ' +
      options.chunkSize +
      ' chars per chunk · threshold ' +
      options.threshold +
      ' bytes';
    status.className = 'status ok';
  } catch (error) {
    status.textContent = error.message;
    status.className = 'status err';
  }
}

/* Manual transfer ---------------------------------------------------------- */
async function renderTransfer() {
  if (!peers) return log('Instantiate both peers first.');
  const from = peers[el('direction').value];
  const to = from === peers.client ? peers.server : peers.client;
  const fault = el('fault').value;
  el('btn-send').disabled = el('btn-construct').disabled = true;
  try {
    log(from.name + ' → ' + to.name + ' · ' + el('fault').selectedOptions[0].textContent);
    const result = await from.sender.emitStreamed(
      (event, packet) => {
        const copy = structuredClone(packet);
        if (event === 'stream-chunk' && copy.index === 0 && fault === 'edit')
          copy.data = '[' + copy.data.slice(1);
        if (event === 'stream-end') {
          log(from.name + ' SHA-256 ' + packet.hash);
          if (fault === 'wrong')
            copy.hash = (copy.hash[0] === '0' ? '1' : '0') + copy.hash.slice(1);
          if (fault === 'missing') delete copy.hash;
        }
        to.socket.emit(event, copy);
      },
      'message',
      { text: el('input-data').value },
    );
    if (!result.streamed)
      log(
        'Direct delivery without hash checks or fault injection. Set threshold to 0 and instantiate again to force streaming.',
      );
    await to.receiver.flush();
  } catch (error) {
    log(error.message);
  } finally {
    el('btn-send').disabled = el('btn-construct').disabled = false;
  }
}

/* Automated checks --------------------------------------------------------- */
async function renderSuite() {
  const list = el('results');
  const summary = el('summary');
  el('btn-suite').disabled = true;
  list.replaceChildren();
  summary.textContent = 'Checking both receivers…';
  try {
    let total = 0,
      passed = 0;
    for (const entry of await runSuite(mod)) {
      const row = document.createElement('li');
      if ('group' in entry) {
        row.textContent = entry.group;
      } else {
        total++;
        if (entry.pass) passed++;
        row.className = entry.pass ? 'ok' : 'err';
        row.textContent = (entry.pass ? 'PASS · ' : 'FAIL · ') + entry.name + ' ' + entry.message;
      }
      list.append(row);
    }
    summary.textContent = passed + ' / ' + total + ' checks passed';
  } catch (error) {
    summary.textContent = error.message;
  } finally {
    el('btn-suite').disabled = false;
  }
}

function boot() {
  el('btn-construct').addEventListener('click', renderPeers);
  el('btn-send').addEventListener('click', renderTransfer);
  el('btn-suite').addEventListener('click', renderSuite);
  el('btn-clear').addEventListener('click', () => (el('output').textContent = ''));
  renderPeers();
  renderSuite();
}
boot();
