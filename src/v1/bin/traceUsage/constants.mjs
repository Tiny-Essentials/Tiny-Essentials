#!/usr/bin/env node
/**
 * @fileoverview Shared constants for the usage tracer.
 *
 * @version 1.0.0
 */

/**
 * Version of the command, printed by `--version`.
 * @since — v1.30.5
 */
export const VERSION = '1.0.0';

/**
 * `true` while the command is published as a beta.
 *
 * A beta build prints a warning on every run, so the user knows the interface
 * may still change, but it never changes the exit code: the tool is safe to
 * use.
 * @since — v1.30.5
 */
export const BETA = true;

/**
 * Suffix appended to the version, e.g. `1.0.0-beta`.
 * @since — v1.30.5
 */
export const VERSION_SUFFIX = BETA ? '-beta' : '';
