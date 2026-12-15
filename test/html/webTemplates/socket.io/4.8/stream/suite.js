/**
 * Exercise separate send and receive paths without sharing any packet objects.
 * @param {object} mod Stream constructors and a socket implementation.
 * @returns {Promise<Array<{group:string}|{name:string,pass:boolean,message:string}>>} Check results.
 */
export default async function runSuite({ Sender, Receiver, Socket }) {
  const results = [];
  // SHA-256 of the UTF-8 bytes of JSON.stringify('abcdef🌍'), checked with sha256sum.
  const digest = '4a69c5637ddef20d31a755ef5bda058433b9fd13cb4afe6d8920f71f48c8e085';
  const value = 'abcdef🌍';
  const endpoint = () => {
    const socket = new Socket();
    const events = [];
    const sender = new Sender({ threshold: 0, chunkSize: 8 });
    const receiver = new Receiver(
      socket,
      {},
      {
        parsers: {
          item(raw) {
            events.push('parse');
            return JSON.parse(raw);
          },
        },
      },
    );
    receiver.on('stream:error', ({ code }) => events.push(code));
    receiver.on('stream:end', () => events.push('end'));
    socket.on('item', (data) => events.push(data));
    return { socket, sender, receiver, events };
  };
  const client = endpoint();
  const server = endpoint();
  try {
    for (const [group, from, to] of [
      ['Server → Client', server, client],
      ['Client → Server', client, server],
    ]) {
      results.push({ group });
      for (const [name, error] of [
        ['Original payload', null],
        ['Same-size edit', 'hash-mismatch'],
        ['Changed hash', 'hash-mismatch'],
        ['Missing hash', 'invalid-end'],
        ['Malformed hash', 'invalid-end'],
        ['Lost chunk', 'incomplete-stream'],
        ['Recovery after rejection', null],
      ]) {
        from.events.length = to.events.length = 0;
        let hash;
        try {
          const result = await from.sender.emitStreamed(
            (event, packet) => {
              const copy = JSON.parse(JSON.stringify(packet));
              if (event === 'stream-chunk' && copy.index === 0) {
                if (name === 'Same-size edit') copy.data = copy.data.replace('a', 'z');
                if (name === 'Lost chunk') return;
              }
              if (event === 'stream-end') {
                hash = copy.hash;
                if (name === 'Changed hash') copy.hash = '0'.repeat(64);
                if (name === 'Missing hash') delete copy.hash;
                if (name === 'Malformed hash') copy.hash = 'xyz';
              }
              to.socket.emit(event, copy);
            },
            'item',
            value,
          );
          await Promise.all([to.receiver.flush(), from.receiver.flush()]);
          const expected = error ? [error] : ['parse', 'end', value];
          const pass =
            result.streamed &&
            hash === digest &&
            !from.events.length &&
            to.receiver.getReport().pending === 0 &&
            JSON.stringify(to.events) === JSON.stringify(expected);
          results.push({
            name,
            pass,
            message: pass
              ? ''
              : JSON.stringify({ hash, expected, received: to.events, echo: from.events }),
          });
        } catch (error) {
          results.push({ name, pass: false, message: error.message });
        }
      }
    }
  } finally {
    for (const side of [client, server]) {
      side.receiver.destroy();
      side.sender.destroy();
    }
  }
  return results;
}
