// Pin the environment before any module under test is imported. Several
// components format dates and numbers, so an unpinned TZ/locale makes the
// suite pass locally and fail on CI (or the other way around).
//
// The assignment has to live in its own module: ES imports are hoisted, so
// writing `process.env.TZ = ...` here would run *after* every import below.
import './pinEnv.mjs';

import TinyPkgExportValidator from '../src/v1/libs/tools/TinyPkgExportValidator.mjs';

import testFolderManager from './fileManager/index.mjs';
import testColorSafeStringify from './libs/ColorSafeStringify.mjs';
import testLevelUp from './libs/TinyLevelUp.mjs';
import executeTinyPromiseQueue from './libs/TinyPromiseQueue.mjs';
import testRateLimit from './libs/TinyRateLimiter.mjs';
import executeObjType from './libs/objType.mjs';
import testI18 from './libs/TinyI18.mjs';
import testTinySiteMap from './libs/TinySiteMap.mjs';
import testTinyTimeRemaining from './libs/TinyTimeRemaining.mjs';
import testTinyPasswordValidator from './libs/TinyPasswordValidator.mjs';
import executeCrypto from './libs/crypto.mjs';
import testArray from './libs/TinyArray.mjs';
import testColor from './libs/TinyColor.mjs';
import testMath from './libs/TinyMath.mjs';
import testSimpleMath from './libs/TinySimpleMath.mjs';
import testGame from './libs/TinyGame.mjs';
import testTextTools from './libs/TinyTextTools.mjs';
import testStorage from './libs/TinyStorage.mjs';
import testPlugin from './libs/TinyPlugin.mjs';
import testUtils from './libs/TinyUtils.mjs';
import testInventory from './libs/TinyInventory.mjs';
import testMedia from './libs/TinyMedia.mjs';
import testRouter from './libs/TinyRouter.mjs';
import testIPFSHasher from './libs/TinyIPFSHasher.mjs';
import testBrowserMonitor from './libs/TinyBrowserMonitor.mjs';
import testEmoji from './libs/Emoji.mjs';
import testProcessTextFilter from './libs/TinyProcessTextFilter.mjs';
import testTextRangeEditor from './libs/TinyTextRangeEditor.mjs';
import testClipboard from './libs/TinyClipboard.mjs';
import testGamepad from './libs/TinyGamepad.mjs';
import testProcessSolidFilters from './libs/ProcessSolidFilters.mjs';
import testAfterScrollWatcher from './libs/TinyAfterScrollWatcher.mjs';
import testLoadingScreen from './libs/TinyLoadingScreen.mjs';
import testCookieConsent from './libs/TinyCookieConsent.mjs';
import testAnalogClock from './libs/TinyAnalogClock.mjs';
import testNotify from './libs/TinyNotify.mjs';
import testDragger from './libs/TinyDragger.mjs';
import testSmartScroller from './libs/TinySmartScroller.mjs';
import testScrollbar from './libs/TinyScrollbar.mjs';
import testEvents from './libs/TinyEvents.mjs';
import testTinyHtml from './libs/TinyHtml.mjs';
import testFs from './libs/fs.mjs';
import testNotificationAdapter from './libs/TinyNotificationAdapter.mjs';
import testPushPayload from './libs/TinyPushPayload.mjs';
import testPushRouter from './libs/TinyPushRouter.mjs';
import testVitePlugins from './libs/VitePlugins.mjs';
import testMediaValidation from './libs/MediaValidation.mjs';
import testMediaLoader from './libs/TinyMediaLoader.mjs';
import testMediaBinary from './libs/TinyMediaBinary.mjs';
import testMediaCache from './libs/TinyMediaCache.mjs';
import testYoutube from './libs/youtube.mjs';
import testBasicsArray from './libs/TinyBasicsArray.mjs';
import testBasicsBrowser from './libs/TinyBasicsBrowser.mjs';
import testBasicsClock from './libs/TinyBasicsClock.mjs';
import testBasicsData from './libs/TinyBasicsData.mjs';
import testBasicsHtml from './libs/TinyBasicsHtml.mjs';
import testBasicsMediaContent from './libs/TinyBasicsMediaContent.mjs';
import testBasicsPromise from './libs/TinyBasicsPromise.mjs';
import testBasicsText from './libs/TinyBasicsText.mjs';
import testUserActivation from './libs/TinyUserActivationDetector.mjs';
import testTinySocketStream from './libs/TinySocketStream.mjs';
import testLlmDocs from './libs/LlmDocs.mjs';
import testBinFilters from './libs/BinFilters.mjs';
import testCheckExports from './libs/CheckExports.mjs';
import testSyncExports from './libs/SyncExports.mjs';
import testTinyDebugger from './libs/TinyDebugger.mjs';
import testBinApis from './libs/BinApis.mjs';
import testBinEvents from './libs/BinEvents.mjs';
import testJsdocManager from './libs/JsdocManager.mjs';
import testTraceUsage from './libs/TraceUsage.mjs';
import testBrowse from './libs/Browse.mjs';
import testTinyCoder from './libs/TinyCoder.mjs';
import testVerifyHash from './libs/VerifyHash.mjs';
import testEdit from './libs/Edit.mjs';

