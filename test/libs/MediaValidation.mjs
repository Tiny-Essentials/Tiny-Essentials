import { TestRunner } from './_helpers.mjs';
import * as node from '../../dist/v1/webTemplates/media/MediaValidator/v1/Node/index.mjs';
import * as browser from '../../dist/v1/webTemplates/media/MediaValidator/v1/Browser/index.mjs';
import { Readable } from 'node:stream';

/** Exercises decoder failures and the buffer and stream adapters. */
export default async function testMediaValidation() {
  const t = new TestRunner('MediaValidator');
  const { default: Sharp } = await import('sharp');
  const { fileTypeFromBuffer } = await import('file-type');
  const buffer = await Sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  for (const api of [node, browser]) {
    const input = { buffer, inputData: new Blob([buffer]), fileTypeFromBuffer };
    t.equal(
      await api.validateMagicNumbers({ ...input, expectedType: 'image' }),
      'image/png',
      'recognizes PNG',
    );
    t.ok(
      await api.validateMagicNumbers({ ...input, expectedType: 'video' }).then(
        () => false,
        () => true,
      ),
      'rejects wrong category',
    );
  }
  t.equal(
    (await node.validateImage({ buffer, Sharp })).data.metadata.width,
    3,
    'decodes a complete image',
  );
  t.ok(
    (await node.validateImage({ buffer: buffer.subarray(0, -20), Sharp })).error,
    'rejects truncated pixels',
  );
  for (const duration of [0, -1, NaN, Infinity, undefined]) {
    const parseBuffer = async () => ({ format: { duration, hasAudio: true } });
    t.ok(
      (await node.validateAudioVideo({ buffer, parseBuffer })).error,
      'invalid duration ' + duration,
    );
  }
  t.ok(
    (
      await node.validateAudioVideo({
        buffer,
        parseBuffer: async () => ({ format: { duration: 1 } }),
      })
    ).error,
    'requires media tracks',
  );
  const { parseBuffer, parseStream } = await import('music-metadata');
  const wav = Buffer.alloc(8044);
  wav.write('RIFF');
  wav.writeUInt32LE(8036, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(8000, 40);
  for (const parser of [{ parseBuffer }, { parseStream, Readable }]) {
    t.equal(
      (await node.validateAudioVideo({ buffer: wav, ...parser })).data.format.duration,
      1,
      'reads one second of PCM',
    );
  }
  return t.summary();
}
