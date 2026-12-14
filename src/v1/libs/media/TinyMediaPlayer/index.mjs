import { EventEmitter } from 'events';
import { createCheckDestroyed } from '../../utils/tools.mjs';

/**
 * @typedef {import('../../../basics/mediaContent.mjs').PictureDataType} PictureDataType
 * @typedef {import('../../../basics/mediaContent.mjs').MediaContent<PictureDataType>} MediaContent
 */

/**
 * @typedef {Object} ContentTimeData
 * @property {number} total - The total duration of the media in milliseconds.
 * @property {number} current - The current playback position in milliseconds.
 * @property {number} remaining - The remaining time until the media ends in milliseconds.
 * @property {number} playbackPercentage - The percentage of the media that has been played (0 to 100).
 */

/**
 * Represents the data structure for a piece of content.
 * @typedef {Object} ContentData
 * @property {string} id - The unique identifier for the content.
 * @property {string} createdAt - The timestamp indicating when the content was created.
 * @property {string} title - The title of the content.
 * @property {number} duration - The duration of the content.
 * @property {string} artistId - The unique identifier for the artist.
 * @property {string} [artistName] - The name of the artist (optional).
 * @property {string} [description] - A brief description of the content (optional).
 * @property {string} [avatar] - The URL for the artist's avatar image (optional).
 * @property {string} [url] - The URL to access the content (optional).
 */

const checkDestroy = createCheckDestroyed('BaseMediaAdapter');

/**
 * Event map for {@link BaseMediaAdapter}.
 *
 * Adapters bridge third-party players, so the map enumerates every event that
 * the built-in adapters (YouTube, SoundCloud, HTML5 audio/video and the mock)
 * may emit. Keeping the map closed (instead of intersecting it with
 * `Record<string, ...>`) is what allows `ICustomEventEmitter` to type-check the
 * event names and their listener signatures.
 *
 * @typedef {Object} BaseMediaAdapterEvents
 * @property {() => void} destroyed - Emitted when the adapter is destroyed.
 * @property {(volume: number) => void} volumeChange - Emitted when the volume changes (0.0 to 1.0).
 * @property {(time: number) => void} seek - Emitted when a seek happens (in milliseconds).
 * @property {() => void} play - Emitted when playback starts or resumes.
 * @property {() => void} pause - Emitted when playback is paused.
 * @property {() => void} ended - Emitted when playback reaches the end.
 * @property {(data: ContentTimeData) => void} timeupdate - Emitted periodically with the current time data.
 * @property {() => void} onReady - Emitted when the underlying player is ready.
 * @property {(error: any) => void} error - Emitted when the underlying player reports an error.
 * @property {(event: any) => void} onStateChange - Emitted when the player state changes.
 * @property {(event: any) => void} onPlaybackQualityChange - Emitted when the playback quality changes.
 * @property {(event: any) => void} onPlaybackRateChange - Emitted when the playback rate changes.
 * @property {(event: any) => void} onApiChange - Emitted when the player API module changes.
 * @property {(event: any) => void} onAutoplayBlocked - Emitted when autoplay is blocked by the browser.
 */

/** @type {new () => import('../../../jsdoc/EventEmitter.mjs').ICustomEventEmitter<BaseMediaAdapterEvents>} */
const TypedEventEmitter = /** @type {any} */ (EventEmitter);

/**
 * Interface definition for a Media Provider Adapter.
 * All specific API wrappers must extend and implement this class.
 * @abstract
 * @since — v1.28.5
 */
class BaseMediaAdapter extends TypedEventEmitter {
  constructor() {
    if (new.target === BaseMediaAdapter) {
      throw new Error('BaseMediaAdapter is an abstract class and cannot be instantiated directly.');
    }
    super();
  }

  /** @type {boolean} */
  #destroyed = false;

  /**
   * Reads the destroyed.
   * @since — v1.28.5
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Returns the thumbnail URL for the currently loaded track.
   * @param {string} trackId - The SoundCloud track ID.
   * @returns {string} The thumbnail URL.
   * @throws {TypeError} If the trackId is not a valid string.
   * @since — v1.28.10
   */
  static getThumbnailUrl(trackId) {
    if (typeof trackId !== 'string' || trackId.trim() === '') {
      throw new TypeError('The "trackId" must be a non-empty string.');
    }
    return ``;
  }

  /**
   * Determines if this adapter can play the provided content.
   * @param {MediaContent} content - The media content to evaluate.
   * @returns {boolean} True if the adapter can handle the content, false otherwise.
   * @since — v1.28.5
   */
  static canHandle(content) {
    throw new Error('Method "canHandle" must be implemented by the subclass.');
  }

