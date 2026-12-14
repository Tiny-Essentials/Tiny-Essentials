import TinyHtmlMedia from '../TinyHtmlMedia.mjs';

/**
 * TinyVideo is a helper class for managing <video> elements.
 * It allows configuring all standard attributes such as src, poster, controls,
 * autoplay, loop, muted, playsinline, controlslist, crossorigin, preload,
 * disablepictureinpicture, disableremoteplayback, width, height, and volume,
 * with validation.
 *
 * @example
 * const video = new TinyHtmlVideo({
 *   src: 'video.mp4',
 *   controls: true,
 *   autoplay: false,
 *   width: 640,
 *   height: 360
 * });
 *
 * @extends TinyHtmlMedia<HTMLVideoElement>
 * @since — v1.24.1
 */
class TinyHtmlVideo extends TinyHtmlMedia {
  /**
   * Creates a new TinyVideo instance.
   * @param {Object} config - Config used by `TinyHtmlVideo`.
   * @param {string} [config.src=''] - The video file URL.
   * @param {string} [config.poster=''] - Image URL shown before playback starts.
   * @param {boolean} [config.controls=false] - Whether to show default controls.
   * @param {boolean} [config.autoplay=false] - Start playback automatically (muted may be required).
   * @param {boolean} [config.loop=false] - Replay automatically when finished.
   * @param {boolean} [config.muted=false] - Start playback muted.
   * @param {boolean} [config.playsinline=false] - Play inline instead of fullscreen (mobile devices).
   * @param {'nodownload'|'nofullscreen'|'noremoteplayback'|string} [config.controlslist] - Restrict controls visibility.
   * @param {'anonymous'|'use-credentials'} [config.crossorigin] - CORS setting for the video request.
   * @param {boolean} [config.disablepictureinpicture=false] - Disable Picture-in-Picture mode.
   * @param {boolean} [config.disableremoteplayback=false] - Disable casting / remote playback.
   * @param {'auto'|'metadata'|'none'} [config.preload] - Preload behavior suggestion.
   * @param {number} [config.width] - CSS pixel width of the video display.
   * @param {number} [config.height] - CSS pixel height of the video display.
   * @param {number} [config.volume] - Initial volume (0.0–1.0).
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class applied.
   */
  constructor({
    src = '',
    poster = '',
    controls = false,
    autoplay = false,
    loop = false,
    muted = false,
    playsinline = false,
    controlslist,
    crossorigin,
    disablepictureinpicture = false,
    disableremoteplayback = false,
    preload,
    width,
    height,
    volume,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('video'), tags, mainClass);

    if (src) this.src = src;
    if (poster) this.poster = poster;
    if (preload) this.preload = preload;

    this.controls = controls;
    this.autoplay = autoplay;
    this.loop = loop;
    this.muted = muted;
    this.playsinline = playsinline;
    this.disablepictureinpicture = disablepictureinpicture;
    this.disableremoteplayback = disableremoteplayback;

    if (controlslist) this.controlslist = controlslist;
    if (crossorigin) this.crossorigin = crossorigin;

    if (typeof volume === 'number') this.volume = volume;
    if (width !== undefined) this.width = width;
    if (height !== undefined) this.height = height;
  }

  // ------------------------
  // Attribute getters/setters
  // ------------------------

  /**
   * Updates the element’s `src` property.
   * @param {string} src - New value for the element’s `src` property.
   * @since — v1.24.1
   */
  set src(src) {
    if (typeof src !== 'string') throw new TypeError('TinyVideo: "src" must be a string.');
    this.setAttr('src', src);
  }
  /**
   * Reads the `src` attribute.
   * @returns {string|null} - Current value of the `src` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get src() {
    return this.attrString('src');
  }

  /**
   * Updates the element’s `poster` property.
   * @param {string} poster - New value for the element’s `poster` property.
   * @since — v1.24.1
   */
  set poster(poster) {
    if (typeof poster !== 'string') throw new TypeError('TinyVideo: "poster" must be a string.');
    this.setAttr('poster', poster);
  }
  /**
   * Reads the `poster` attribute.
   * @returns {string|null} - Current value of the `poster` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get poster() {
    return this.attrString('poster');
  }

  /**
   * Updates the element’s `controls` property.
   * @param {boolean} controls - New value for the element’s `controls` property.
   * @since — v1.24.1
   */
  set controls(controls) {
    if (typeof controls !== 'boolean') throw new TypeError('"controls" must be a boolean.');
    controls ? this.addProp('controls') : this.removeProp('controls');
  }
  /**
   * Reads the `controls` flag.
   * @returns {boolean} - Current value of the `controls` flag.
   * @since — v1.24.1
   */
  get controls() {
    return this.hasProp('controls');
  }

