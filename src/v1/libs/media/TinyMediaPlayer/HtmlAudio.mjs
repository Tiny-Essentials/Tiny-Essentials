/**
 * @typedef {import('../../../basics/mediaContent.mjs').PictureDataType} PictureDataType
 * @typedef {import('../../../basics/mediaContent.mjs').MediaContent<PictureDataType>} MediaContent
 * @typedef {import('./index.mjs').ContentTimeData} ContentTimeData
 * @typedef {import('./index.mjs').ContentData} ContentData
 */

import { isValidObj } from '../../../basics/objChecker.mjs';
import { createCheckDestroyed } from '../../utils/tools.mjs';
import { BaseMediaAdapter } from './index.mjs';

const checkDestroy = createCheckDestroyed('HtmlAudioAdapter');

/**
 * Concrete implementation of the BaseMediaAdapter using HTML5 Audio.
 * This class wraps the HTMLAudioElement and provides an adapter interface.
 * @since — v1.28.5
 */
class HtmlAudioAdapter extends BaseMediaAdapter {
  /** @type {boolean} */
  #destroyed = false;

  /** @type {boolean} */
  #isPaused = false;

  /** @type {boolean} */
  #isEnded = false;

  /**
   * Reads the element’s `id` property.
   * @since — v1.28.5
   */
  get id() {
    return 'html5Audio';
  }

  /**
   * The internal HTMLAudioElement instance.
   * @type {HTMLAudioElement}
   */
  #audioElement = new Audio();

  /** @type {string|null} */
  #currentContentId = null;

  /**
   * Reads the element’s `currentContentId` property.
   * @since — v1.28.5
   */
  get currentContentId() {
    return this.#currentContentId;
  }

