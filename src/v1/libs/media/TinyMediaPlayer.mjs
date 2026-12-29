import TinyDebugger from '../tools/TinyDebugger.mjs';

import {
  getMediaContentBase,
  parseMediaMetadata,
  valMediaContentMetadata,
} from '../../basics/mediaContent.mjs';
import { createCheckDestroyed } from '../utils/tools.mjs';
import { BaseMediaAdapter } from '../media/TinyMediaPlayer/index.mjs';
import { isValidObj } from '../../basics/objChecker.mjs';

const checkDestroy = createCheckDestroyed('TinyMediaPlayer');

/**
 * @typedef {import('../../basics/mediaContent.mjs').PictureDataType} PictureDataType
 * @typedef {import('../../basics/mediaContent.mjs').MediaContent<PictureDataType>} MediaContent
 * @typedef {import('../../basics/mediaContent.mjs').MediaContentBase} MediaContentBase
 * @typedef {import('../../basics/mediaContent.mjs').MediaContentMetadata<PictureDataType>} MediaContentMetadata
 * @typedef {import('../../basics/mediaContent.mjs').ParseMediaContentMetadata} ParseMediaContentMetadata
 * @typedef {import('../../basics/mediaContent.mjs').LoadingMediaProgress} LoadingMediaProgress
 * @typedef {import('../../basics/mediaContent.mjs').MediaLoadingErrorData} MediaLoadingErrorData
 * @typedef {import('../../basics/mediaContent.mjs').UnknownArtistGetter} UnknownArtistGetter
 * @typedef {import('./TinyMediaPlayer/index.mjs').ContentTimeData} ContentTimeData
 * @typedef {import('./TinyMediaPlayer/index.mjs').ContentData} ContentData
 */

/**
 * The loop configuration modes.
 * @typedef {'NONE' | 'TRACK' | 'PLAYLIST'} LoopModeType
 */

/**
 * Configuration options for initializing the TinyMediaPlayer.
 * @typedef {Object} TinyMediaPlayerOptions
 * @property {boolean} [persistVolume=false] - Whether to automatically save the volume in localStorage.
 * @property {string} [volumeStorageKey='tiny_media_player_volume'] - The specific key name used for localStorage cache.
 * @property {boolean} [repeatCurrentOnPrev=false] - If true, clicking 'previous' repeats the current track on the first click.
 * @property {boolean} [smoothPlayPauseVolume=false] - If true, volume fades smoothly during play/pause transitions.
 * @property {boolean} [smoothStopVolume=false] - If true, volume fades smoothly to zero when stopping.
 * @property {boolean} [debugMode=false] - Whether to enable internal debug logging.
 * @property {boolean} [useLogColors=false] - Whether to enable log color support.
 * @property {boolean} [logConfigChanges=false] - Log debugger initialization and setting changes in debug mode.
 * @property {boolean} [useLogTimestamp=false] - Whether to prepend a timestamp to every log entry.
 * @property {import('../tools/TinyDebugger.mjs').LogTimestampFormatter|null} [formatLogTimestamp=null] - Custom timestamp formatter.
 * @property {Partial<Console>} [logger=console] - A custom logger object (must implement console methods).
 */

/**
 * Represents a search match containing the media object and its exact playlist index.
 * @typedef {Object} SearchResult
 * @property {MediaContent} track - The matched media content.
 * @property {number} index - The current index of the track in the playlist.
 */

/**
 * Event map for {@link TinyMediaPlayer}.
 *
 * The player re-emits every event forwarded from the active adapter (for
 * example `timeupdate`, `ended`, `error`, `onReady`, ...) in addition to the
 * player-specific events listed below.
 *
 * @typedef {Object} TinyMediaPlayerEvents
 * @property {(playlist: MediaContent[]) => void} playlistUpdate - Emitted when the playlist changes.
 * @property {(index: number) => void} trackChange - Emitted when the current track index changes.
 * @property {(mode: LoopModeType) => void} loopModeChange - Emitted when the loop mode changes.
 * @property {(isRandom: boolean) => void} randomModeChange - Emitted when the random mode changes.
 * @property {(volume: number) => void} volumeChange - Emitted when the volume changes (0.0 to 1.0).
 * @property {(isMuted: boolean) => void} muteChange - Emitted when the mute state changes.
 * @property {(index: number) => void} play - Emitted when playback starts.
 * @property {(index: number) => void} pause - Emitted when playback is paused.
 * @property {(index: number) => void} stop - Emitted when playback is stopped.
 * @property {(time: number) => void} seek - Emitted when the timeline is jumped (in milliseconds).
 * @property {(value: boolean) => void} repeatCurrentOnPrevChange - Emitted when the "repeat on prev" setting changes.
 * @property {(value: boolean) => void} smoothPlayPauseVolumeChange - Emitted when the smooth play/pause volume setting changes.
 * @property {(value: boolean) => void} smoothStopVolumeChange - Emitted when the smooth stop volume setting changes.
 * @property {(value: number) => void} fadeVolumeSpeedChange - Emitted when the fade volume speed changes.
 * @property {(value: number) => void} prevClickTimeoutDurationChange - Emitted when the "repeat on prev" timeout changes.
 * @property {() => void} destroyed - Emitted when the player is destroyed.
 * @property {(data: ContentTimeData) => void} timeupdate - Re-emitted from the active adapter.
 * @property {() => void} ended - Re-emitted from the active adapter.
 * @property {(error: any) => void} error - Re-emitted from the active adapter.
 * @property {() => void} onReady - Re-emitted from the active adapter.
 */

/**
 * @type {import('../../jsdoc/EventEmitter.mjs').ITypedEventEmitter<TinyMediaPlayerEvents, typeof TinyDebugger<TinyMediaPlayerEvents>>}
 */
const TypedTinyDebugger = TinyDebugger;

/**
 * A universal media player manager capable of orchestrating multiple API adapters.
 * @since — v1.27.0
 */
class TinyMediaPlayer extends TypedTinyDebugger {
  static BaseMediaAdapter = BaseMediaAdapter;

  /**
   * @type {UnknownArtistGetter}
   * The default identifier or function used when an artist cannot be determined.
   */
  static #unknownArtist = 'Unknown Artist';

  /**
   * Gets the current value used to represent unknown artists.
   * @returns {UnknownArtistGetter} - Current value of the unknown artist.
   * @since — v1.27.0
   */
  static get unknownArtist() {
    return TinyMediaPlayer.#unknownArtist;
  }

  /**
   * Sets the value used to represent unknown artists.
   * @param {UnknownArtistGetter} value - A string or a function that returns a string.
   * @throws {TypeError} If the value is neither a string nor a function.
   * @since — v1.27.0
   */
  static set unknownArtist(value) {
    if (typeof value !== 'string' && typeof value !== 'function')
      throw new TypeError('unknownArtist must be a string or a function.');
    TinyMediaPlayer.#unknownArtist = value;
  }

