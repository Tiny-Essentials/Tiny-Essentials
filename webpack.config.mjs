import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import webpack from 'webpack';
import NodePolyfillPlugin from 'node-polyfill-webpack-plugin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Add modules
const modules = [];
const addModule = (version, entry, library, isClass = false, extraOps = {}) => {
  const baseConfig = {
    entry,
    output: {
      path: path.resolve(__dirname, `dist/v${version}`),
      library,
      libraryTarget: 'window',
      libraryExport: isClass ? library : undefined,
    },
    optimization: {
      runtimeChunk: false,
      splitChunks: false,
    },
    plugins: [
      new NodePolyfillPlugin(),
      new webpack.ProvidePlugin({
        process: 'process/browser',
      }),
    ],
  };
  modules.push(
    // Non-minified version
    /** {
      ...baseConfig,
      mode: 'development',
      output: {
        ...baseConfig.output,
        filename: `${library}.js`,
      },
      optimization: {
        ...baseConfig.optimization,
        minimize: false,
      },
    }, */
    // Minified version
    {
      ...baseConfig,
      mode: 'production',
      output: {
        ...baseConfig.output,
        filename: `${library}.min.js`,
      },
      optimization: {
        ...baseConfig.optimization,
        minimize: true,
      },
      ...extraOps,
    },
  );
};