  /**
   * Gets whether the adapter has been destroyed.
   * @returns {boolean} - Current value of the element’s `destroyed` property.
   * @since — v1.28.5
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Exposing the element to easily bind the 'ended' event in testing.
   * @returns {HTMLAudioElement} - Current value of the element’s `audioElement` property.
   * @throws {Error} If the adapter has been destroyed.
   * @since — v1.28.5
   */
  get audioElement() {
    checkDestroy(this.#destroyed);
    return this.#audioElement;
  }

  /**
   * Initializes a new instance of the HtmlAudioAdapter.
   */
  constructor() {
    super();

    this.#audioElement.addEventListener('play', () => {
      this.#isPaused = false;
      this.#isEnded = false;
      this.emit('play');
    });
    this.#audioElement.addEventListener('pause', () => {
      this.#isPaused = true;
      this.#isEnded = false;
      this.emit('pause');
    });
    this.#audioElement.addEventListener('ended', () => {
      this.#isPaused = false;
      this.#isEnded = true;
      this.emit('ended');
    });
    this.#audioElement.addEventListener('timeupdate', () => {
      this.emit('timeupdate', this.getTimeData());
    });
    this.#audioElement.addEventListener('error', (error) => {
      this.emit('error', error);
    });
    this.#audioElement.addEventListener('seeked', () => {
      this.emit('seek', this.getCurrentTime());
    });
  }

  /**
   * Synchronously checks whether the media adapter is fully initialized and ready.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.6
   */
  isReady() {
    checkDestroy(this.#destroyed);
    return true;
  }

  /**
   * Checks whether the media adapter is paused.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  isPaused() {
    checkDestroy(this.#destroyed);
    return this.#isPaused;
  }

  /**
   * Checks whether the media adapter is ended.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  isEnded() {
    checkDestroy(this.#destroyed);
    return this.#isEnded;
  }

  /**
   * Asynchronously waits until the content media adapter is fully initialized and ready.
   * @returns {Promise<void>} A promise that resolves once the adapter is ready.
   * @since — v1.28.6
   */
  async waitIsReady() {
    checkDestroy(this.#destroyed);
    return;
  }

  /**
   * Retrieves a consolidated object containing all time-related metrics for the current media content.
   * @returns {ContentTimeData} An object containing total, current, remaining time, and playback percentage.
   * @since — v1.28.5
   */
  getTimeData() {
    const total = this.getTotalDuration();
    const current = this.getCurrentTime();
    const remaining = total > 0 ? total - current : 0;
    const playbackPercentage = total > 0 ? (current / total) * 100 : 0;
    return { total, current, remaining, playbackPercentage };
  }

  /**
   * Determines if the provided content is compatible with this adapter.
   * @param {MediaContent} content - The media content object.
   * @returns {boolean} True if the content is compatible, false otherwise.
   * @throws {TypeError} If content is not a valid object.
   * @since — v1.28.5
   */
  static canHandle(content) {
    if (!isValidObj(content)) {
      throw new TypeError('Content must be a valid object.');
    }
    return (
      typeof content.url === 'string' &&
      (content.url.startsWith('http') || content.url.startsWith('blob:')) &&
      (content.mediaType === undefined || content.mediaType === 'audio')
    );
  }

  /**
   * Determines if the provided content is compatible with this adapter.
   * @param {MediaContent} content - The media content object.
   * @returns {boolean} True if the content is compatible, false otherwise.
   * @throws {TypeError} If content is not a valid object.
   * @since — v1.28.5
   */
  canHandle(content) {
    checkDestroy(this.#destroyed);
    return HtmlAudioAdapter.canHandle(content);
  }

  /**
   * Plays the audio content provided via the URL.
   * @param {MediaContent} content - The media content object containing the URL.
   * @returns {Promise<void>} A promise that resolves when playback starts.
   * @throws {TypeError} If the content URL is not a string.
   * @since — v1.28.5
   */
  async play(content) {
    checkDestroy(this.#destroyed);
    if (!isValidObj(content)) {
      throw new TypeError('Content must be a valid object.');
    }
    if (typeof content?.url !== 'string') {
      throw new TypeError('Valid media URL required.');
    }

    if (this.#audioElement.src !== content.url) {
      this.#currentContentId = content.url;
      this.#audioElement.src = content.url;
      this.#audioElement.load();
    }
    await this.#audioElement.play();
  }

  /**
   * Pauses the audio playback.
   * @returns {Promise<void>} A promise that resolves when playback is paused.
   * @since — v1.28.5
   */
  async pause() {
    checkDestroy(this.#destroyed);
    this.#audioElement.pause();
  }

  /**
   * Stops the audio playback and resets the current time to zero.
   * @returns {Promise<void>} A promise that resolves when playback is stopped.
   * @since — v1.28.5
   */
  async stop() {
    checkDestroy(this.#destroyed);
    this.#audioElement.pause();
    this.#audioElement.currentTime = 0;
  }

  /**
   * Seeks to a specific time in the audio.
   * @param {number} timeMs - The target time in milliseconds.
   * @returns {Promise<void>} A promise that resolves when the seek operation is complete.
   * @throws {TypeError} If timeMs is not a number.
   * @since — v1.28.5
   */
  async seek(timeMs) {
    checkDestroy(this.#destroyed);
    if (typeof timeMs !== 'number') {
      throw new TypeError('Seek time must be a number.');
    }
    const currentTime = timeMs / 1000;
    this.#audioElement.currentTime = currentTime;
  }

  /**
   * Checks whether the player is currently muted.
   * @returns {boolean} True if muted, false otherwise.
   * @since — v1.28.7
   */
  isMuted() {
    checkDestroy(this.#destroyed);
    return this.#audioElement.muted;
  }

  /**
   * Mutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `mute` completes.
   * @since — v1.28.7
   */
  async mute() {
    checkDestroy(this.#destroyed);
    this.#audioElement.muted = true;
  }

  /**
   * Unmutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `unMute` completes.
   * @since — v1.28.7
   */
  async unMute() {
    checkDestroy(this.#destroyed);
    this.#audioElement.muted = false;
  }

  /**
   * Gets the current playback time.
   * @returns {number} The current time in milliseconds.
   * @since — v1.28.5
   */
  getCurrentTime() {
    checkDestroy(this.#destroyed);
    return Math.floor(this.#audioElement.currentTime * 1000);
  }

  /**
   * Gets the total duration of the audio.
   * @returns {number} The total duration in milliseconds.
   * @since — v1.28.5
   */
  getTotalDuration() {
    checkDestroy(this.#destroyed);
    const duration = this.#audioElement.duration;
    return Number.isFinite(duration) ? Math.floor(duration * 1000) : 0;
  }

  /**
   * Gets the remaining time until the audio ends.
   * @returns {number} The remaining time in milliseconds.
   * @since — v1.28.5
   */
  getRemainingTime() {
    checkDestroy(this.#destroyed);
    const total = this.getTotalDuration();
    const current = this.getCurrentTime();
    return total > 0 ? total - current : 0;
  }

  /**
   * Gets the percentage of the audio that has been played.
   * @returns {number} The percentage from 0 to 100.
   * @since — v1.28.5
   */
  getPlaybackPercentage() {
    checkDestroy(this.#destroyed);
    const total = this.getTotalDuration();
    const current = this.getCurrentTime();
    return total > 0 ? (current / total) * 100 : 0;
  }

  /**
   * Sets the volume level of the audio.
   * @param {number} volume - The volume level from 0.0 to 1.0.
   * @throws {RangeError} If the volume is not between 0.0 and 1.0.
   * @since — v1.28.5
   */
  setVolume(volume) {
    this.volume = volume;
  }

  /**
   * Gets the volume level of the audio.
   * @returns {number} The volume level from 0.0 to 1.0.
   * @since — v1.28.5
   */
  getVolume() {
    return this.volume;
  }

  /**
   * Gets the current volume level of the audio.
   * @returns {number} The current volume level from 0.0 to 1.0.
   * @since — v1.28.5
   */
  get volume() {
    checkDestroy(this.#destroyed);
    return this.#audioElement.volume;
  }

  /**
   * Sets the volume level.
   * @param {number} value - The volume level from 0.0 to 1.0.
   * @throws {RangeError} If the volume is not between 0.0 and 1.0.
   * @since — v1.28.5
   */
  set volume(value) {
    checkDestroy(this.#destroyed);
    if (typeof value !== 'number' || value < 0 || value > 1) {
      throw new RangeError('Volume must be a number between 0.0 and 1.0.');
    }
    this.#audioElement.volume = value;
    this.emit('volumeChange', value);
  }

  /**
   * Retrieves the metadata of the currently loaded content, returning a structured
   * object containing details such as the content ID, title, author, and duration.
   * @returns {Promise<ContentData>} - The metadata of the currently loaded content, returning a structured object containing details such as the content ID, title, author, and duration.
   * @since — v1.28.6
   */
  async getContentData() {
    return {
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
  }

  /**
   * Cleans up the adapter resources and marks it as destroyed.
   * @returns {Promise<void>} - A promise that settles when `destroy` completes.
   * @since — v1.28.5
   */
  async destroy() {
    if (this.#destroyed) return;

    try {
      this.#audioElement.pause();
      this.#audioElement.src = '';
      this.#currentContentId = null;
      this.#audioElement.load();
    } catch (error) {
      // We catch errors during cleanup to ensure the destruction process completes.
    } finally {
      // @ts-ignore
      this.#audioElement = null;
    }
    this.#destroyed = true;
    super.destroy();
  }
}

export { HtmlAudioAdapter };
