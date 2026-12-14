/**
 * Public API for the standalone TinyFork executable.
 * Both src/v1/bin and dist/v1/bin resolve the same package-root implementation.
 */
export { default, fork, parseTarget, resolveSourceFile } from '../../../TinyFork.mjs';
