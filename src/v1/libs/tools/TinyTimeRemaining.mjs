import { formatCustomTimer } from '../../basics/clock.mjs';

/**
 * @typedef {object} TimeRemainingOptions
 * @property {() => number} [now] Clock in milliseconds. Defaults to performance.now().
 * @property {(completed: number, total: number, elapsedMs: number) => number | null} [estimate] Return remaining milliseconds or null when unavailable.
 * @property {string} [format] Default pattern for {time}.
 * @property {(ms: number) => string} [formatter] Custom rendering of {time}, overriding the pattern.
 * @property {string} [unknown] Placeholder before an estimate is available.
 */

/**
 * Estimate task duration from cumulative progress in any consistent unit.
 * @since — v1.30.15
 */
class TinyTimeRemaining {
  #total;
  #now;
  #estimate;
  #format;
  #formatter;
  #unknown;
  #start = 0;
  #completed = 0;
  /** @type {number | null} */
  #remaining = null;

  /**
   * Start timing a task.
   * @param {number} total Positive workload.
   * @param {TimeRemainingOptions} [options] Timing and display settings.
   */
  constructor(
    total,
    {
      now = () => performance.now(),
      estimate,
      format = '{hours}:{minutes}:{seconds}',
      formatter,
      unknown = '--:--:--',
    } = {},
  ) {
    this.#now = now;
    this.#estimate = estimate;
    this.#format = format;
    this.#formatter = formatter;
    this.#unknown = unknown;
    this.#total = total;
    this.reset(total);
  }

  /**
   * Restart from zero with the same settings.
   * @param {number} [total] New workload.
   * @returns {this} This estimator.
   * @since — v1.30.15
   */
  reset(total = this.#total) {
    if (!Number.isFinite(total) || total <= 0)
      throw new RangeError('Expected a positive finite total.');
    const start = this.#now();
    if (!Number.isFinite(start)) throw new RangeError('Expected a finite clock reading.');
    this.#start = start;
    this.#total = total;
    this.#completed = 0;
    this.#remaining = null;
    return this;
  }

  /**
   * Record cumulative progress. Repeat a value to account for a stall.
   * @param {number} completed Units finished so far.
   * @returns {this} This estimator.
   * @since — v1.30.15
   */
  update(completed) {
    if (!Number.isFinite(completed) || completed < this.#completed || completed > this.#total)
      throw new RangeError('Progress must be nondecreasing and within the workload.');
    const elapsed = this.#now() - this.#start;
    if (!Number.isFinite(elapsed) || elapsed < 0) throw new RangeError('Invalid elapsed time.');
    let remaining = null;
    if (completed === this.#total) remaining = 0;
    else if (this.#estimate) remaining = this.#estimate(completed, this.#total, elapsed);
    else if (completed > 0 && elapsed > 0)
      remaining = elapsed * ((this.#total - completed) / completed);
    if (
      completed < this.#total &&
      remaining !== null &&
      (!Number.isFinite(remaining) || remaining <= 0)
    )
      throw new RangeError('Expected positive remaining milliseconds or null.');
    this.#remaining = remaining === null ? null : Math.ceil(remaining);
    this.#completed = completed;
    return this;
  }

  /**
   * Record additional work.
   * @param {number} [units] Units finished since the last update.
   * @returns {this} This estimator.
   * @since — v1.30.15
   */
  advance(units = 1) {
    if (!Number.isFinite(units) || units < 0) throw new RangeError('Expected nonnegative units.');
    return this.update(this.#completed + units);
  }

  /**
   * @returns {number | null} Latest estimate in whole milliseconds, or null while unknown.
   * @since — v1.30.15
   */
  getRemainingMs() {
    return this.#remaining;
  }

  /**
   * Replace every {time} in a message with the latest estimate.
   * @param {string} [text] Message template.
   * @param {string} [pattern] Override the configured format or formatter for this call.
   * @returns {string} Formatted message.
   * @since — v1.30.15
   */
  format(text = '{time}', pattern) {
    const ms = this.#remaining;
    const value =
      ms === null
        ? this.#unknown
        : pattern === undefined && this.#formatter
          ? this.#formatter(ms)
          : formatCustomTimer(Math.ceil(ms / 1000), 'hours', pattern ?? this.#format);
    return text.replaceAll('{time}', () => value);
  }
}

export default TinyTimeRemaining;
