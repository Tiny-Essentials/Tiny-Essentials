/*
 * Pins the process environment before any module under test is evaluated.
 *
 * Why a separate module instead of two lines at the top of `test/index.mjs`:
 * ES module imports are hoisted, so
 *
 *     process.env.TZ = 'UTC';
 *     import './libs/TinyColor.mjs';   // already evaluated by now
 *
 * runs the assignment *after* every import of the file. Several components
 * format dates and numbers, so the pin has to happen in a module that is
 * evaluated first, which is exactly what an `import './pinEnv.mjs'` placed
 * before the other imports guarantees (dependencies are evaluated depth first,
 * in import order).
 *
 * `test/index.mjs` keeps its own copy of the assignment for the case where the
 * file is imported directly, but this module is the one that actually wins.
 *
 * @see https://nodejs.org/api/cli.html#tz
 */

process.env.TZ = process.env.TZ || 'UTC';
process.env.LANG = process.env.LANG || 'C';
