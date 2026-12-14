/**
 * Randomly shuffles the elements of an array in place using the Fisher–Yates algorithm.
 *
 * This implementation ensures a uniform distribution of permutations.
 * Original algorithm source: StackOverflow (link above).
 *
 * @reference https://stackoverflow.com/questions/2450954/how-to-randomize-shuffle-a-javascript-array
 *
 * @template {any[]} T - Generic value type accepted by `shuffleArray`.
 * @param {T} items - The array to shuffle.
 * @returns {T} The same array instance, now shuffled in place.
 * @since — v1.1.0
 */
export function shuffleArray(items) {
  if (!Array.isArray(items)) {
    throw new TypeError("Argument 'items' must be an array.");
  }

  let currentIndex = items.length,
    randomIndex;

  // While there remain elements to shuffle...
  while (currentIndex !== 0) {
    // Pick a remaining element...
    randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;

    // And swap it with the current element.
    [items[currentIndex], items[randomIndex]] = [items[randomIndex], items[currentIndex]];
  }

  return items;
}

/**
 * Generates an array with repeated phases according to counts.
 *
 * @template {any} BlockValue - Block value type.
 * @param {BlockValue[]} phases - Array of phase names, e.g., ['Full', 'Half1', 'Half2', 'New'].
 * @param {number[]} counts - Array of integers specifying how many times to repeat each phase, e.g., [4,5,5,4].
 * @returns {BlockValue[]} - Flattened array containing phases repeated according to counts, concatenated in order.
 * @since — v1.21.0
 */
export function multiplyArrayBlocks(phases, counts) {
  if (!Array.isArray(phases)) {
    throw new TypeError("Argument 'phases' must be an array.");
  }
  if (!Array.isArray(counts)) {
    throw new TypeError("Argument 'counts' must be an array.");
  }

  if (phases.length !== counts.length) {
    throw new RangeError("The 'phases' and 'counts' arrays must have the same length.");
  }

  const result = [];
  for (let i = 0; i < phases.length; i++) {
    if (typeof counts[i] !== 'number' || Number.isNaN(counts[i])) {
      throw new TypeError(`Element at counts[${i}] must be a valid number.`);
    }

    for (let j = 0; j < counts[i]; j++) {
      result.push(phases[i]);
    }
  }
  return result;
}

/**
 * @template T
 * @typedef {Object} DiffArrayListData
 * @property {T[]} added - Items that only exist in the new array.
 * @property {T[]} removed - Items that only existed in the old array.
 */

/**
 * Diff two class lists.
 * @template T - Generic value type accepted by `diffArrayList`.
 * @param {T[]} oldItems - The original/old array for comparison.
 * @param {T[]} newItems - The new array for comparison.
 * @returns {DiffArrayListData<T>} An object containing arrays of added and removed items.
 * @since — v1.22.1
 */
export function diffArrayList(oldItems, newItems) {
  if (!Array.isArray(oldItems)) {
    throw new TypeError("Argument 'oldItems' must be an array.");
  }
  if (!Array.isArray(newItems)) {
    throw new TypeError("Argument 'newItems' must be an array.");
  }

  const removed = oldItems.filter((c) => !newItems.includes(c));
  const added = newItems.filter((c) => !oldItems.includes(c));
  return { added, removed };
}

/**
 * Generates a comparator function to sort an array of objects by a given key.
 *
 * @param {string|null} [item] - The object key to sort by.
 * @param {boolean} [isReverse=false] - If `true`, the sorting will be in descending order.
 * @returns {(a: Object<string|number, *>, b: Object<string|number, *>) => number} Comparator function compatible with Array.prototype.sort().
 *
 * @example
 * const arr = [{ pos: 2 }, { pos: 1 }, { pos: 3 }];
 * arr.sort(arraySortPositions('pos')); // Ascending: [{pos: 1}, {pos: 2}, {pos: 3}]
 *
 * @example
 * const arr = [{ pos: 2 }, { pos: 1 }, { pos: 3 }];
 * arr.sort(arraySortPositions('pos', true)); // Descending: [{pos: 3}, {pos: 2}, {pos: 1}]
 * @since — v1.24.1
 */
export function arraySortPositions(item, isReverse = false) {
  if (item !== undefined && item !== null && typeof item !== 'string') {
    throw new TypeError("Argument 'item' must be a string or null.");
  }
  if (typeof isReverse !== 'boolean') {
    throw new TypeError("Argument 'isReverse' must be a boolean.");
  }

  if (!isReverse) {
    return function (a, b) {
      return (item ? a[item] : a) < (item ? b[item] : b)
        ? -1
        : (item ? a[item] : a) > (item ? b[item] : b)
          ? 1
          : 0;
    };
  } else {
    return function (a, b) {
      return (item ? a[item] : a) > (item ? b[item] : b)
        ? -1
        : (item ? a[item] : a) < (item ? b[item] : b)
          ? 1
          : 0;
    };
  }
}
