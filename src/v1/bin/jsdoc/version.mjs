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
 * @param {string} value - Version string to parse.
 * @returns {{ major: number, minor: number, patch: number, pre: string } | null} - Parsed components of the version.
 * @since — v1.30.3
 */
export function parseVersion(value) {
  if (typeof value !== 'string') return null;

  const match = value.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([\w.-]+))?/);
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
 * @param {string} a - First input for `compareVersions`.
 * @param {string} b - Second input for `compareVersions`.
 * @returns {number} - Relative order of the two versions.
 * @since — v1.30.3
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

  const aParts = left.pre.split('.');
  const bParts = right.pre.split('.');
  for (let i = 0; i < Math.min(aParts.length, bParts.length); i += 1) {
    const x = aParts[i];
    const y = bParts[i];
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
    // Numeric identifiers have no leading zeros. Compare lengths to avoid rounding.
    if (xNumeric && x.length !== y.length) return x.length - y.length;
    return x < y ? -1 : 1;
  }
  return aParts.length - bParts.length;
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
 * - `1.2.0 - 1.8.0` — inclusive range
 * - `1.0.0 || 2.0.0` — union
 *
 * @param {string} version - Version used by `satisfies`.
 * @param {string} range - Range used by `satisfies`.
 * @returns {boolean} - `true` when `version` satisfies the range expression.
 * @since — v1.30.3
 */
export function satisfies(version, range) {
  if (!range || range.trim() === '*' || range.trim() === '') return true;

  return range.split('||').some((part) => {
    const interval = part.trim().match(/^(v?\d\S*)\s+-\s+(v?\d\S*)$/);
    if (interval) {
      const [, from, to] = interval;
      const upper = parseVersion(to);
      if (!upper || compareVersions(version, from) < 0) return false;
      const precision = to.split(/[-+]/)[0].split('.').length;
      if (precision === 1) return compareVersions(version, `${upper.major + 1}.0.0`) < 0;
      if (precision === 2)
        return compareVersions(version, `${upper.major}.${upper.minor + 1}.0`) < 0;
      return compareVersions(version, to) <= 0;
    }
    const tokens = part
      .trim()
      .replace(/([<>]=?|[=~^])\s+/g, '$1')
      .split(/\s+/)
      .filter(Boolean);
    return tokens.every((token) => satisfiesToken(version, token));
  });
}

/**
 * Tests a value against one filter token.
 * @param {string} version - Version used by `satisfiesToken`.
 * @param {string} token - Token used by `satisfiesToken`.
 * @returns {boolean} - Whether the value satisfies the filter token.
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

  if (caret || tilde) {
    const base = parseVersion(raw);
    if (!base) return false;
    const precision = raw.split(/[-+]/)[0].split('.').length;
    let upper;
    if (precision === 1 || (caret && base.major > 0)) {
      upper = `${base.major + 1}.0.0`;
    } else if (tilde || base.minor > 0 || precision === 2) {
      upper = `${base.major}.${base.minor + 1}.0`;
    } else {
      upper = `0.0.${base.patch + 1}`;
    }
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