  /**
   * A Static Factory Method that prepares a MediaContent object by
   * extracting metadata from an audio source.
   *
   * @param {string | HTMLMediaElement} source - A URL string or an existing Audio object.
   * @param {Partial<MediaContentBase & MediaContentMetadata> & { id?: string; weight?: number }} [defaultMetadata={}] - Optional default metadata that overrides automatic extraction.
   * @param {Partial<MediaContentBase & MediaContentMetadata> & { id?: string; weight?: number }} [metadata={}] - Optional manual metadata that overrides automatic extraction.
   * @param {ParseMediaContentMetadata} [parseFile] - Private helper to interface with parseFile.
   * @param {Object} [callbacks={}] - Callbacks for monitoring the loading process.
   * @param {(progress: LoadingMediaProgress) => void} [callbacks.onProgress] - Callback triggered on stage changes.
   * @param {(error: MediaLoadingErrorData) => void} [callbacks.onError] - Callback triggered when a non-fatal or fatal error occurs.
   * @param {boolean} [convertBase64toBlob=true] - If the image content needs to be converted directly into a high-performance Blob URL, use this method.
   * @returns {Promise<MediaContent>} A promise that resolves to a valid MediaContent object.
   * @throws {MediaLoadingError} If the preparation process fails at any stage.
   * @since — v1.27.0
   */
  static async parseContent(
    source,
    defaultMetadata,
    metadata,
    parseFile,
    callbacks,
    convertBase64toBlob,
  ) {
    return parseMediaMetadata(
      source,
      defaultMetadata,
      metadata,
      parseFile,
      callbacks,
      convertBase64toBlob,
      TinyMediaPlayer.#unknownArtist,
    );
  }

  /** @type {boolean} */
  #destroyed = false;

  /**
   * Reads the destroyed.
   * @since — v1.28.1
   */
  get destroyed() {
    return this.#destroyed;
  }

  /** @type {Set<BaseMediaAdapter>} */
  #adapters = new Set();

  /** @type {WeakMap<BaseMediaAdapter, Map<string, (...args: any[]) => any>>} */
  #adapterHandlers = new WeakMap();

  /** @type {MediaContent[]} */
  #playlist = [];

  /** @type {number} */
  #currentIndex = -1;

  /** @type {LoopModeType} */
  #loopMode = 'NONE';

  /** @type {boolean} */
  #isRandom = false;

  /** @type {boolean} */
  #isPlaying = false;

  /** @type {boolean} */
  #isMuted = false;

  /** @type {number} */
  #volume = 1.0;

  /** @type {boolean} */
  #persistVolume;

  /** @type {string} */
  #volumeStorageKey;

  /** @type {boolean} */
  #repeatCurrentOnPrev;

  /** @type {boolean} */
  #prevClickedToRepeat = false;

  /** @type {boolean} */
  #smoothPlayPauseVolume;

  /** @type {boolean} */
  #smoothStopVolume;

  /** @type {AbortController | null} */
  #fadeController = null;

  /** @type {ReturnType<typeof setTimeout> | null} */
  #prevClickTimer = null;

  /** @type {number} */
  #fadeVolumeSpeed = 300;

