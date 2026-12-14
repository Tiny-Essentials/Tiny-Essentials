import { createCheckDestroyed } from '../utils/tools.mjs';

const checkDestroy = createCheckDestroyed('TinyTextDiffer');

/**
 * Represents the result of a single text segment comparison.
 * @typedef {Object} DiffResult
 * @property {string} value - The actual string content of the segment.
 * @property {"normal"|"added"|"deleted"} type - The status of the segment relative to the comparison.
 */

/**
 * A utility class to store a history of text strings and compute the differences
 * between any two versions, generating a detailed diff output.
 * @since — v1.25.1
 */
class TinyTextDiffer {
  /** @type {string[]} */
  #history = [];

  /** @type {boolean} */
  #destroyed = false;

  /**
   * Reads the destroyed.
   * @since — v1.28.1
   */
  get destroyed() {
    return this.#destroyed;
  }

  /**
   * Retrieves a shallow copy of the current history array.
   * @returns {string[]} - Current value of the history.
   * @since — v1.25.1
   */
  get history() {
    checkDestroy(this.#destroyed);
    return [...this.#history];
  }

  /**
   * Overwrites the current history array, ensuring all elements are valid strings.
   * @param {string[]} history - New value for the history.
   * @since — v1.25.1
   */
  set history(history) {
    checkDestroy(this.#destroyed);
    if (!Array.isArray(history)) {
      throw new TypeError('History data must be provided as an array.');
    }
    if (!history.every((item) => typeof item === 'string')) {
      throw new TypeError('All items in the history array must be strings.');
    }
    /** @type {string[]} */
    this.#history = [...history];
  }

  /**
   * Gets the total number of versions currently stored in the history.
   * @returns {number} - Current value of the size.
   * @since — v1.25.1
   */
  get size() {
    checkDestroy(this.#destroyed);
    return this.#history.length;
  }

  /**
   * Initializes a new instance of TinyTextDiffer.
   * @param {string[]} [history=[]] - History used by `TinyTextDiffer`.
   */
  constructor(history = []) {
    this.history = history;
  }

  /**
   * Rejects nonnumeric text indices.
   * @param {any} index - Index for `checkIndex`.
   * @throws {TypeError} - If the index is not a number.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  #checkIndex(index) {
    if (typeof index !== 'number') {
      throw new TypeError('The provided index must be a valid number.');
    }
  }

  /**
   * Rejects nonstring text values.
   * @param {any} text - Text for `checkText`.
   * @throws {TypeError} - If the text is not a string.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  #checkText(text) {
    if (typeof text !== 'string') {
      throw new TypeError('The provided text must be a valid string.');
    }
  }

  /**
   * Retrieves the text string at the specified index.
   * @param {number} index - Position of the target entry.
   * @returns {string} - Value associated with the requested entry.
   * @since — v1.25.1
   */
  get(index) {
    checkDestroy(this.#destroyed);
    this.#checkIndex(index);
    if (typeof this.#history[index] === 'undefined') {
      throw new Error(`No text version found at index ${index}.`);
    }
    return this.#history[index];
  }

  /**
   * Checks if a text string exists at the specified index.
   * @param {number} index - Position of the target entry.
   * @returns {boolean} - Whether a text string exists at the specified index.
   * @since — v1.25.1
   */
  has(index) {
    checkDestroy(this.#destroyed);
    this.#checkIndex(index);
    return typeof this.#history[index] !== 'undefined';
  }

  /**
   * Appends a new text string to the end of the history.
   * @param {string} text - Text for `add`.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  add(text) {
    checkDestroy(this.#destroyed);
    this.#checkText(text);
    this.#history.push(text);
  }

  /**
   * Removes and returns the last text string from the history.
   * @returns {string | undefined} - Removed value or `undefined` if absent.
   * @since — v1.25.1
   */
  remove() {
    checkDestroy(this.#destroyed);
    return this.#history.pop();
  }

  /**
   * Inserts a text string at the specified index position.
   * @param {number} index - Position of the target entry.
   * @param {string} text - Text for `addAt`.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  addAt(index, text) {
    checkDestroy(this.#destroyed);
    this.#checkIndex(index);
    this.#checkText(text);
    this.#history.splice(index, 0, text);
  }

  /**
   * Removes the text string at the specified index position.
   * @param {number} index - Position of the target entry.
   * @returns {boolean} - Whether an entry was removed at the requested index.
   * @since — v1.25.1
   */
  removeAt(index) {
    checkDestroy(this.#destroyed);
    this.#checkIndex(index);
    const oldSize = this.#history.length;
    this.#history.splice(index, 1);
    const newSize = this.#history.length;
    return oldSize !== newSize;
  }

  /**
   * Empties the entire history.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  clear() {
    checkDestroy(this.#destroyed);
    this.#history = [];
  }

  /**
   * Compares multiple pairs of text strings from the history based on their indices.
   * Each pair of indices (e.g., index1 and index2) will produce a DiffResult array.
   * @param {...number} indexes - An even number of indices to be compared in pairs.
   * @returns {(DiffResult[])[]} An array of DiffResult arrays for each compared pair.
   * @since — v1.25.1
   */
  compare(...indexes) {
    checkDestroy(this.#destroyed);

    /** @type {number} */
    const totalIndexes = indexes.length;

    if (totalIndexes === 0 || totalIndexes % 2 !== 0) {
      throw new Error(
        'The compare method requires an even number of indices to form comparison pairs.',
      );
    }

    /** @type {(DiffResult[])[]} */
    const results = [];

    for (let i = 0; i < totalIndexes; i += 2) {
      const i2 = i + 1;
      if (i2 > totalIndexes - 1) continue;
      this.#checkIndex(indexes[i]);
      this.#checkIndex(indexes[i2]);

      /** @type {string} */
      const str1 = this.#history[indexes[i]];
      /** @type {string} */
      const str2 = this.#history[indexes[i2]];

      results.push(this._computeDiff(str1, str2));
    }

    return results;
  }

  /**
   * Computes the Longest Common Subsequence (LCS) to generate the diff result.
   * @private
   * @param {string} str1 - Str1 used by `_computeDiff`.
   * @param {string} str2 - Str2 used by `_computeDiff`.
   * @returns {DiffResult[]} - The Longest Common Subsequence (LCS) to generate the diff result.
   * @since — v1.25.1
   */
  _computeDiff(str1, str2) {
    /** @type {number} */
    const len1 = str1.length;
    /** @type {number} */
    const len2 = str2.length;

    /** @type {number[][]} */
    const matrix = Array(len1 + 1)
      .fill(null)
      .map(() => Array(len2 + 1).fill(0));

    /** @type {number} */
    let i = 1;
    /** @type {number} */
    let j = 1;

    for (i = 1; i <= len1; i++) {
      for (j = 1; j <= len2; j++) {
        if (str1[i - 1] === str2[j - 1]) {
          matrix[i][j] = matrix[i - 1][j - 1] + 1;
        } else {
          matrix[i][j] = Math.max(matrix[i - 1][j], matrix[i][j - 1]);
        }
      }
    }

    i = len1;
    j = len2;

    /** @type {DiffResult[]} */
    const result = [];

    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && str1[i - 1] === str2[j - 1]) {
        result.unshift({ value: str1[i - 1], type: 'normal' });
        i--;
        j--;
      } else if (j > 0 && (i === 0 || matrix[i][j - 1] >= matrix[i - 1][j])) {
        result.unshift({ value: str2[j - 1], type: 'added' });
        j--;
      } else if (i > 0 && (j === 0 || matrix[i][j - 1] < matrix[i - 1][j])) {
        result.unshift({ value: str1[i - 1], type: 'deleted' });
        i--;
      }
    }

    return result.reduce((/** @type {DiffResult[]} */ acc, /** @type {DiffResult} */ curr) => {
      /** @type {number} */
      const lastIndex = acc.length - 1;

      if (acc.length > 0 && acc[lastIndex].type === curr.type) {
        acc[lastIndex].value += curr.value;
      } else {
        acc.push(curr);
      }
      return acc;
    }, []);
  }

  /**
   * Cleans up internal references and marks the instance as destroyed to prevent memory leaks.
   * @returns {void} - No return value.
   * @since — v1.25.1
   */
  destroy() {
    if (this.#destroyed) return;
    this.#history = [];
    this.#destroyed = true;
  }
}

export default TinyTextDiffer;
