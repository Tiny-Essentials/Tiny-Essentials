import TinyHtmlMedia from '../TinyHtmlMedia.mjs';

/**
 * TinyHtmlAudio is a helper class for managing <audio> elements.
 * It provides full support for standard audio attributes such as
 * `src`, `preload`, `controls`, `autoplay`, `loop`, `muted`, and `volume`,
 * using validated getters and setters for consistency.
 *
 * @example
 * const audio = new TinyHtmlAudio({
 *   src: 'music.mp3',
 *   controls: true,
 *   autoplay: false,
 *   loop: true,
 *   volume: 0.8
 * });
 *
 * @extends TinyHtmlMedia<HTMLAudioElement>
 * @since — v1.24.1
 */
class TinyHtmlAudio extends TinyHtmlMedia {
  /**
   * Creates a new TinyHtmlAudio instance.
   * @param {Object} config - Configuration object.
   * @param {string} [config.src=""] - Audio source URL.
   * @param {'auto'|'metadata'|'none'} [config.preload] - Preload behavior.
   * @param {boolean} [config.controls=false] - Whether playback controls are displayed.
   * @param {boolean} [config.autoplay=false] - Whether playback starts automatically.
   * @param {boolean} [config.loop=false] - Whether playback should loop.
   * @param {boolean} [config.muted=false] - Whether the audio starts muted.
   * @param {number} [config.volume] - Initial playback volume (0.0 to 1.0).
   * @param {string|string[]|Set<string>} [config.tags=[]] - Initial CSS classes.
   * @param {string} [config.mainClass=""] - Main CSS class.
   * @throws {TypeError} If any attribute is of the wrong type.
   */
  constructor({
    src = '',
    preload,
    controls = false,
    autoplay = false,
    loop = false,
    muted = false,
    volume,
    tags = [],
    mainClass = '',
  } = {}) {
    super(document.createElement('audio'), tags, mainClass);

    this.src = src;
    if (preload !== undefined) this.preload = preload;
    this.controls = controls;
    this.autoplay = autoplay;
    this.loop = loop;
    this.muted = muted;
    if (volume !== undefined) this.volume = volume;
  }

  /**
   * Updates the element’s `src` property.
   * @param {string} src - New value for the element’s `src` property.
   * @since — v1.24.1
   */
  set src(src) {
    if (typeof src !== 'string') throw new TypeError('TinyHtmlAudio: "src" must be a string.');
    if (src) this.setAttr('src', src);
    else this.removeAttr('src');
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
   * Updates the element’s `controls` property.
   * @param {boolean} controls - New value for the element’s `controls` property.
   * @since — v1.24.1
   */
  set controls(controls) {
    if (typeof controls !== 'boolean')
      throw new TypeError('TinyHtmlAudio: "controls" must be a boolean.');
    if (controls) this.addProp('controls');
    else this.removeProp('controls');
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
   * Updates the element’s `autoplay` property.
   * @param {boolean} autoplay - New value for the element’s `autoplay` property.
   * @since — v1.24.1
   */
  set autoplay(autoplay) {
    if (typeof autoplay !== 'boolean')
      throw new TypeError('TinyHtmlAudio: "autoplay" must be a boolean.');
    if (autoplay) this.addProp('autoplay');
    else this.removeProp('autoplay');
  }

  /**
   * Reads the `autoplay` flag.
   * @returns {boolean} - Current value of the `autoplay` flag.
   * @since — v1.24.1
   */
  get autoplay() {
    return this.hasProp('autoplay');
  }

  /**
   * Updates the element’s `loop` property.
   * @param {boolean} loop - New value for the element’s `loop` property.
   * @since — v1.24.1
   */
  set loop(loop) {
    if (typeof loop !== 'boolean') throw new TypeError('TinyHtmlAudio: "loop" must be a boolean.');
    if (loop) this.addProp('loop');
    else this.removeProp('loop');
  }

  /**
   * Reads the `loop` flag.
   * @returns {boolean} - Current value of the `loop` flag.
   * @since — v1.24.1
   */
  get loop() {
    return this.hasProp('loop');
  }

  /**
   * Updates the element’s `muted` property.
   * @param {boolean} muted - New value for the element’s `muted` property.
   * @since — v1.24.1
   */
  set muted(muted) {
    if (typeof muted !== 'boolean')
      throw new TypeError('TinyHtmlAudio: "muted" must be a boolean.');
    if (muted) this.addProp('muted');
    else this.removeProp('muted');
  }

  /**
   * Reads the `muted` flag.
   * @returns {boolean} - Current value of the `muted` flag.
   * @since — v1.24.1
   */
  get muted() {
    return this.hasProp('muted');
  }

  /**
   * Updates the element’s `volume` property.
   * @param {number} volume - New value for the element’s `volume` property.
   * @since — v1.24.1
   */
  set volume(volume) {
    if (typeof volume !== 'number' || volume < 0 || volume > 1)
      throw new TypeError('TinyHtmlAudio: "volume" must be a number between 0.0 and 1.0.');
    this.el.volume = volume; // direct property on <audio>
  }

  /**
   * Reads the element’s `volume` property.
   * @returns {number} - Current value of the element’s `volume` property.
   * @since — v1.24.1
   */
  get volume() {
    return this.el.volume;
  }
}

export default TinyHtmlAudio;