  /**
   * Reads the fade volume speed.
   * @returns {number} The duration (ms) of the volume fade speed.
   * @since — v1.28.5
   */
  get fadeVolumeSpeed() {
    checkDestroy(this.#destroyed);
    return this.#fadeVolumeSpeed;
  }

  /**
   * Updates the fade volume speed.
   * @param {number} value - The new duration in milliseconds.
   * @throws {TypeError} If the value is not a number.
   * @throws {RangeError} If the value is negative.
   * @since — v1.28.5
   */
  set fadeVolumeSpeed(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number') throw new TypeError('fadeVolumeSpeed must be a number.');
    if (value < 0) throw new RangeError('fadeVolumeSpeed cannot be negative.');
    this.#fadeVolumeSpeed = value;
    this.emit('fadeVolumeSpeedChange', this.#fadeVolumeSpeed);
  }

  /** @type {number} */
  #prevClickTimeoutDuration = 2000;

  /**
   * Reads the prev click timeout duration.
   * @returns {number} The duration (ms) before the prev click state resets.
   * @since — v1.28.5
   */
  get prevClickTimeoutDuration() {
    checkDestroy(this.#destroyed);
    return this.#prevClickTimeoutDuration;
  }

  /**
   * Updates the prev click timeout duration.
   * @param {number} value - The new duration in milliseconds.
   * @throws {TypeError} If the value is not a number.
   * @throws {RangeError} If the value is negative.
   * @since — v1.28.5
   */
  set prevClickTimeoutDuration(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number')
      throw new TypeError('prevClickTimeoutDuration must be a number.');
    if (value < 0) throw new RangeError('prevClickTimeoutDuration cannot be negative.');
    this.#prevClickTimeoutDuration = value;
    this.emit('prevClickTimeoutDurationChange', this.#prevClickTimeoutDuration);
  }

  /**
   * Reads the repeat current on prev.
   * @returns {boolean} True if clicking 'previous' repeats the current track on the first click.
   * @since — v1.28.5
   */
  get repeatCurrentOnPrev() {
    checkDestroy(this.#destroyed);
    return this.#repeatCurrentOnPrev;
  }

  /**
   * Updates the repeat current on prev.
   * @param {boolean} value - The repeat mode state.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.28.5
   */
  set repeatCurrentOnPrev(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'boolean') {
      throw new TypeError('repeatCurrentOnPrev must be a boolean.');
    }
    this.#repeatCurrentOnPrev = value;
    this.emit('repeatCurrentOnPrevChange', this.#repeatCurrentOnPrev);
  }

  /**
   * Reads the smooth play pause volume.
   * @returns {boolean} True if volume fades smoothly during play/pause transitions.
   * @since — v1.28.5
   */
  get smoothPlayPauseVolume() {
    checkDestroy(this.#destroyed);
    return this.#smoothPlayPauseVolume;
  }

  /**
   * Updates the smooth play pause volume.
   * @param {boolean} value - The smooth play/pause volume mode.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.28.5
   */
  set smoothPlayPauseVolume(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'boolean') {
      throw new TypeError('smoothPlayPauseVolume must be a boolean.');
    }
    this.#smoothPlayPauseVolume = value;
    this.emit('smoothPlayPauseVolumeChange', this.#smoothPlayPauseVolume);
  }

  /**
   * Reads the smooth stop volume.
   * @returns {boolean} True if volume fades smoothly to zero when stopping.
   * @since — v1.28.5
   */
  get smoothStopVolume() {
    checkDestroy(this.#destroyed);
    return this.#smoothStopVolume;
  }

  /**
   * Updates the smooth stop volume.
   * @param {boolean} value - The smooth stop volume mode.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.28.5
   */
  set smoothStopVolume(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'boolean') {
      throw new TypeError('smoothStopVolume must be a boolean.');
    }
    this.#smoothStopVolume = value;
    this.emit('smoothStopVolumeChange', this.#smoothStopVolume);
  }

  /**
   * Creates a new `TinyMediaPlayer` instance.
   * @param {TinyMediaPlayerOptions} [options={}] - Configuration parameters for the player.
   * @throws {TypeError} If options is not a valid object.
   * @throws {TypeError} If option values do not match their expected types.
   * @throws {RangeError} If numeric options are out of valid ranges.
   */
  constructor(options = {}) {
    if (!isValidObj(options)) {
      throw new TypeError('Options must be a non-null object.');
    }

    // Debug Configuration
    super({
      id: '[_main_class_TinyMediaPlayer_reset_]',
      logger: options.logger ?? console,
      debugMode: options.debugMode ?? false,
      useLogColors: options.useLogColors ?? false,
      logConfigChanges: options.logConfigChanges,
      useLogTimestamp: options.useLogTimestamp ?? false,
      formatLogTimestamp: options.formatLogTimestamp ?? null,
    });

    // Volume configuration
    if (options.persistVolume !== undefined) {
      if (typeof options.persistVolume !== 'boolean') {
        throw new TypeError('persistVolume must be a boolean.');
      }
      this.#persistVolume = options.persistVolume;
    } else {
      this.#persistVolume = false;
    }

    if (options.volumeStorageKey !== undefined) {
      if (typeof options.volumeStorageKey !== 'string')
        throw new TypeError('volumeStorageKey must be a string.');
      this.#volumeStorageKey = options.volumeStorageKey;
    } else {
      this.#volumeStorageKey = 'tiny_media_player_volume';
    }

    // UX Options
    if (options.repeatCurrentOnPrev !== undefined) {
      if (typeof options.repeatCurrentOnPrev !== 'boolean') {
        throw new TypeError('repeatCurrentOnPrev must be a boolean.');
      }
      this.#repeatCurrentOnPrev = options.repeatCurrentOnPrev;
    } else {
      this.#repeatCurrentOnPrev = false;
    }

    if (options.smoothPlayPauseVolume !== undefined) {
      if (typeof options.smoothPlayPauseVolume !== 'boolean') {
        throw new TypeError('smoothPlayPauseVolume must be a boolean.');
      }
      this.#smoothPlayPauseVolume = options.smoothPlayPauseVolume;
    } else {
      this.#smoothPlayPauseVolume = false;
    }

    if (options.smoothStopVolume !== undefined) {
      if (typeof options.smoothStopVolume !== 'boolean') {
        throw new TypeError('smoothStopVolume must be a boolean.');
      }
      this.#smoothStopVolume = options.smoothStopVolume;
    } else {
      this.#smoothStopVolume = false;
    }

    if (this.#persistVolume) this.#loadVolumeFromStorage();

    this.log('info', 'Instance initialized.', { options });
  }

  // ==========================================
  // STORAGE HELPERS
  // ==========================================

  /**
   * Attempts to load the volume state from localStorage safely.
   * @since — v1.27.0
   */
  #loadVolumeFromStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedValue = window.localStorage.getItem(this.#volumeStorageKey);
        if (storedValue !== null) {
          const parsedVolume = parseFloat(storedValue);
          if (!isNaN(parsedVolume) && parsedVolume >= 0 && parsedVolume <= 1) {
            this.#volume = parsedVolume;
            this.log('info', `Volume loaded from storage: ${this.#volume}`);
          }
        }
      }
    } catch (error) {
      console.warn('[TinyMediaPlayer] Failed to read volume from localStorage.', error);
    }
  }

  /**
   * Attempts to save the current volume state to localStorage safely.
   * @since — v1.27.0
   */
  #saveVolumeToStorage() {
    try {
      if (this.#persistVolume && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(this.#volumeStorageKey, this.#volume.toString());
        this.log('info', `Volume saved to storage: ${this.#volume}`);
      }
    } catch (error) {
      console.warn('[TinyMediaPlayer] Failed to save volume to localStorage.', error);
    }
  }

  // ==========================================
  // INTERNAL HELPERS
  // ==========================================

  /**
   * Calculates a random index based on the weighted probability of each track,
   * strictly excluding the currently active track to prevent immediate repetition.
   * @returns {number} The selected index.
   * @private
   * @since — v1.27.0
   */
  _getWeightedRandomIndex() {
    if (this.#playlist.length === 0) return -1;
    if (this.#playlist.length === 1) return 0;

    let totalWeight = 0;

    // Calculate total sum of all weights, skipping the current track
    for (let i = 0; i < this.#playlist.length; i++) {
      if (i === this.#currentIndex) continue;

      const track = this.#playlist[i];
      const weight = typeof track.weight === 'number' && track.weight > 0 ? track.weight : 1;
      totalWeight += weight;
    }

    // Pick a random number between 0 and totalWeight
    let randomThreshold = Math.random() * totalWeight;

    // Find the track that corresponds to this threshold, skipping the current track
    for (let i = 0; i < this.#playlist.length; i++) {
      if (i === this.#currentIndex) continue;

      const track = this.#playlist[i];
      const weight = typeof track.weight === 'number' && track.weight > 0 ? track.weight : 1;

      if (randomThreshold < weight) {
        return i;
      }
      randomThreshold -= weight;
    }

    // Fallback in case of floating point inaccuracies
    return this.#currentIndex === this.#playlist.length - 1 ? 0 : this.#playlist.length - 1;
  }

  /**
   * Handles smooth volume transitions for the active adapter.
   * @param {number} targetVolume - The volume to transition to.
   * @returns {Promise<void>} - A promise that settles when `fadeAdapterVolume` completes.
   * @since — v1.28.5
   */
  async #fadeAdapterVolume(targetVolume) {
    if (this.#fadeController) {
      this.#fadeController.abort();
    }

    this.#fadeController = new AbortController();
    const { signal } = this.#fadeController;

    const adapter = this.#getActiveAdapter();
    if (!adapter) return;

    const startVolume = adapter.getVolume();
    const startTime = performance.now();
    const duration = this.#fadeVolumeSpeed;

    this.log('info', `Starting volume fade: ${startVolume} -> ${targetVolume}`);

    return new Promise((resolve) => {
      /**
       * Advances the animation using the current frame time.
       * @param {number} currentTime - Current time used by `step`.
       */
      const step = (currentTime) => {
        if (signal.aborted) {
          this.log('info', 'Volume fade aborted.');
          return resolve();
        }

        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const calculatedVolume = startVolume + (targetVolume - startVolume) * progress;
        const clampedVolume = Math.max(0, Math.min(1, calculatedVolume));
        adapter.setVolume(clampedVolume);

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          adapter.setVolume(targetVolume);
          this.log('info', `Volume fade completed: ${targetVolume}`);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  // ==========================================
  // GETTERS & STRICT SETTERS
  // ==========================================

  /**
   * Reads the playlist.
   * @returns {MediaContent[]} A shallow copy of the current playlist.
   * @since — v1.27.0
   */
  get playlist() {
    checkDestroy(this.#destroyed);
    return [...this.#playlist];
  }

  /**
   * Updates the playlist.
   * @param {MediaContent[]} value - The new playlist array.
   * @throws {TypeError} If the value is not an array.
   * @since — v1.27.0
   */
  set playlist(value) {
    checkDestroy(this.#destroyed);
    if (!Array.isArray(value)) {
      throw new TypeError('Playlist must be an array of MediaContent objects.');
    }

    value.forEach((val) => valMediaContentMetadata(val));
    const wasPlaying = this.#isPlaying;
    let oldAdapter = null;

    // Capture the active adapter before making structural changes
    if (this.#currentIndex !== -1 && this.#playlist.length > 0) {
      try {
        oldAdapter = this.#getActiveAdapter();
      } catch (error) {
        // Ignore if no compatible adapter was found for the old content
      }
    }

    this.#playlist = value;
    this.log('info', `Playlist updated. New size: ${this.#playlist.length}`);
    this.emit('playlistUpdate', this.playlist);

    // Validation to correct currentIndex ensuring it aligns with the new playlist limits
    if (this.#playlist.length === 0) {
      this.#currentIndex = -1;
    } else if (this.#currentIndex >= this.#playlist.length) {
      this.#currentIndex = 0; // Reset to start if out of bounds
    } else if (this.#currentIndex === -1) {
      this.#currentIndex = 0; // Auto-select first item if previously empty
    }

    this.emit('trackChange', this.#currentIndex);

    // Immediately adapt to the new state if it was playing
    if (wasPlaying) {
      (async () => {
        try {
          if (oldAdapter) await oldAdapter.stop();
          if (this.#currentIndex !== -1) await this.play();
        } catch (error) {
          this.log('error', 'Background transition error on playlist update:', error);
          console.warn('[TinyMediaPlayer] Background transition error on playlist update:', error);
        }
      })();
    }
  }

  /**
   * Reads the current index.
   * @returns {number} The current active index in the playlist.
   * @since — v1.27.0
   */
  get currentIndex() {
    checkDestroy(this.#destroyed);
    return this.#currentIndex;
  }

  /**
   * Updates the current index.
   * @param {number} value - The index to set as current.
   * @throws {TypeError} If the value is not a number.
   * @throws {RangeError} If the index is out of the playlist bounds (unless -1 for empty).
   * @since — v1.27.0
   */
  set currentIndex(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number') {
      throw new TypeError('Current index must be a number.');
    }
    if (value < -1 || (value >= this.#playlist.length && this.#playlist.length > 0)) {
      throw new RangeError(`Index ${value} is out of bounds for the current playlist.`);
    }

    if (this.#currentIndex === value) return; // Optimization: do nothing if index is the same

    this.log('info', `Index change requested: ${this.#currentIndex} -> ${value}`);

    const wasPlaying = this.#isPlaying;
    let oldAdapter = null;

    if (this.#currentIndex !== -1 && this.#playlist.length > 0) {
      try {
        oldAdapter = this.#getActiveAdapter();
      } catch (error) {
        // Ignore
      }
    }

    this.#currentIndex = value;
    this.emit('trackChange', this.#currentIndex);

    // Automatically correct the audio output to match the new current index
    if (wasPlaying) {
      (async () => {
        try {
          if (oldAdapter) await oldAdapter.stop();
          if (this.#currentIndex !== -1) await this.play();
        } catch (error) {
          this.log('error', 'Background transition error on index update:', error);
          console.warn('[TinyMediaPlayer] Background transition error on index update:', error);
        }
      })();
    }
  }

  /**
   * Reads the loop mode.
   * @returns {LoopModeType} The current loop configuration.
   * @since — v1.27.0
   */
  get loopMode() {
    checkDestroy(this.#destroyed);
    return this.#loopMode;
  }

  /**
   * Updates the loop mode.
   * @param {LoopModeType} value - The desired loop mode.
   * @throws {TypeError} If the value is not a valid LoopModeType.
   * @since — v1.27.0
   */
  set loopMode(value) {
    checkDestroy(this.#destroyed);
    const validModes = ['NONE', 'TRACK', 'PLAYLIST'];
    if (!validModes.includes(value)) {
      throw new TypeError(`Loop mode must be one of: ${validModes.join(', ')}.`);
    }
    this.#loopMode = value;
    this.log('info', `Loop mode changed to: ${this.#loopMode}`);
    this.emit('loopModeChange', this.#loopMode);
  }

  /**
   * Reports whether the instance is random.
   * @returns {boolean} The current random mode status.
   * @since — v1.27.0
   */
  get isRandom() {
    checkDestroy(this.#destroyed);
    return this.#isRandom;
  }

  /**
   * Reports whether the instance is random.
   * @param {boolean} value - True to enable random playback, false otherwise.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.27.0
   */
  set isRandom(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'boolean') {
      throw new TypeError('Random mode state must be a boolean.');
    }
    this.#isRandom = value;
    this.log('info', `Random mode: ${this.#isRandom}`);
    this.emit('randomModeChange', this.#isRandom);
  }

  /**
   * Reports whether the instance is playing.
   * @returns {boolean} True if media is actively playing.
   * @since — v1.27.0
   */
  get isPlaying() {
    checkDestroy(this.#destroyed);
    return this.#isPlaying;
  }

  /**
   * Reads the volume.
   * @returns {number} The current volume level (0.0 to 1.0).
   * @since — v1.27.0
   */
  get volume() {
    checkDestroy(this.#destroyed);
    return this.#volume;
  }

  /**
   * Updates the volume.
   * @param {number} value - The volume level to set.
   * @throws {TypeError} If the value is not a number.
   * @throws {RangeError} If the value is outside the 0.0 to 1.0 range.
   * @since — v1.27.0
   */
  set volume(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number') throw new TypeError('Volume must be a number.');
    if (value < 0 || value > 1)
      throw new RangeError('Volume must be tightly constrained between 0.0 and 1.0.');

    // Abort any ongoing fade to ensure manual control is immediate
    if (this.#fadeController) this.#fadeController.abort();

    this.log('info', `Volume changed: ${this.#volume} -> ${value}`);
    this.#volume = value;
    this.#saveVolumeToStorage();
    this.emit('volumeChange', this.#volume);

    // Immediately apply the new volume if a track is active
    if (this.#currentIndex !== -1 && this.#playlist.length > 0) {
      try {
        const adapter = this.#getActiveAdapter();
        if (adapter) adapter.setVolume(this.#volume);
      } catch (error) {
        // Fails silently if just adjusting volume on invalid content
      }
    }
  }

  /**
   * Reads the persist volume.
   * @returns {boolean} Whether the volume cache is currently enabled.
   * @since — v1.27.0
   */
  get persistVolume() {
    checkDestroy(this.#destroyed);
    return this.#persistVolume;
  }

  /**
   * Updates the persist volume.
   * @param {boolean} value - True to save volume dynamically to localStorage.
   * @throws {TypeError} If the value is not a boolean.
   * @since — v1.27.0
   */
  set persistVolume(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'boolean') {
      throw new TypeError('Persist volume parameter must be a boolean.');
    }
    this.#persistVolume = value;
    this.log('info', `Persist volume: ${this.#persistVolume}`);
    if (value) {
      this.#saveVolumeToStorage();
    }
  }

  /**
   * Reads the volume storage key.
   * @returns {string} The localStorage key used for volume caching.
   * @since — v1.27.0
   */
  get volumeStorageKey() {
    checkDestroy(this.#destroyed);
    return this.#volumeStorageKey;
  }

  /**
   * Updates the volume storage key.
   * @param {string} value - The custom storage key string.
   * @throws {TypeError} If the value is not a string or is empty.
   * @since — v1.27.0
   */
  set volumeStorageKey(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'string') {
      throw new TypeError('Volume storage key must be a string.');
    }
    if (value.trim() === '') {
      throw new TypeError('Volume storage key cannot be an empty string.');
    }

    const previousKey = this.#volumeStorageKey;
    this.#volumeStorageKey = value;

    // Migrate the cache to the new key if persistence is active
    try {
      if (this.#persistVolume && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(previousKey);
        this.#saveVolumeToStorage();
      }
    } catch (error) {
      console.warn('[TinyMediaPlayer] Failed to migrate volume storage key.', error);
    }
  }

  /**
   * Reports whether the instance is muted.
   * @returns {boolean} True if the player is currently muted.
   * @since — v1.28.7
   */
  get isMuted() {
    checkDestroy(this.#destroyed);
    return this.#isMuted;
  }

  /**
   * Mutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `mute` completes.
   * @since — v1.28.7
   */
  async mute() {
    checkDestroy(this.#destroyed);
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;
    await adapter.mute();
    this.#isMuted = true;
    this.emit('muteChange', this.#isMuted);
    this.log('info', 'Playback muted successfully.');
  }

  /**
   * Unmutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `unMute` completes.
   * @since — v1.28.7
   */
  async unMute() {
    checkDestroy(this.#destroyed);
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;
    await adapter.unMute();
    this.#isMuted = false;
    this.emit('muteChange', this.#isMuted);
    this.log('info', 'Playback unmuted successfully.');
  }

  // ==========================================
  // ADAPTER MANAGEMENT
  // ==========================================

  /**
   * Reads the adapters.
   * @since — v1.28.5
   */
  get adapters() {
    return Array.from(this.#adapters);
  }

  /**
   * Reads the adapters size.
   * @since — v1.28.5
   */
  get adaptersSize() {
    return this.#adapters.size;
  }

  /** @type {string[]} */
  static #defaultAdapterEventNames = ['timeupdate', 'ended'];

  /**
   * Reads the default adapter event names.
   * @since — v1.28.5
   */
  static get defaultAdapterEventNames() {
    return structuredClone(TinyMediaPlayer.#defaultAdapterEventNames);
  }

  /**
   * Updates the default adapter event names.
   * @param {string[]} value - New value for the default adapter event names.
   * @since — v1.28.5
   */
  static set defaultAdapterEventNames(value) {
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string'))
      throw new TypeError('TinyMediaPlayer.defaultAdapterEventNames must be an array of strings.');
    TinyMediaPlayer.#defaultAdapterEventNames = [...value];
  }

  #adapterEventNames = new Set(TinyMediaPlayer.defaultAdapterEventNames);

  /**
   * Removes the timeupdate on adapter emitter.
   * @param {BaseMediaAdapter} adapter - Adapter used by `removeHandler`.
   * @since — v1.28.5
   */
  #removeHandler(adapter) {
    const data = this.#adapterHandlers.get(adapter);
    if (!data) return;
    this.#adapterEventNames.forEach((eventName) => {
      const handler = data.get(eventName);
      if (handler) adapter.off(/** @type {any} */ (eventName), handler);
    });
    data.clear();
    this.#adapterHandlers.delete(adapter);
  }

  /**
   * Registers a new media API adapter.
   * @param {BaseMediaAdapter} adapter - An instance extending BaseMediaAdapter.
   * @throws {TypeError} If the adapter is invalid.
   * @since — v1.27.0
   */
  registerAdapter(adapter) {
    checkDestroy(this.#destroyed);
    if (!(adapter instanceof BaseMediaAdapter)) {
      throw new TypeError('Adapter must be an instance of BaseMediaAdapter.');
    }

    this.log('info', 'Registering new adapter:', adapter);

    const events = new Map();
    this.#adapterHandlers.set(adapter, events);

    // Use the controlled helper to ensure each event is registered
    // and correctly mapped in #adapterHandlers from the start.
    this.#adapterEventNames.forEach((eventName) => {
      this.#attachEventToAdapter(adapter, eventName);
    });

    this.#adapters.add(adapter);
  }

  /**
   * Removes a media API adapter.
   * @param {BaseMediaAdapter} adapter - An instance extending BaseMediaAdapter.
   * @throws {TypeError} If adapter is invalid.
   * @since — v1.28.5
   */
  removeAdapter(adapter) {
    checkDestroy(this.#destroyed);
    if (!(adapter instanceof BaseMediaAdapter)) {
      throw new TypeError('Adapter must be an instance of BaseMediaAdapter.');
    }
    this.log('info', 'Removing adapter:', adapter);
    this.#removeHandler(adapter);
    return this.#adapters.delete(adapter);
  }

  /**
   * Destroys and removes a media API adapter.
   * @param {BaseMediaAdapter} adapter - An instance extending BaseMediaAdapter.
   * @throws {TypeError} If adapter is invalid.
   * @since — v1.28.5
   */
  destroyAdapter(adapter) {
    checkDestroy(this.#destroyed);
    if (!(adapter instanceof BaseMediaAdapter)) {
      throw new TypeError('Adapter must be an instance of BaseMediaAdapter.');
    }
    this.log('info', 'Destroying adapter:', adapter);
    this.#removeHandler(adapter);
    const result = this.#adapters.delete(adapter);
    if (result) adapter.destroy();
    return result;
  }

  /**
   * If exists a media API adapter.
   * @param {BaseMediaAdapter} adapter - An instance extending BaseMediaAdapter.
   * @throws {TypeError} If adapter is invalid.
   * @since — v1.28.5
   */
  hasAdapter(adapter) {
    checkDestroy(this.#destroyed);
    if (!(adapter instanceof BaseMediaAdapter)) {
      throw new TypeError('Adapter must be an instance of BaseMediaAdapter.');
    }
    return this.#adapters.has(adapter);
  }

  /**
   * Destroys and removes all registered media adapters.
   * @since — v1.28.5
   */
  destroyAllAdapters() {
    checkDestroy(this.#destroyed);
    this.log('info', 'Destroying all adapters.');
    this.#adapters.forEach((adapter) => {
      this.#removeHandler(adapter);
      adapter.destroy();
    });
    this.#adapters.clear();
  }

  /**
   * Clears all registered media adapters.
   * @since — v1.28.5
   */
  clearAdapters() {
    checkDestroy(this.#destroyed);
    this.log('info', 'Clearing all adapters.');
    this.#adapters.forEach((adapter) => this.#removeHandler(adapter));
    this.#adapters.clear();
  }

  /**
   * Helper to find the correct API wrapper for the content.
   * @param {MediaContent} content - The content to check.
   * @returns {BaseMediaAdapter | null} The compatible adapter, or null if empty.
   * @throws {TypeError} If the content is invalid.
   * @since — v1.28.5
   */
  getMediaAdapter(content) {
    if (!isValidObj(content)) {
      throw new TypeError('Content must be a valid object.');
    }
    for (const adapter of this.#adapters.values()) {
      if (adapter.canHandle(content)) {
        return adapter;
      }
    }
    return null;
  }

  /**
   * Internal helper to find the correct API wrapper for the current content.
   * @returns {BaseMediaAdapter | null} The compatible adapter, or null if empty.
   * @throws {Error} If no compatible adapter is found for the content.
   * @since — v1.27.0
   */
  #getActiveAdapter() {
    if (this.#currentIndex === -1 || this.#playlist.length === 0) return null;
    const currentContent = this.#playlist[this.#currentIndex];
    const adapter = this.getMediaAdapter(currentContent);
    if (adapter) return adapter;
    const errorMsg = `No compatible adapter found for content ID: ${currentContent.id}.`;
    this.log('error', errorMsg);
    throw new Error(errorMsg);
  }

  // ==========================================
  // EVENT MANAGEMENT (CONTROLLED)
  // ==========================================

  /**
   * Adds a new event to be listened to on the adapters.
   * @param {string} eventName - The name of the event to add.
   * @throws {TypeError} If the event name is not a string.
   * @since — v1.28.5
   */
  addAdapterEvent(eventName) {
    checkDestroy(this.#destroyed);
    if (typeof eventName !== 'string') {
      throw new TypeError('Event name must be a string.');
    }

    // If the event is already in the list, do nothing to avoid duplicates
    if (this.#adapterEventNames.has(eventName)) return;

    this.log('info', `Adding adapter event listener: ${eventName}`);
    this.#adapterEventNames.add(eventName);

    // Synchronize: Add the listener to all already registered adapters
    this.#adapters.forEach((adapter) => {
      this.#attachEventToAdapter(adapter, eventName);
    });
  }

  /**
   * Removes an event from the list of listened events.
   * @param {string} eventName - The name of the event to remove.
   * @throws {TypeError} If the event name is not a string.
   * @since — v1.28.5
   */
  removeAdapterEvent(eventName) {
    checkDestroy(this.#destroyed);
    if (typeof eventName !== 'string') {
      throw new TypeError('Event name must be a string.');
    }

    if (!this.#adapterEventNames.has(eventName)) return;

    this.log('info', `Removing adapter event listener: ${eventName}`);
    this.#adapterEventNames.delete(eventName);

    // Synchronize: Remove the listener from all registered adapters
    this.#adapters.forEach((adapter) => {
      this.#detachEventFromAdapter(adapter, eventName);
    });
  }

  /**
   * Resets the event list to the factory default state: ['timeupdate', 'ended'].
   * @throws {TypeError} If the event name is not a string.
   * @since — v1.28.5
   */
  resetAdapterEvents() {
    checkDestroy(this.#destroyed);
    const defaultEvents = TinyMediaPlayer.defaultAdapterEventNames;

    // Convert to Array to avoid issues when deleting items during iteration
    const currentEvents = Array.from(this.#adapterEventNames);

    // 1. Remove events that are not part of the factory default
    for (const eventName of currentEvents) {
      if (!defaultEvents.includes(eventName)) {
        this.removeAdapterEvent(eventName);
      }
    }

    // 2. Ensure default events exist (in case they were previously removed)
    for (const defaultEvent of defaultEvents) {
      if (!this.#adapterEventNames.has(defaultEvent)) {
        this.addAdapterEvent(defaultEvent);
      }
    }
  }

  /**
   * Private helper to attach an event to a specific adapter and save the handler.
   * @param {BaseMediaAdapter} adapter - The destination adapter.
   * @param {string} eventName - The event name.
   * @since — v1.28.5
   */
  #attachEventToAdapter(adapter, eventName) {
    const handlersMap = this.#adapterHandlers.get(adapter);
    if (!handlersMap) return;

    // Create an encapsulated handler to maintain security (checkDestroy)
    /**
     * Removes the temporary class when the event fires.
     * @type {(...args: any[]) => any} - Type of the `handler` function.
     */
    const handler = (...args) => {
      if (!this.#destroyed) {
        if (eventName !== 'timeupdate')
          this.log('debug', `Adapter event triggered: ${eventName}`, ...args);
        this.emit(/** @type {any} */ (eventName), ...args);
      }
    };

    adapter.on(/** @type {any} */ (eventName), handler);
    handlersMap.set(eventName, handler); // Mandatory synchronization with the WeakMap
  }

  /**
   * Private helper to remove an event from a specific adapter using the saved handler.
   * @param {BaseMediaAdapter} adapter - The destination adapter.
   * @param {string} eventName - The event name.
   * @since — v1.28.5
   */
  #detachEventFromAdapter(adapter, eventName) {
    const handlersMap = this.#adapterHandlers.get(adapter);
    if (!handlersMap) return;

    const handler = handlersMap.get(eventName);
    if (handler) {
      adapter.off(/** @type {any} */ (eventName), handler);
      handlersMap.delete(eventName); // Mandatory synchronization with the WeakMap
    }
  }

  // ==========================================
  // PLAYLIST MANAGEMENT
  // ==========================================

  /**
   * Adds a new item to the end of the playlist.
   * @param {MediaContent} content - The structured media content object.
   * @returns {number} The new length of the playlist.
   * @throws {TypeError} If content is invalid or missing required base properties.
   * @since — v1.27.0
   */
  addTrack(content) {
    checkDestroy(this.#destroyed);
    if (!isValidObj(content) || typeof content.url !== 'string') {
      throw new TypeError('Track content must be a valid MediaContent object containing a URL.');
    }

    /** @type {MediaContent} */
    const newContent = { ...getMediaContentBase(), ...content };
    valMediaContentMetadata(newContent);

    const newLength = this.#playlist.push(newContent);
    this.log('info', `Track added. New length: ${newLength}`, newContent);

    if (this.#currentIndex === -1) {
      this.#currentIndex = 0;
      this.emit('trackChange', this.#currentIndex);
    }
    this.emit('playlistUpdate', this.playlist);
    return newLength;
  }

  /**
   * Checks if a track exists at the specified index.
   * @param {number} index - The target index.
   * @returns {boolean} True if the track exists at the specified index.
   * @throws {TypeError} If the index is not a number.
   * @since — v1.27.0
   */
  existsTrack(index) {
    checkDestroy(this.#destroyed);
    if (typeof index !== 'number') {
      throw new TypeError('Index must be a number.');
    }
    return index >= 0 && index < this.#playlist.length;
  }

  /**
   * Retrieves the track at the specified index.
   * @param {number} index - The target index.
   * @returns {MediaContent} The media content object.
   * @throws {TypeError} If the index is not a number.
   * @throws {RangeError} If the index is out of the playlist bounds.
   * @since — v1.27.0
   */
  getTrack(index) {
    checkDestroy(this.#destroyed);
    if (typeof index !== 'number') {
      throw new TypeError('Index must be a number.');
    }
    if (!this.existsTrack(index)) {
      throw new RangeError(`Index ${index} is out of bounds for the current playlist.`);
    }
    return this.#playlist[index];
  }

  /**
   * Removes the track at the specified index and manages playback state accordingly.
   * @param {number} index - The index of the track to remove.
   * @returns {Promise<void>} - A promise that settles when `removeTrack` completes.
   * @throws {TypeError} If the index is not a number.
   * @throws {RangeError} If the index is out of bounds.
   * @since — v1.27.0
   */
  async removeTrack(index) {
    checkDestroy(this.#destroyed);
    if (typeof index !== 'number') {
      throw new TypeError('Index must be a number.');
    }
    if (!this.existsTrack(index)) {
      throw new RangeError(`Index ${index} is out of bounds for the current playlist.`);
    }

    this.log('info', `Removing track at index: ${index}`);

    if (index === this.#currentIndex) {
      // Stop the current track if it is the one being removed
      await this.stop();
      this.#playlist.splice(index, 1);

      if (this.#playlist.length === 0) {
        this.#currentIndex = -1;
      } else if (this.#currentIndex >= this.#playlist.length) {
        // If we removed the last item and others exist, reset index safely
        this.#currentIndex = 0; // Reset to start if out of bounds
      }
      this.emit('trackChange', this.#currentIndex);
    } else {
      this.#playlist.splice(index, 1);
      // Correct the current index offset if a track before it was removed
      if (index < this.#currentIndex) {
        this.#currentIndex -= 1;
        // Current track didn't change, just its index shifted
        this.emit('trackChange', this.#currentIndex);
      }
    }
    this.emit('playlistUpdate', this.playlist);
  }

  /**
   * Searches the playlist for tracks matching a string query or a custom evaluation function.
   * @param {string | ((content: MediaContent) => boolean)} query - The search string (checked against title, artist, album) or a callback returning a boolean.
   * @returns {SearchResult[]} An array containing the matched tracks and their corresponding indices.
   * @throws {TypeError} If the query is neither a string nor a function.
   * @since — v1.27.0
   */
  searchTrack(query) {
    checkDestroy(this.#destroyed);
    if (typeof query !== 'string' && typeof query !== 'function') {
      throw new TypeError('Search query must be a string or a boolean evaluation function.');
    }

    this.log('info', 'Searching playlist...', { query });

    const results = [];

    for (let i = 0; i < this.#playlist.length; i++) {
      const track = this.#playlist[i];
      let isMatch = false;

      if (typeof query === 'function') {
        isMatch = Boolean(query(track));
      } else {
        const lowerQuery = query.toLowerCase();
        const titleMatch = track.title && track.title.toLowerCase().includes(lowerQuery);
        const artistMatch = track.artist && track.artist.toLowerCase().includes(lowerQuery);
        const albumMatch = track.album && track.album.toLowerCase().includes(lowerQuery);

        isMatch = Boolean(titleMatch || artistMatch || albumMatch);
      }

      if (isMatch) {
        results.push({ track, index: i });
      }
    }

    this.log('info', `Search completed. Found ${results.length} results.`);
    return results;
  }

  /**
   * Clears the entire playlist and stops playback.
   * @since — v1.27.0
   */
  async clearPlaylist() {
    checkDestroy(this.#destroyed);
    this.log('info', 'Clearing entire playlist.');
    await this.stop();
    this.#playlist = [];
    this.#currentIndex = -1;
    this.emit('playlistUpdate', this.playlist);
    this.emit('trackChange', this.#currentIndex);
  }

  // ==========================================
  // PLAYBACK CONTROLS
  // ==========================================

  /**
   * Starts or resumes playback of the current track.
   * @returns {Promise<void>} - A promise that settles when `play` completes.
   * @since — v1.27.0
   */
  async play() {
    checkDestroy(this.#destroyed);
    this.log('info', `Attempting to play track at index: ${this.#currentIndex}`);
    const adapter = this.#getActiveAdapter();
    if (!adapter) {
      this.log(
        'error',
        'Failed to play track:',
        `Active adapter not found for track at index ${this.#currentIndex}.`,
      );
      return;
    }

    // Ensure the adapter aligns with the global volume before playing
    if (this.#smoothPlayPauseVolume) {
      await this.#fadeAdapterVolume(this.#volume);
    } else {
      adapter.setVolume(this.#volume);
    }

    try {
      await adapter.play(this.#playlist[this.#currentIndex]);
      if (this.#isMuted) await adapter.mute();
      this.#isPlaying = true;
      this.log('info', 'Playback started successfully.');
      this.emit('play', this.#currentIndex);
    } catch (error) {
      this.log('error', 'Failed to play track:', error);
      throw error;
    }
  }

  /**
   * Pauses the current track.
   * @returns {Promise<void>} - A promise that settles when `pause` completes.
   * @since — v1.27.0
   */
  async pause() {
    checkDestroy(this.#destroyed);
    this.log('info', 'Attempting to pause playback.');
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;

    if (this.#smoothPlayPauseVolume) {
      await this.#fadeAdapterVolume(0);
    }

    await adapter.pause();
    this.#isPlaying = false;
    this.log('info', 'Playback paused.');
    this.emit('pause', this.#currentIndex);
  }

  /**
   * Stops playback completely.
   * @returns {Promise<void>} - A promise that settles when `stop` completes.
   * @since — v1.27.0
   */
  async stop() {
    checkDestroy(this.#destroyed);
    this.log('info', 'Attempting to stop playback.');
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;

    if (this.#smoothStopVolume) {
      await this.#fadeAdapterVolume(0);
    }

    await adapter.stop();
    this.#isPlaying = false;
    this.log('info', 'Playback stopped.');
    this.emit('stop', this.#currentIndex);
  }

  /**
   * Advances to the next track based on random and loop modes.
   * @returns {Promise<void>} - A promise that settles when `next` completes.
   * @since — v1.27.0
   */
  async next() {
    checkDestroy(this.#destroyed);
    if (this.#playlist.length === 0) return;

    this.log('info', 'Next track requested.');
    await this.stop();

    if (this.#loopMode === 'TRACK') {
      this.log('info', 'Loop mode: TRACK. Repeating current track.');
      // Index remains the same
      await this.play();
      return;
    }

    if (this.#isRandom) {
      this.#currentIndex = this._getWeightedRandomIndex();
      this.log('info', `Random mode: Selected index ${this.#currentIndex}`);
    } else {
      let nextIndex = this.#currentIndex + 1;
      if (nextIndex >= this.#playlist.length) {
        if (this.#loopMode === 'PLAYLIST') {
          nextIndex = 0;
          this.log('info', 'Loop mode: PLAYLIST. Returning to start.');
        } else {
          this.log('info', 'End of playlist reached. Stopping.');
          return;
        }
      }
      this.#currentIndex = nextIndex;
    }

    this.emit('trackChange', this.#currentIndex);
    await this.play();
  }

  /**
   * Returns to the previous track.
   * @returns {Promise<void>} - A promise that settles when `prev` completes.
   * @since — v1.27.0
   */
  async prev() {
    checkDestroy(this.#destroyed);
    if (this.#playlist.length === 0) return;

    // UX: Repeat current track if "repeat on prev" is enabled and it's the first click
    if (this.#repeatCurrentOnPrev && !this.#prevClickedToRepeat) {
      this.log('info', 'UX: Repeat current track on first "prev" click.');
      this.#prevClickedToRepeat = true;

      // Reset the "repeat" state after 2 seconds of inactivity to prevent glitches
      if (this.#prevClickTimer) clearTimeout(this.#prevClickTimer);
      this.#prevClickTimer = setTimeout(() => {
        this.#prevClickedToRepeat = false;
        this.#prevClickTimer = null;
      }, 2000);

      await this.stop();
      await this.play();
      return;
    }

    // If we reached here, it's either the second click or repeat is disabled
    if (this.#prevClickTimer) {
      clearTimeout(this.#prevClickTimer);
      this.#prevClickTimer = null;
    }
    this.#prevClickedToRepeat = false;

    this.log('info', 'Previous track requested.');
    await this.stop();

    if (this.#isRandom) {
      this.#currentIndex = this._getWeightedRandomIndex();
      this.log('info', `Random mode: Selected index ${this.#currentIndex}`);
    } else {
      let prevIndex = this.#currentIndex - 1;
      if (prevIndex < 0) {
        if (this.#loopMode === 'PLAYLIST') {
          prevIndex = this.#playlist.length - 1;
          this.log('info', 'Loop mode: PLAYLIST. Returning to end.');
        } else {
          this.log('info', 'Start of playlist reached. Stopping.');
          return;
        }
      }
      this.#currentIndex = prevIndex;
    }

    this.emit('trackChange', this.#currentIndex);
    await this.play();
  }

  /**
   * Jumps directly to a specific index in the playlist.
   * @param {number} index - The target index to skip to.
   * @returns {Promise<void>} - A promise that settles when `skipTo` completes.
   * @throws {TypeError} If the index is not a number.
   * @throws {RangeError} If the index is out of the playlist bounds.
   * @since — v1.28.8
   */
  async skipTo(index) {
    checkDestroy(this.#destroyed);
    if (typeof index !== 'number') {
      throw new TypeError('Index must be a number.');
    }
    if (!this.existsTrack(index)) {
      throw new RangeError(`Index ${index} is out of bounds for the current playlist.`);
    }

    this.log('info', `Skipping to index: ${index}`);
    await this.stop();
    this.#currentIndex = index;
    this.emit('trackChange', this.#currentIndex);
    await this.play();
  }

  /**
   * Jumps to a specific absolute time in the timeline.
   * @param {number} timeMs - The target time in milliseconds.
   * @returns {Promise<void>} - A promise that settles when `seek` completes.
   * @throws {TypeError} If timeMs is not a number.
   * @throws {RangeError} If timeMs is negative.
   * @since — v1.27.0
   */
  async seek(timeMs) {
    checkDestroy(this.#destroyed);
    if (typeof timeMs !== 'number') {
      throw new TypeError('Seek time must be a number in milliseconds.');
    }
    if (timeMs < 0) {
      throw new RangeError('Seek time cannot be negative.');
    }

    this.log('info', `Seeking to: ${timeMs}ms`);
    const adapter = this.#getActiveAdapter();
    if (adapter) {
      await adapter.seek(timeMs);
      this.emit('seek', timeMs);
    }
  }

  /**
   * Moves the timeline forwards or backwards by a specified step amount.
   * @param {number} stepMs - The amount of milliseconds to step (positive for forward, negative for backward).
   * @throws {TypeError} If stepMs is not a number.
   * @returns {Promise<void>} - A promise that settles when `step` completes.
   * @since — v1.27.0
   */
  async step(stepMs) {
    checkDestroy(this.#destroyed);
    if (typeof stepMs !== 'number') {
      throw new TypeError('Step amount must be a number in milliseconds.');
    }

    this.log('info', `Stepping by: ${stepMs}ms`);
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;

    const currentTime = adapter.getCurrentTime();
    let targetTime = currentTime + stepMs;

    // Prevent stepping below 0
    if (targetTime < 0) targetTime = 0;

    await this.seek(targetTime);
  }

  // ==========================================
  // TIME UTILITIES (DELEGATED TO ADAPTERS)
  // ==========================================

  /**
   * Gets the current playback time.
   * @returns {number} The current time in milliseconds.
   * @since — v1.27.0
   */
  getCurrentTime() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.getCurrentTime() : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Gets the total duration of the current track.
   * @returns {number} The total duration in milliseconds.
   * @since — v1.28.5
   */
  getTotalDuration() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.getTotalDuration() : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Gets the remaining time until the current track ends.
   * @returns {number} The remaining time in milliseconds.
   * @since — v1.28.5
   */
  getRemainingTime() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.getRemainingTime() : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Gets the percentage of the current track that has been played.
   * @returns {number} A value between 0 and 100.
   * @since — v1.28.5
   */
  getPlaybackPercentage() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.getPlaybackPercentage() : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Checks whether the media adapter is paused.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  get isPaused() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.isPaused() : false;
    } catch {
      return false;
    }
  }

  /**
   * Checks whether the media adapter is ended.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  get isEnded() {
    checkDestroy(this.#destroyed);
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.isEnded() : true;
    } catch {
      return true;
    }
  }

  /**
   * Retrieves the metadata of the currently loaded content, returning a structured
   * object containing details such as the content ID, title, author, and duration.
   * @returns {Promise<ContentData>} - The metadata of the currently loaded content, returning a structured object containing details such as the content ID, title, author, and duration.
   * @since — v1.28.6
   */
  async getContentData() {
    checkDestroy(this.#destroyed);
    const defaultData = {
      id: '',
      createdAt: '',
      artistId: '',
      artistName: '',
      description: '',
      title: '',
      duration: 0,
      avatar: '',
      url: '',
    };
    try {
      const adapter = this.#getActiveAdapter();
      return adapter ? adapter.getContentData() : defaultData;
    } catch {
      return defaultData;
    }
  }

  /**
   * Asynchronously waits until the content media adapter is fully initialized and ready.
   * @returns {Promise<void>} A promise that resolves once the adapter is ready.
   * @since — v1.28.6
   */
  async waitIsReady() {
    checkDestroy(this.#destroyed);
    const adapter = this.#getActiveAdapter();
    if (!adapter) return;
    return adapter.waitIsReady();
  }

  // ==========================================
  // DESTROYER
  // ==========================================

  /**
   * Safely destroys the TinyMediaPlayer instance.
   * This method stops active playback, clears the internal playlist,
   * removes all registered media adapters, and detaches all event listeners
   * to ensure proper garbage collection and prevent memory leaks.
   *
   * @returns {Promise<void>} A promise that resolves when the destruction sequence is complete.
   * @since — v1.28.1
   */
  async destroy() {
    if (this.#destroyed) return;

    this.log('info', 'Destroying TinyMediaPlayer instance.');

    // 1. Stop current playback if active to halt media processes
    try {
      if (this.#isPlaying) {
        await this.stop();
      }
    } catch (error) {
      this.log('error', 'Non-fatal error during playback termination:', error);
      console.warn('[TinyMediaPlayer] Non-fatal error during playback termination:', error);
    }

    if (this.#prevClickTimer) clearTimeout(this.#prevClickTimer);

    // 2. Clear internal state variables
    this.#playlist = [];
    this.#currentIndex = -1;
    this.#isPlaying = false;
    this.#prevClickedToRepeat = false;

    // 3. Clears and destroys all registered API adapters
    this.destroyAllAdapters();

    // 4. Remove all event listeners inherited from EventEmitter
    this.removeAllListeners();
    this.#adapterEventNames.clear();
    this.#destroyed = true;
    this.emit('destroyed');
  }
}

export default TinyMediaPlayer;
