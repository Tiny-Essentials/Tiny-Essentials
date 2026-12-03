#!/usr/bin/env node
/**
 * @fileoverview Semantic version helpers used by the `--since` filter.
 *
 * The project does not depend on `semver`, so the few operations the manager
 * needs live here: parse a loose version, compare two of them and test whether a
 * version is inside a range such as `>=1.2.0 <2.0.0` or `^1.4.0`.
 *
 * @version 1.0.0
 */

/**
 * Parses `v1.2.3-beta.1` into its numeric parts.
 *
 * @param {string} value
 * @returns {{ major: number, minor: number, patch: number, pre: string } | null}
 * @since — v1.30.2
 */
export function parseVersion(value) {
  if (typeof value !== 'string') return null;

  const match = value.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([\w.]+))?/);
  if (!match) return null;

  return {
    major: Number(match[1] || 0),
    minor: Number(match[2] || 0),
    patch: Number(match[3] || 0),
    pre: match[4] || '',
  };
}

/**
 * Compares two versions. Returns a negative number when `a < b`, a positive
 * number when `a > b` and `0` when they are equal.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 * @since — v1.30.2
 */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);

  if (!left || !right) return String(a).localeCompare(String(b));

  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }

  if (left.pre === right.pre) return 0;
  if (!left.pre) return 1;
  if (!right.pre) return -1;

  return left.pre.localeCompare(right.pre);
}

/**
 * `true` when `version` satisfies the range expression.
 *
 * Supported syntax:
 *
 * - `1.2.3` / `=1.2.3` — exact match
 * - `>=1.2.0`, `>1.2.0`, `<=1.2.0`, `<1.2.0` — comparison
 * - `^1.2.0` — compatible with the major version
 * - `~1.2.0` — compatible with the minor version
 * - `1.2.x`, `1.x`, `*` — wildcard
 * - `>=1.0.0 <2.0.0` — space separated intersection
 * - `1.0.0 || 2.0.0` — union
 *
 * @param {string} version
 * @param {string} range
 * @returns {boolean}
 * @since — v1.30.2
 */
export function satisfies(version, range) {
  if (!range || range.trim() === '*' || range.trim() === '') return true;

  return range.split('||').some((part) => {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    return tokens.every((token) => satisfiesToken(version, token));
  });
}

/**
 * @param {string} version
 * @param {string} token
 * @returns {boolean}
 */
function satisfiesToken(version, token) {
  if (token === '*' || token === 'x') return true;

  const caret = token.startsWith('^');
  const tilde = token.startsWith('~');
  const operator = token.match(/^(>=|<=|>|<|=)/)?.[0] || '';
  const raw = token.slice(operator.length || (caret || tilde ? 1 : 0));

  if (raw.includes('x') || raw.includes('*')) {
    const prefix = raw.split('.').filter((part) => part !== 'x' && part !== '*');
    const current = String(version).replace(/^v/, '').split('.');
    return prefix.every((part, index) => part === current[index]);
  }

  if (caret) {
    const base = parseVersion(raw);
    if (!base) return false;
    const upper = `${base.major + 1}.0.0`;
    return compareVersions(version, raw) >= 0 && compareVersions(version, upper) < 0;
  }

  if (tilde) {
    const base = parseVersion(raw);
    if (!base) return false;
    const upper = `${base.major}.${base.minor + 1}.0`;
    return compareVersions(version, raw) >= 0 && compareVersions(version, upper) < 0;
  }

  const comparison = compareVersions(version, raw);

  switch (operator) {
    case '>=':
      return comparison >= 0;
    case '<=':
      return comparison <= 0;
    case '>':
      return comparison > 0;
    case '<':
      return comparison < 0;
    default:
      return comparison === 0;
  }
}
