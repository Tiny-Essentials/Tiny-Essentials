/**
 * @template T
 * @typedef {Object} ValidationResult
 * @property {string|null} error - The error message if validation failed.
 * @property {T} [data]
 */

/**
 * @typedef {import('stream').Readable} Readable
 * @typedef {typeof import('stream').Readable} ConstructorReadable
 */

/**
 * @typedef {import('file-type').FileTypeResult} FileTypeResult
 */

/**
 * LAYER 1: Fast Binary Validation (Magic Numbers)
 * Validates if the file header matches expected media categories.
 *
 * `file-type@22.0.2` npm package.
 *
 * @param {Object} options - Configuration for `validateMagicNumbers`.
 * @param {Buffer} options.buffer - The raw file buffer from the upload.
 * @param {'image' | 'audio' | 'video'} options.expectedType - The expected media category.
 * @param {(buffer: Uint8Array | ArrayBuffer) => Promise<FileTypeResult | undefined>} options.fileTypeFromBuffer - File type from buffer used by `validateMagicNumbers`.
 * @returns {Promise<string>} Resolves with the confirmed MIME type if valid.
 * @throws {Error} If the file signature does not match the expected type.
 * @since — v1.29.0
 */
export async function validateMagicNumbers({ buffer, expectedType, fileTypeFromBuffer }) {
  const detected = await fileTypeFromBuffer(buffer);

  if (!detected) {
    throw new Error('File signature could not be identified (Unknown Magic Numbers).');
  }

  const mime = detected.mime;
  const isTypeValid = {
    image: mime.startsWith('image/'),
    audio: mime.startsWith('audio/'),
    video: mime.startsWith('video/') || mime === 'application/x-mpegurl', // Handles some streaming formats
  };

  if (!isTypeValid[expectedType]) {
    throw new Error(`Security Alert: File disguised as ${expectedType}. Actual MIME type: ${mime}`);
  }

  return mime;
}

/**
 * @typedef {import('sharp').SharpConstructor} SharpConstructor
 * @typedef {import('sharp').Sharp} Sharp
 * @typedef {import('sharp').Metadata} SharpMetadata
 */

/**
 * LAYER 2 (IMAGE): Structural and metadata validation for images.
 * Decodes pixels on a separate pipeline to verify image readability.
 *
 * `sharp@0.35.4` npm package.
 *
 * @param {Object} options - Configuration for `validateImage`.
 * @param {Buffer} options.buffer - The raw image buffer.
 * @param {SharpConstructor} options.Sharp - Sharp used by `validateImage`.
 * @returns {Promise<ValidationResult<{ data: Sharp; metadata: SharpMetadata }>>} The validation outcome.
 * @since — v1.29.0
 */
export async function validateImage({ buffer, Sharp }) {
  try {
    // Metadata alone can succeed even when the image payload is truncated.
    await Sharp(buffer, { animated: true }).stats();
    const data = Sharp(buffer);
    const metadata = await data.metadata();

    return { error: null, data: { data, metadata } };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Unknown Error',
    };
  }
}

/**
 * @typedef {import('music-metadata').IAudioMetadata} IAudioMetadata
 * @typedef {import('music-metadata').IFileInfo} IFileInfo
 * @typedef {import('music-metadata').IOptions} IOptions
 */

/**
 * LAYER 2 (AUDIO/VIDEO): Deep validation for audio files using native JS metadata parsing.
 * Validates audio headers, durations, and container integrity without external tools.
 *
 * `music-metadata@11.15.0` npm package.
 *
 * @param {Object} options - Configuration for `validateAudioVideo`.
 * @param {Buffer} options.buffer - The raw media buffer.
 * @param {(stream: Readable, fileInfo?: IFileInfo | string, options?: IOptions) => Promise<IAudioMetadata>} [options.parseStream] - Parse stream used by `validateAudioVideo`.
 * @param {(uint8Array: Uint8Array<ArrayBufferLike>, fileInfo?: IFileInfo | string, options?: IOptions) => Promise<IAudioMetadata>} [options.parseBuffer] - Parse buffer used by `validateAudioVideo`.
 * @param {ConstructorReadable} [options.Readable] - Readable used by `validateAudioVideo`.
 * @returns {Promise<ValidationResult<IAudioMetadata>>} The validation outcome.
 * @since — v1.29.0
 */
export async function validateAudioVideo({ buffer, parseBuffer, parseStream, Readable }) {
  try {
    const metadata = parseBuffer
      ? await parseBuffer(buffer)
      : parseStream && Readable
        ? await parseStream(Readable.from([buffer], { objectMode: false }), { size: buffer.length })
        : null;
    const format = metadata?.format;
    if (!metadata || !format || !Number.isFinite(format.duration) || (format.duration ?? 0) <= 0) {
      throw new Error('Expected a finite positive media duration.');
    }
    if (
      !format.hasAudio &&
      !format.hasVideo &&
      !format.trackInfo?.some((track) => track.audio || track.video)
    ) {
      throw new Error('No audio or video stream was detected.');
    }

    return { error: null, data: metadata };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Unknown Error',
    };
  }
}