const suites = {
  fileManager: testFolderManager,
  objType: executeObjType,
  promiseQueue: executeTinyPromiseQueue,
  colorStringify: testColorSafeStringify,
  rateLimit: testRateLimit,
  levelUp: testLevelUp,
  sitemap: testTinySiteMap,
  crypto: executeCrypto,
  i18: testI18,
  timeRemaining: testTinyTimeRemaining,
  pwValidator: testTinyPasswordValidator,
  array: testArray,
  color: testColor,
  math: testMath,
  simpleMath: testSimpleMath,
  game: testGame,
  textTools: testTextTools,
  storage: testStorage,
  plugin: testPlugin,
  utils: testUtils,
  inventory: testInventory,
  media: testMedia,
  router: testRouter,
  ipfsHasher: testIPFSHasher,
  browserMonitor: testBrowserMonitor,
  emoji: testEmoji,
  processTextFilter: testProcessTextFilter,
  textRangeEditor: testTextRangeEditor,
  clipboard: testClipboard,
  gamepad: testGamepad,
  processSolidFilters: testProcessSolidFilters,
  afterScrollWatcher: testAfterScrollWatcher,
  loadingScreen: testLoadingScreen,
  cookieConsent: testCookieConsent,
  analogClock: testAnalogClock,
  notify: testNotify,
  dragger: testDragger,
  smartScroller: testSmartScroller,
  scrollbar: testScrollbar,
  events: testEvents,
  html: testTinyHtml,
  fs: testFs,
  notificationAdapter: testNotificationAdapter,
  pushPayload: testPushPayload,
  pushRouter: testPushRouter,
  mediaLoader: testMediaLoader,
  mediaValidation: testMediaValidation,
  vitePlugins: testVitePlugins,
  mediaBinary: testMediaBinary,
  mediaCache: testMediaCache,
  youtube: testYoutube,
  basicsArray: testBasicsArray,
  basicsBrowser: testBasicsBrowser,
  basicsClock: testBasicsClock,
  basicsData: testBasicsData,
  basicsHtml: testBasicsHtml,
  basicsMediaContent: testBasicsMediaContent,
  basicsPromise: testBasicsPromise,
  basicsText: testBasicsText,
  userActivation: testUserActivation,
  socketStream: testTinySocketStream,
  llmDocs: testLlmDocs,
  checkExports: testCheckExports,
  syncExports: testSyncExports,
  binFilters: testBinFilters,
  tinyDebugger: testTinyDebugger,
  binApis: testBinApis,
  binEvents: testBinEvents,
  jsdocManager: testJsdocManager,
  traceUsage: testTraceUsage,
  browse: testBrowse,
  tinyCoder: testTinyCoder,
  verifyHash: testVerifyHash,
  edit: testEdit,
};

new TinyPkgExportValidator('../package.json', '../')
  .execCommandTester(suites, process.argv, {
    // Keep going after a failing suite so a single run reports every broken
    // suite, then fail once at the end with the full list.
    continueOnError: true,
    onError: (error, name) => {
      console.error(`\n[FAILED] ${name}`);
      console.error(error);
    },
  })
  .catch((err) => {
    console.error('TEST RUNNER ERROR:', err);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode || 0));
