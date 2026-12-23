/**
 * Extensions scanned when the caller does not ask for a specific list.
 * @since — v1.30.16
 */
export const DEFAULT_EXTENSIONS = Object.freeze([
  '.mjs',
  '.js',
  '.cjs',
  '.mts',
  '.ts',
  '.cts',
  '.jsx',
  '.tsx',
]);

/**
 * Folders that are never scanned, even when they are not ignored by git.
 * @since — v1.30.16
 */
export const SKIP_DIRECTORIES = Object.freeze(
  new Set([
    '.git',
    '.hg',
    '.svn',
    'node_modules',
    'bower_components',
    'jspm_packages',
    'coverage',
    'dist',
    'build',
    'out',
    'tmp',
    'temp',
    'vendor',
  ]),
);
