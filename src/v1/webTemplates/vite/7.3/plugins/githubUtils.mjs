import { resolve } from 'path';
import { existsSync, copyFileSync } from 'fs';

/**
 * Plugin to copy index.html to 404.html for GitHub Pages compatibility.
 * @returns {import('vite').Plugin} - Vite plugin that copies the index page to the GitHub Pages fallback.
 * @since — v1.29.0
 */
export const CopyIndexToGithub404 = () => {
  /**
   * Variable to store the output directory captured from Vite
   * @type {string}
   */
  let outDir;

  return {
    name: 'github-copy-index-to-404',
    apply: 'build',
    // Capture Vite configuration to know the actual output directory
    configResolved(config) {
      outDir = config.build.write === false ? '' : resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (!outDir) return;
      const indexPath = resolve(outDir, 'index.html');
      const targetPath = resolve(outDir, '404.html');

      if (existsSync(indexPath)) {
        copyFileSync(indexPath, targetPath);
      }
    },
  };
};