// Main
addModule(1, './src/v1/index.mjs', 'TinyEssentials');
addModule(1, './src/v1/basics/index.mjs', 'TinyBasicsEs');
addModule(1, './src/v1/regexp/index.mjs', 'TinyRegexEs');
addModule(
  1,
  './src/v1/libs/sw/service/build/TinyServiceWorkerEngine.mjs',
  'TinyServiceWorkerEngine',
  true,
);
addModule(
  1,
  './src/v1/libs/worker/engine/build/TinyWebWorkerEngine.mjs',
  'TinyWebWorkerEngine',
  true,
);
addModule(1, './src/v1/libs/sw/service/build/TinyPushPayload.mjs', 'TinyPushPayload', true);
addModule(1, './src/v1/libs/sw/service/build/TinyPushRouter.mjs', 'TinyPushRouter', true);
addModule(1, './src/v1/libs/storage/TinySetMapDatabase.mjs', 'TinySetMapPackage');
addModule(1, './src/v1/libs/math/TinyMamdaniInferenceSystem.mjs', 'TinyMaInSys');
addModule(1, './src/v1/libs/plugin/TinyPlugin.mjs', 'TinyPluginPackage');
addModule(1, './src/v1/build/TinyLevelUp.mjs', 'TinyLevelUp', true);
addModule(1, './src/v1/build/TinyPromiseQueue.mjs', 'TinyPromiseQueue', true);
addModule(1, './src/v1/build/ColorSafeStringify.mjs', 'ColorSafeStringify', true);
addModule(1, './src/v1/build/TinyRateLimiter.mjs', 'TinyRateLimiter', true);
addModule(1, './src/v1/build/TinyNotifyCenter.mjs', 'TinyNotifyCenter', true);
addModule(1, './src/v1/build/TinyToastNotify.mjs', 'TinyToastNotify', true);
addModule(1, './src/v1/build/TinyDragDropDetector.mjs', 'TinyDragDropDetector', true);
addModule(1, './src/v1/build/TinyUploadClicker.mjs', 'TinyUploadClicker', true);
addModule(1, './src/v1/build/TinyDomReadyManager.mjs', 'TinyDomReadyManager', true);
addModule(1, './src/v1/build/TinyDragger.mjs', 'TinyDragger', true);
addModule(1, './src/v1/build/TinyNotifications.mjs', 'TinyNotifications', true);
addModule(1, './src/v1/build/TinyHtml.mjs', 'TinyHtml', true);
addModule(1, './src/v1/build/TinyAfterScrollWatcher.mjs', 'TinyAfterScrollWatcher', true);
addModule(1, './src/v1/build/UltraRandomMsgGen.mjs', 'UltraRandomMsgGen', true);
addModule(1, './src/v1/build/TinySmartScroller.mjs', 'TinySmartScroller', true);
addModule(1, './src/v1/build/TinyTextRangeEditor.mjs', 'TinyTextRangeEditor', true);
addModule(1, './src/v1/build/TinyClipboard.mjs', 'TinyClipboard', true);
addModule(1, './src/v1/build/TinyColorConverter.mjs', 'TinyColorConverter', true);
addModule(1, './src/v1/build/TinyTimeout.mjs', 'TinyTimeout', true);
addModule(1, './src/v1/build/TinyLocalStorage.mjs', 'TinyLocalStorage', true);
addModule(1, './src/v1/build/TinyIframeEvents.mjs', 'TinyIframeEvents', true);
addModule(1, './src/v1/build/TinyNewWinEvents.mjs', 'TinyNewWinEvents', true);
addModule(1, './src/v1/build/TinyTextarea.mjs', 'TinyTextarea', true);
addModule(1, './src/v1/build/TinyGamepad.mjs', 'TinyGamepad', true);
addModule(1, './src/v1/build/TinyDayNightCycle.mjs', 'TinyDayNightCycle', true);
addModule(1, './src/v1/build/TinyAdvancedRaffle.mjs', 'TinyAdvancedRaffle', true);
addModule(1, './src/v1/build/TinyArrayPaginator.mjs', 'TinyArrayPaginator', true);
addModule(1, './src/v1/build/TinyInventory.mjs', 'TinyInventory', true);
addModule(1, './src/v1/build/TinyInventoryTrader.mjs', 'TinyInventoryTrader', true);
addModule(1, './src/v1/build/TinyCookieConsent.mjs', 'TinyCookieConsent', true);
addModule(1, './src/v1/build/TinyI18.mjs', 'TinyI18', true);
addModule(1, './src/v1/build/TinyNeedBar.mjs', 'TinyNeedBar', true);
addModule(1, './src/v1/build/TinySimpleDice.mjs', 'TinySimpleDice', true);
addModule(1, './src/v1/build/TinyElementObserver.mjs', 'TinyElementObserver', true);
addModule(1, './src/v1/build/TinyScrollbar.mjs', 'TinyScrollbar', true);
addModule(1, './src/v1/build/TinyLoadingScreen.mjs', 'TinyLoadingScreen', true);
addModule(1, './src/v1/build/TinyColorValidator.mjs', 'TinyColorValidator', true);
addModule(1, './src/v1/build/TinyAnalogClock.mjs', 'TinyAnalogClock', true);
addModule(1, './src/v1/build/TinyTextDiffer.mjs', 'TinyTextDiffer', true);
addModule(1, './src/v1/build/TinyProcessTextFilter.mjs', 'TinyProcessTextFilter', true);
addModule(1, './src/v1/build/HtmlEscape.mjs', 'HtmlEscape', true);
addModule(1, './src/v1/build/TinyArrayComparator.mjs', 'TinyArrayComparator', true);
addModule(1, './src/v1/build/TinyClassManager.mjs', 'TinyClassManager', true);
addModule(1, './src/v1/build/TinyRadioFm.mjs', 'TinyRadioFm', true);
addModule(1, './src/v1/build/TinyMediaPlayer.mjs', 'TinyMediaPlayer', true);
addModule(1, './src/v1/build/TinyDebugger.mjs', 'TinyDebugger', true);
addModule(1, './src/v1/build/TinyMapCache.mjs', 'TinyMapCache', true);
addModule(1, './src/v1/build/TinyRouter.mjs', 'TinyRouter', true);
addModule(1, './src/v1/build/TinyServiceWorker.mjs', 'TinyServiceWorker', true);
addModule(1, './src/v1/build/TinyWebWorker.mjs', 'TinyWebWorker', true);
addModule(1, './src/v1/build/TinyCloner.mjs', 'TinyCloner', true);
addModule(1, './src/v1/build/TinyHttpResponseRegistry.mjs', 'TinyHttpResponseRegistry', true);
addModule(1, './src/v1/build/TinyPasswordValidator.mjs', 'TinyPasswordValidator', true);
addModule(1, './src/v1/build/TinyTimeRemaining.mjs', 'TinyTimeRemaining', true);
addModule(1, './src/v1/build/TinyHtmlTagRegexBuilder.mjs', 'TinyHtmlTagRegexBuilder', true);
addModule(1, './src/v1/build/TinyUriParser.mjs', 'TinyUriParser', true);
addModule(1, './src/v1/build/TinyBrowserMonitor.mjs', 'TinyBrowserMonitor', true);
addModule(1, './src/v1/build/TinyThrottledApi.mjs', 'TinyThrottledApi', true);
addModule(1, './src/v1/build/TinyVersion.mjs', 'TinyVersion', true);
addModule(1, './src/v1/build/TinyOPFSFileSystem.mjs', 'TinyOPFSFileSystem', true);
addModule(1, './src/v1/build/TinyStorageBucketFileSystem.mjs', 'TinyStorageBucketFileSystem', true);
addModule(1, './src/v1/build/TinyNotificationAdapter.mjs', 'TinyNotificationAdapter', true);
addModule(1, './src/v1/build/TinyPushManager.mjs', 'TinyPushManager', true);
addModule(1, './src/v1/build/TinyFetchLoader.mjs', 'TinyFetchLoader', true);
addModule(1, './src/v1/build/TinyImageLoader.mjs', 'TinyImageLoader', true);
addModule(1, './src/v1/build/TinyMediaCache.mjs', 'TinyMediaCache', true);
addModule(1, './src/v1/build/TinyMediaLoader.mjs', 'TinyMediaLoader', true);
addModule(1, './src/v1/build/TinyUserActivationDetector.mjs', 'TinyUserActivationDetector', true);

/**
 * Recursively scans the source directory for LICENSE files and copies them to the dist directory.
 *
 * @param {string} srcDir - The base directory to scan (e.g., './src').
 * @param {string} distDir - The base directory for the destination (e.g., './dist').
 * @returns {Promise<void>}
 */
const syncLicenseFiles = async (srcDir, distDir) => {
  try {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = path.join(srcDir, entry.name);
      const distPath = path.join(distDir, entry.name);

      if (entry.isDirectory()) {
        // If it is a directory, descend into it (recursion)
        await syncLicenseFiles(srcPath, distPath);
      } else if (entry.isFile() && entry.name === 'LICENSE') {
        // If it is a file named LICENSE, ensure the destination directory exists and copy it
        await fs.mkdir(path.dirname(distPath), { recursive: true });
        await fs.copyFile(srcPath, distPath);
      }
    }
  } catch (error) {
    // If the source directory does not exist, ignore the error silently
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
};

// Executes the license synchronization
// Note: Since this is an ES module, execution occurs when the file is imported.
syncLicenseFiles(path.resolve(__dirname, './src'), path.resolve(__dirname, './dist'));

export default modules;
