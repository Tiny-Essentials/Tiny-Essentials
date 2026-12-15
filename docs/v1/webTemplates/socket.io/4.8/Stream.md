# 🔌 Socket.io Stream (4.8)

> 🏷️ **Since v1.29.14**

> Split large Socket.io payloads into small `stream-start` / `stream-chunk` / `stream-end` events so a single packet never blocks the tab or exceeds the transport limit.

---

## 📖 Table of Contents

- [What Is This?](#-what-is-this)
- [Why Would I Use This?](#-why-would-i-use-this)
- [How It Works](#-how-it-works)
- [Quick Start](#-quick-start)
- [Server API](#️-server-api)
  - [`new TinySocketStreamServer(options)`](#new-tinysocketstreamserveroptions)
  - [`server.emitStreamed(emit, eventName, data, options?)`](#serveremitstreamedemit-eventname-data-options)
  - [`server.createStreamEmit(emit, options?)`](#servercreatestreamemitemit-options)
  - [`server.createStreamBroadcast(broadcast, options?)`](#servercreatestreambroadcastbroadcast-options)
  - [`server.createStreamBroadcastAll(io?, options?)`](#servercreatestreambroadcastallio-options)
  - [Serializers](#serializers)
- [Client API](#-client-api)
  - [`new TinySocketStreamClient(socket, socketNames?, options?)`](#new-tinysocketstreamclientsocket-socketnames-options)
  - [Events](#events)
  - [Diagnostics](#diagnostics)
- [Practical Examples](#-practical-examples)
- [Best Practices](#-best-practices)

---

## 🎯 What Is This?

Socket.io serializes the whole packet on the server and parses it back on the client, both on the main thread. A multi-megabyte message freezes the tab while that happens, and it also blows past the 1 MB `maxHttpBufferSize` that Socket (and most proxies) enforce per packet.

This module splits the payload into small chunks on the server and reassembles them on the client:

```text
  server                                        client
  ──────                                        ──────
  stream-start  { id, event, total, size }  ──▶  buffer
  stream-chunk  { id, index, data }         ──▶  buffer
  stream-chunk  { id, index, data }         ──▶  buffer
  stream-end    { id }                      ──▶  parse + dispatch
```

Small payloads are sent untouched, so the chunked path is only paid for by the messages that actually need it.

---

## 💡 Why Would I Use This?

| Problem                                   | How this helps                                                        |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `MaxPayload` / `maxHttpBufferSize` errors | Every packet stays far below the transport limit.                     |
| Frozen tab while a big message is parsed  | The client reassembles a string and parses it once, off the hot path. |
| No visibility into large transfers        | `stream:*` events expose progress, byte counts and errors.            |
| Custom binary/JSON formats                | Pluggable serializers and parsers per event name.                     |

---

## 🧠 How It Works

The server exposes a small protocol on top of three events, configurable through `eventNames` / `socketNames`:

| Event          | Direction       | Payload                       |
| -------------- | --------------- | ----------------------------- |
| `stream-start` | server → client | `{ id, event, total, size? }` |
| `stream-chunk` | server → client | `{ id, index, data }`         |
| `stream-end`   | server → client | `{ id }`                      |

`TinySocketStreamClient` listens to those three events, buffers the chunks and, once the payload is complete, parses it and replays it to the local listeners of the original event name — so the rest of the application keeps using plain `socket.on('some-event', handler)`.

---

## 🚀 Quick Start

```javascript
// server.js
import { Server } from 'socket.io';
import TinySocketStreamServer from 'tiny-essentials/webTemplates/socket.io/4.8/stream/Server';

const io = new Server(httpServer);
const stream = new TinySocketStreamServer({ io });
const broadcastAll = stream.createStreamBroadcastAll();

app.get('/history', async (req, res) => {
  // Small payloads go out untouched, large ones are chunked automatically.
  await broadcastAll('history', await loadHistory());
  res.sendStatus(204);
});
```

```javascript
// client.js
import { io } from 'socket.io-client';
import TinySocketStreamClient from 'tiny-essentials/webTemplates/socket.io/4.8/stream/Client';

const socket = io();
const stream = new TinySocketStreamClient(socket);

// Nothing changes for the consumer: the payload is already reassembled.
socket.on('history', (history) => render(history));
```

---

## 🖥️ Server API

### `new TinySocketStreamServer(options)`

| Option               | Type                               | Default                                   | Description                                         |
| -------------------- | ---------------------------------- | ----------------------------------------- | --------------------------------------------------- |
| `threshold`          | `number`                           | `256 * 1024`                              | Payloads above this size (bytes) are chunked.       |
| `chunkSize`          | `number`                           | `64 * 1024`                               | Size of each chunk, in characters.                  |
| `eventNames`         | `Partial<EventNames>`              | `{ streamStart, streamChunk, streamEnd }` | Overrides for the protocol event names.             |
| `serializers`        | `Record<string, StreamSerializer>` | `{}`                                      | Serializer per event name. `'*'` sets the fallback. |
| `io`                 | `EmitTarget`                       | —                                         | Default target for `createStreamBroadcastAll`.      |
| `debugMode`          | `boolean`                          | `false`                                   | Enables internal debug logging.                     |
| `useLogColors`       | `boolean`                          | `false`                                   | Enables log color support.                          |
| `useLogTimestamp`    | `boolean`                          | `false`                                   | Prepends a timestamp to every log entry.            |
| `formatLogTimestamp` | `LogTimestampFormatter`            | `null`                                    | Custom timestamp formatter.                         |
| `logger`             | `Partial<Console>`                 | `console`                                 | Custom logger.                                      |

> `TinySocketStreamServer` extends `TinyDebugger`, so it is an `EventEmitter` and exposes `log()`, `debugMode`, `useLogColors`, `useLogTimestamp` and `formatLogTimestamp` exactly like the client.

### `server.emitStreamed(emit, eventName, data, options?)`

Emits an event, splitting the payload when it is too large. Returns a `StreamResult`:

```javascript
const result = await stream.emitStreamed(socket.emit.bind(socket), 'message', payload);
// { streamed: true, id: '…', size: 1048576, chunks: 16 }
```

| Option       | Type                    | Description                                        |
| ------------ | ----------------------- | -------------------------------------------------- |
| `threshold`  | `number`                | Overrides the instance threshold for this call.    |
| `chunkSize`  | `number`                | Overrides the instance chunk size for this call.   |
| `streamId`   | `string`                | Explicit transfer id. Defaults to a random UUID.   |
| `signal`     | `AbortSignal`           | Cancels the transfer between chunks.               |
| `serializer` | `StreamSerializer`      | Overrides the registered serializer for this call. |
| `onProgress` | `(sent, total) => void` | Called after each chunk.                           |

### `server.createStreamEmit(emit, options?)`

Wraps any `(eventName, payload) => void` sink so it streams large payloads. This is the universal form; every other factory is a specialization of it.

```javascript
const send = stream.createStreamEmit(io.emit.bind(io));
await send('message', payload);
```

### `server.createStreamBroadcast(broadcast, options?)`

Wraps a room broadcaster `(roomId, eventName, payload) => void`:

```javascript
const broadcast = stream.createStreamBroadcast((room, event, payload) =>
  io.to(room).emit(event, payload),
);
await broadcast('lobby', 'message', payload);
```

### `server.createStreamBroadcastAll(io?, options?)`

Shorthand for `createStreamEmit((event, payload) => io.emit(event, payload))`. Uses the `io` given to the constructor when omitted.

### Serializers

A serializer converts the payload into the string that will be sliced into chunks. It must be synchronous, because the total size is announced up front in `stream-start`.

```javascript
const stream = new TinySocketStreamServer({
  serializers: {
    '*': (data) => JSON.stringify(data),
    csv: (rows) => rows.map((row) => row.join(',')).join('\n'),
  },
});
```

---

## 🧩 Client API

### `new TinySocketStreamClient(socket, socketNames?, options?)`

| Option            | Type                           | Default    | Description                                                               |
| ----------------- | ------------------------------ | ---------- | ------------------------------------------------------------------------- |
| `debugMode`       | `boolean`                      | `false`    | Enables internal debug logging.                                           |
| `useLogColors`    | `boolean`                      | `false`    | Enables log color support.                                                |
| `logger`          | `Partial<Console>`             | `console`  | Custom logger.                                                            |
| `maxStreamBytes`  | `number`                       | `Infinity` | Maximum size of a single reassembled payload.                             |
| `maxReportedGaps` | `number`                       | `Infinity` | Maximum amount of missing positions listed by `getStream()`.              |
| `parsers`         | `Record<string, StreamParser>` | `{}`       | Parser per event name. `'*'` sets the fallback. Defaults to `JSON.parse`. |

### Events

| Event            | Payload                                                                           |
| ---------------- | --------------------------------------------------------------------------------- |
| `stream:start`   | `{ id, event, total, expectedBytes, startedAt, pending }`                         |
| `stream:chunk`   | `{ id, index, bytes, receivedChunks, total, receivedBytes, progress, duplicate }` |
| `stream:end`     | `{ id, event, total, receivedBytes, durationMs, data, parser }`                   |
| `stream:error`   | `{ id, code, message, cause? }`                                                   |
| `stream:abort`   | `{ id, reason, receivedChunks, total }`                                           |
| `stream:clear`   | `{ amount, ids }`                                                                 |
| `stream:destroy` | `{ dropped, started, completed, failed, aborted }`                                |

### Diagnostics

```javascript
client.getReport(); // aggregated counters + one snapshot per pending transfer
client.getStreams(); // every pending transfer
client.getStream(id); // a single pending transfer, or null
client.pendingCount; // amount of buffered transfers
await client.flush(); // resolves once every queued parser has settled
client.destroy(); // detaches every listener and drops the buffers
```

---

## 🧪 Practical Examples

### Progress bar

```javascript
const stream = new TinySocketStreamClient(socket);

socket.on('stream:start', ({ total }) => progress.start(total));
socket.on('stream:chunk', ({ progress }) => progress.set(progress));
socket.on('stream:end', () => progress.done());
```

### Custom parser per event

```javascript
const stream = new TinySocketStreamClient(
  socket,
  {},
  {
    parsers: {
      'chat:message': (raw) => JSON.parse(raw),
      'chat:csv': (raw) => raw.split('\n').map((line) => line.split(',')),
    },
  },
);
```

---

## ✅ Best Practices

- Keep `chunkSize` well below the transport limit (the default is `64 KB`).
- Use `threshold` to avoid the chunked path for small payloads.
- Always call `client.destroy()` and `server.destroy()` when the component unmounts.
- Set `maxStreamBytes` on the client to protect against a misbehaving server.
- Register a `stream:error` listener — every failure is reported there instead of throwing.
