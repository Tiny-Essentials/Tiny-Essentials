import { execSync } from 'child_process';
import { mkdirSync, cpSync, rmSync, existsSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { removeNodeModules } from './build/cleanNodeModules.mjs';
import { buildLlmDocs } from './build/llms.mjs';

/**
 * @typedef {Object} BuildConfiguration
 * @property {string} workerTsConfig - Path to the Web Worker TypeScript configuration file.
 * @property {string} swTsConfig - Path to the Service Worker TypeScript configuration file.
 * @property {string} mainTsConfig - Path to the main TypeScript configuration file.
 * @property {string} binTsConfig - Path to the CLI binaries TypeScript configuration file.
 * @property {string} cssSassCommand - The command to execute the Sass compilation script.
 * @property {string} cssScssCommand - The command to execute the Scss compilation script.
 * @property {string} rollupCommand - The command to run Rollup.
 * @property {string} webpackMode - The mode for Webpack execution.
 * @property {string} swSourceDir - The absolute path of the source Service Worker directory.
 * @property {string} swTargetDir - The absolute path of the target Service Worker directory.
 * @property {string} workerSourceDir - The absolute path of the source Web Worker directory.
 * @property {string} workerTargetDir - The absolute path of the target Web Worker directory.
 * @property {string} swTempDir - The absolute path of the temporary Service Worker directory to be cleaned.
 * @property {string} workerTempDir - The absolute path of the temporary Web Worker directory to be cleaned.
 * @property {string} distDir - The absolute path of the build output directory.
 */

/**
 * Manages the build process for the project, including compilation, bundling, and asset management.
 */
class BuildManager {
  /** @type {BuildConfiguration} */
  #config;

  // ANSI Color Codes for terminal output
  #colors = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    red: '\x1b[31m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
  };

  /**
   * @param {BuildConfiguration} config - The configuration object for the build process.
   * @throws {TypeError} If the configuration object is invalid or missing required properties.
   */
  constructor(config) {
    this.#validateConfig(config);
    this.#config = config;
  }

  /**
   * Validates the configuration object at runtime.
   * @param {BuildConfiguration} config
   * @throws {TypeError}
   */
  #validateConfig(config) {
    const requiredKeys = [
      'swTsConfig',
      'workerTsConfig',
      'mainTsConfig',
      'binTsConfig',
      'cssSassCommand',
      'cssScssCommand',
      'rollupCommand',
      'webpackMode',
      'workerSourceDir',
      'swSourceDir',
      'workerTargetDir',
      'swTargetDir',
      'swTempDir',
      'workerTempDir',
      'distDir',
    ];

    for (const key of requiredKeys) {
      if (typeof config[key] !== 'string') {
        throw new TypeError(`Configuration Error: The property "${key}" must be a string.`);
      }
    }
  }

  /**
   * Logs messages to the console with specific formatting and colors.
   * @param {string} message - The message to display.
   * @param {'info' | 'success' | 'warn' | 'error' | 'bright'} level - The severity level of the log.
   */
  #log(message, level = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    let color = this.#colors.reset;
    let prefix = '[INFO]';

    switch (level) {
      case 'success':
        color = this.#colors.green;
        prefix = '[SUCCESS]';
        break;
      case 'warn':
        color = this.#colors.yellow;
        prefix = '[WARNING]';
        break;
      case 'error':
        color = this.#colors.red;
        prefix = '[ERROR]';
        break;
      case 'bright':
        color = this.#colors.bright;
        prefix = '[START]';
        break;
      case 'info':
        color = this.#colors.cyan;
        prefix = '[INFO]';
        break;
    }

    console.log(
      `${color}${this.#colors.bright}${timestamp} ${prefix}${this.#colors.reset} ${message}${this.#colors.reset}`,
    );
  }

  /**
   * Executes a shell command synchronously.
   * @param {string} command - The shell command to execute.
   */
  #runCommand(command) {
    this.#log(`Executing: ${command}`, 'info');
    try {
      execSync(command, { stdio: 'inherit' });
    } catch (error) {
      throw new Error(`Command failed: ${command}`);
    }
  }

  /**
   * Handles the compilation of CSS styles (Sass and Scss).
   */
  #compileStyles() {
    this.#log('Starting CSS compilation phase...', 'info');
    this.#runCommand(this.#config.cssSassCommand);
    this.#runCommand(this.#config.cssScssCommand);
  }

  /**
   * Handles the copying and cleaning of PWA assets.
   */
  #managePwaAssets() {
    const sw = {
      source: this.#config.swSourceDir,
      target: this.#config.swTargetDir,
      temp: this.#config.swTempDir,
      type: 'Service Worker',
    };
    const worker = {
      source: this.#config.workerSourceDir,
      target: this.#config.workerTargetDir,
      temp: this.#config.workerTempDir,
      type: 'Web Worker',
    };

    /** @type {Record<string, { source: string; target: string; type: string; temp: string; }>} */
    const data = { sw, worker };

    for (const name in data) {
      const { source, target, type, temp } = data[name];
      if (existsSync(source)) {
        this.#log(`Copying ${type} assets from "${source}" to "${target}"...`, 'info');
        mkdirSync(target, { recursive: true });
        cpSync(source, target, { recursive: true });
        rmSync(temp, { recursive: true, force: true });
        this.#log(`${type} assets copied and temporary files cleaned successfully!`, 'success');
      } else {
        this.#log(`Source directory not found: ${source}`, 'warn');
      }
    }
  }

  /**
   * Generates the LLM/agent documentation layer (`llms.txt`, `api.json`, ...).
   */
  #buildLlmDocs() {
    this.#log('Generating the LLM documentation layer...', 'info');
    const result = buildLlmDocs({ root: process.cwd(), out: this.#config.distDir });
    this.#log(
      `${result.entrypoints} entrypoints and ${result.docs} docs indexed (${result.files.join(', ')}).`,
      'success',
    );
  }

  /**
   * Removes every `node_modules` folder that ended up inside the build output.
   * They are copied from the web templates and must never be published.
   */
  #cleanNodeModules() {
    const removed = removeNodeModules(this.#config.distDir, {
      onRemove: (folder) => this.#log(`Removed ${folder}`, 'info'),
    });

    if (removed.length === 0) {
      this.#log('No node_modules folder found in the build output.', 'info');
      return;
    }

    this.#log(`${removed.length} node_modules folder(s) removed from the build output.`, 'success');
  }

  /**
   * Orchestrates the entire build pipeline.
   */
  execute() {
    try {
      this.#log('Starting the build process...', 'bright');

      // Never ship artifacts left by a previous build of a renamed or removed module.
      if (this.#config.distDir !== fileURLToPath(new URL('./dist', import.meta.url))) {
        throw new Error('Run the build from the repository root.');
      }
      rmSync(this.#config.distDir, { recursive: true, force: true });

      // 1. Compile PWA Service Worker
      this.#runCommand(`npx tsc -p ${this.#config.swTsConfig}`);
      this.#runCommand(`npx tsc -p ${this.#config.workerTsConfig}`);

      // 2. Compile Main TypeScript files
      this.#runCommand(`npx tsc -p ${this.#config.mainTsConfig}`);

      // 2.1 Compile the CLI binaries (they are excluded from the main config)
      this.#runCommand(`npx tsc -p ${this.#config.binTsConfig}`);

      // 3. Compile CSS Styles (Sass/Scss)
      this.#compileStyles();

      // 4. Bundling
      this.#runCommand(this.#config.rollupCommand);
      this.#runCommand(`npx webpack --mode ${this.#config.webpackMode}`);

      // 5. Asset Management
      this.#managePwaAssets();
      const unicodeLicense = 'v1/regexp/_/Unicode-LICENSE.txt';
      cpSync(resolve('src', unicodeLicense), resolve(this.#config.distDir, unicodeLicense));

      // 6. Remove the node_modules folders copied from the web templates
      this.#cleanNodeModules();

      // 7. LLM/agent documentation (llms.txt, api.json, AGENTS.md, ...)
      this.#buildLlmDocs();

      this.#log('Build process completed successfully!', 'success');
    } catch (error) {
      this.#log(`Build failed: ${error.message}`, 'error');
      process.exit(1);
    }
  }
}

// --- Execution Block ---

const buildConfig = {
  swTsConfig: resolve('src/v1/libs/sw/service/tsconfig.json'),
  workerTsConfig: resolve('src/v1/libs/worker/engine/tsconfig.json'),
  mainTsConfig: resolve('tsconfig.json'),
  binTsConfig: resolve('src/v1/bin/tsconfig.json'),
  cssSassCommand: 'node build/sass.mjs',
  cssScssCommand: 'node build/scss.mjs',
  rollupCommand: 'npx rollup -c',
  webpackMode: 'production',
  workerSourceDir: resolve('dist-worker/src/v1/libs/worker/engine'),
  workerTargetDir: resolve('dist/v1/libs/worker/engine'),
  swSourceDir: resolve('dist-sw/src/v1/libs/sw/service'),
  swTargetDir: resolve('dist/v1/libs/sw/service'),
  swTempDir: resolve('dist-sw'),
  workerTempDir: resolve('dist-worker'),
  distDir: resolve('dist'),
};

const builder = new BuildManager(buildConfig);
builder.execute();