  /**
   * Updates the element’s `playsinline` property.
   * @param {boolean} playsinline - New value for the element’s `playsinline` property.
   * @since — v1.24.1
   */
  set playsinline(playsinline) {
    if (typeof playsinline !== 'boolean') throw new TypeError('"playsinline" must be a boolean.');
    playsinline ? this.addProp('playsinline') : this.removeProp('playsinline');
  }
  /**
   * Reads the `playsinline` flag.
   * @returns {boolean} - Current value of the `playsinline` flag.
   * @since — v1.24.1
   */
  get playsinline() {
    return this.hasProp('playsinline');
  }

  /**
   * Updates the element’s `controlslist` property.
   * @param {'nodownload'|'nofullscreen'|'noremoteplayback'|string} controlslist - New value for the element’s `controlslist` property.
   * @since — v1.24.1
   */
  set controlslist(controlslist) {
    if (typeof controlslist !== 'string')
      throw new TypeError('TinyVideo: "controlslist" must be a string.');
    this.setAttr('controlslist', controlslist);
  }
  /**
   * Reads the `controlslist` attribute.
   * @returns {string|null} - Current value of the `controlslist` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get controlslist() {
    return this.attrString('controlslist');
  }

  /**
   * Updates the element’s `crossorigin` property.
   * @param {'anonymous'|'use-credentials'} crossorigin - New value for the element’s `crossorigin` property.
   * @since — v1.24.1
   */
  set crossorigin(crossorigin) {
    if (!['anonymous', 'use-credentials'].includes(crossorigin))
      throw new TypeError('TinyVideo: "crossorigin" must be "anonymous" or "use-credentials".');
    this.setAttr('crossorigin', crossorigin);
  }
  /**
   * Reads the `crossorigin` attribute.
   * @returns {string|null} - Current value of the `crossorigin` attribute or `null` if unavailable.
   * @since — v1.24.1
   */
  get crossorigin() {
    return this.attrString('crossorigin');
  }

  /**
   * Updates the element’s `disablepictureinpicture` property.
   * @param {boolean} disable - New value for the element’s `disablepictureinpicture` property.
   * @since — v1.24.1
   */
  set disablepictureinpicture(disable) {
    if (typeof disable !== 'boolean')
      throw new TypeError('"disablepictureinpicture" must be a boolean.');
    disable ? this.addProp('disablepictureinpicture') : this.removeProp('disablepictureinpicture');
  }
  /**
   * Reads the `disablepictureinpicture` flag.
   * @returns {boolean} - Current value of the `disablepictureinpicture` flag.
   * @since — v1.24.1
   */
  get disablepictureinpicture() {
    return this.hasProp('disablepictureinpicture');
  }

  /**
   * Updates the element’s `disableremoteplayback` property.
   * @param {boolean} disable - New value for the element’s `disableremoteplayback` property.
   * @since — v1.24.1
   */
  set disableremoteplayback(disable) {
    if (typeof disable !== 'boolean')
      throw new TypeError('"disableremoteplayback" must be a boolean.');
    disable ? this.addProp('disableremoteplayback') : this.removeProp('disableremoteplayback');
  }
  /**
   * Reads the `disableremoteplayback` flag.
   * @returns {boolean} - Current value of the `disableremoteplayback` flag.
   * @since — v1.24.1
   */
  get disableremoteplayback() {
    return this.hasProp('disableremoteplayback');
  }

  // ------------------------
  // Fullscreen controls
  // ------------------------

  /**
   * Requests fullscreen display for the element.
   * @returns {Promise<void>|undefined} - Fullscreen request promise, if supported.
   * @since — v1.24.1
   */
  requestFullscreen() {
    return this.el.requestFullscreen();
  }

  /**
   * Leaves fullscreen mode.
   * @returns {Promise<boolean>} - A promise resolving to whether fullscreen mode was exited.
   * @since — v1.24.1
   */
  async exitFullscreen() {
    if (document.fullscreenElement === this.el) {
      await document.exitFullscreen();
      return true;
    }
    return false;
  }
}

export default TinyHtmlVideo;