  /**
   * Synchronously checks whether the media adapter is fully initialized and ready.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.6
   */
  isReady() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "isReady" must be implemented by the subclass.');
  }

  /**
   * Checks whether the media adapter is paused.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  isPaused() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "isPaused" must be implemented by the subclass.');
  }

  /**
   * Checks whether the media adapter is ended.
   * @returns {boolean} True if the adapter is ready, false otherwise.
   * @since — v1.28.8
   */
  isEnded() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "isEnded" must be implemented by the subclass.');
  }

  /**
   * Asynchronously waits until the content media adapter is fully initialized and ready.
   * @returns {Promise<void>} A promise that resolves once the adapter is ready.
   * @since — v1.28.6
   */
  async waitIsReady() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "waitIsReady" must be implemented by the subclass.');
  }

  /**
   * Determines if this adapter can play the provided content.
   * @param {MediaContent} content - The media content to evaluate.
   * @returns {boolean} True if the adapter can handle the content, false otherwise.
   * @since — v1.28.5
   */
  canHandle(content) {
    checkDestroy(this.#destroyed);
    return BaseMediaAdapter.canHandle(content);
  }

  /**
   * Starts or resumes playback of the provided content.
   * @param {MediaContent} content - The media content to play.
   * @returns {Promise<void>} - A promise that settles when `play` completes.
   * @since — v1.28.5
   */
  async play(content) {
    checkDestroy(this.#destroyed);
    throw new Error('Method "play" must be implemented by the subclass.');
  }

  /**
   * Pauses the current playback.
   * @returns {Promise<void>} - A promise that settles when `pause` completes.
   * @since — v1.28.5
   */
  async pause() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "pause" must be implemented by the subclass.');
  }

  /**
   * Stops the playback completely and resets the internal platform state.
   * @returns {Promise<void>} - A promise that settles when `stop` completes.
   * @since — v1.28.5
   */
  async stop() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "stop" must be implemented by the subclass.');
  }

  /**
   * Seeks to a specific time in the media timeline.
   * @param {number} timeMs - The target time in milliseconds.
   * @returns {Promise<void>} - A promise that settles when `seek` completes.
   * @since — v1.28.5
   */
  async seek(timeMs) {
    checkDestroy(this.#destroyed);
    throw new Error('Method "seek" must be implemented by the subclass.');
  }

  /**
   * Checks whether the player is currently muted.
   * @returns {boolean|null} True if muted, false otherwise.
   * @since — v1.28.7
   */
  isMuted() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "isMuted" must be implemented by the subclass.');
  }

  /**
   * Mutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `mute` completes.
   * @since — v1.28.7
   */
  async mute() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "mute" must be implemented by the subclass.');
  }

  /**
   * Unmutes the current playback.
   * @returns {Promise<void>} - A promise that settles when `unMute` completes.
   * @since — v1.28.7
   */
  async unMute() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "unMute" must be implemented by the subclass.');
  }

  /**
   * Retrieves the current playback time from the underlying API.
   * @returns {number} The current time in milliseconds.
   * @since — v1.28.5
   */
  getCurrentTime() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getCurrentTime" must be implemented by the subclass.');
  }

  /**
   * Gets the total duration of the content.
   * @returns {number} The total duration in milliseconds.
   * @since — v1.28.5
   */
  getTotalDuration() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getTotalDuration" must be implemented by the subclass.');
  }

  /**
   * Gets the remaining time until the content ends.
   * @returns {number} The remaining time in milliseconds.
   * @since — v1.28.5
   */
  getRemainingTime() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getRemainingTime" must be implemented by the subclass.');
  }

  /**
   * Gets the percentage of the content that has been played.
   * @returns {number} The percentage from 0 to 100.
   * @since — v1.28.5
   */
  getPlaybackPercentage() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getPlaybackPercentage" must be implemented by the subclass.');
  }

  /**
   * Retrieves a consolidated object containing all time-related metrics for the current media content.
   * @returns {ContentTimeData} An object containing total, current, remaining time, and playback percentage.
   * @since — v1.28.5
   */
  getTimeData() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getTimeData" must be implemented by the subclass.');
  }

  /**
   * Sets the playback volume for the underlying API.
   * @param {number} volume - The volume level from 0.0 to 1.0.
   * @returns {void} - No return value.
   * @since — v1.28.5
   */
  setVolume(volume) {
    checkDestroy(this.#destroyed);
    throw new Error('Method "setVolume" must be implemented by the subclass.');
  }

  /**
   * Gets the playback volume for the underlying API.
   * @returns {number} - The volume level from 0.0 to 1.0.
   * @since — v1.28.5
   */
  getVolume() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getVolume" must be implemented by the subclass.');
  }

  /**
   * Retrieves the metadata of the currently loaded content, returning a structured
   * object containing details such as the content ID, title, author, and duration.
   * @returns {Promise<ContentData>} - The metadata of the currently loaded content, returning a structured object containing details such as the content ID, title, author, and duration.
   * @since — v1.28.6
   */
  async getContentData() {
    checkDestroy(this.#destroyed);
    throw new Error('Method "getContentData" must be implemented by the subclass.');
  }

  /**
   * Cleans up the instance.
   * @returns {void} - No return value.
   * @since — v1.28.5
   */
  destroy() {
    if (this.#destroyed) return;
    this.removeAllListeners();
    this.#destroyed = true;
    this.emit('destroyed');
  }
}

export { BaseMediaAdapter };
