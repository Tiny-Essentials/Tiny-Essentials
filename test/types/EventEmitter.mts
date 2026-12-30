import type TinyScrollbar from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
import type { TinyScrollbarEvents } from '../../dist/v1/libs/html/scroll/TinyScrollbar.mjs';
// Compile-only consumer of the public declarations. No DOM or socket instances are created.
import type { ICustomEventEmitter, ITypedEventEmitter } from '../../dist/v1/jsdoc/EventEmitter.mjs';
import TinyDebugger, { type DebuggerBuiltins } from '../../dist/v1/libs/tools/TinyDebugger.mjs';
import { binEvents } from '../../dist/v1/bin/BinEvents.mjs';
import type TinyIframeEvents from '../../dist/v1/libs/html/events/TinyIframeEvents.mjs';
import type TinyNewWinEvents from '../../dist/v1/libs/html/events/TinyNewWinEvents.mjs';
import TinyMediaLoader, {
  type MediaLoaderEvents,
} from '../../dist/v1/libs/html/loader/TinyMediaLoader.mjs';
import TinySmartScroller, {
  type TinySmartScrollerEvents,
} from '../../dist/v1/libs/html/scroll/TinySmartScroller.mjs';
import TinyAdvancedRaffle, {
  type TinyAdvancedRaffleEvents,
} from '../../dist/v1/libs/math/TinyAdvancedRaffle.mjs';
import TinyMediaPlayer, {
  type TinyMediaPlayerEvents,
} from '../../dist/v1/libs/media/TinyMediaPlayer.mjs';
import type {
  BaseMediaAdapter,
  BaseMediaAdapterEvents,
} from '../../dist/v1/libs/media/TinyMediaPlayer/index.mjs';
import TinyRadioFm, { type TinyRadioFmEvents } from '../../dist/v1/libs/media/TinyRadioFm.mjs';
import TinyLocalStorage, {
  type TinyLocalStorageEvents,
} from '../../dist/v1/libs/storage/TinyLocalStorage.mjs';
import TinyMapCache, { type TinyMapCacheEvents } from '../../dist/v1/libs/storage/TinyMapCache.mjs';
import TinyServiceWorker, {
  type TinyServiceWorkerEvents,
} from '../../dist/v1/libs/sw/browser/TinyServiceWorker.mjs';
import TinyBrowserMonitor, {
  type TinyBrowserMonitorEvents,
} from '../../dist/v1/libs/tools/TinyBrowserMonitor.mjs';
import TinyThrottledApi, {
  type TinyThrottledApiEvents,
} from '../../dist/v1/libs/utils/TinyThrottledApi.mjs';
import TinyWebWorker, {
  type TinyWebWorkerEvents,
} from '../../dist/v1/libs/worker/browser/TinyWebWorker.mjs';
import TinySocketStreamClient, {
  type TinySocketStreamClientEvents,
} from '../../dist/v1/webTemplates/socket.io/4.8/stream/Client.mjs';

// Verify that each class retains every named listener in its emitted on() signature.
// Extract excludes the broad string fallback, which would otherwise hide lost literals.
type MissingNames<Emitter extends { on: (...args: any[]) => unknown }, Names> = Exclude<
  Names,
  Extract<Parameters<Emitter['on']>[0], Names>
>;
type AllPresent<T extends never> = T;

declare const done: unique symbol;
type Events = { progress: (value: number, label?: string) => void; [done]: () => void };
declare const events: ICustomEventEmitter<Events>;
const listener: Events['progress'] = (value, label) => label?.concat(value.toFixed());
events
  .on('progress', listener)
  .once(done, () => {})
  .off('progress', listener)
  .addListener('progress', listener)
  .removeListener('progress', listener)
  .prependListener('progress', listener)
  .prependOnceListener('progress', listener)
  .removeAllListeners(done)
  .removeAllListeners();
const emitted: boolean = events.emit('progress', 1, 'step');
events.emit(done);
const count: number = events.listenerCount('progress', listener);
events.listenerCount(done);
events.listeners('progress')[0](1);
events.rawListeners('progress')[0](2);
events.setMaxListeners(10);
// @ts-expect-error A closed event map rejects other keys.
events.on('unknown', listener);
// @ts-expect-error The progress payload is required.
events.emit('progress');
// @ts-expect-error The symbol event has no payload.
events.emit(done, 1);
// @ts-expect-error Listener arguments must agree with the map.
events.once('progress', (value: string) => value);
// @ts-expect-error Returned listeners retain their payload types.
events.rawListeners('progress')[0]('wrong');

declare class Base {
  private brand: string;
  static readonly kind: 'base';
  constructor(id: number);
}
declare const Typed: ITypedEventEmitter<Events, typeof Base>;
const base: Base = new Typed(42);
const kind: 'base' = Typed.kind;
new Typed(1).on('progress', listener);
// @ts-expect-error The projected constructor still requires a number.
new Typed('wrong');
// @ts-expect-error Constructor projection preserves event arguments.
new Typed(1).emit('progress', false);

binEvents.edit.on('start', (ctx) => ctx.operation.toUpperCase());
// @ts-expect-error Invocation is required.
binEvents.edit.emit('start');
declare const iframe: TinyIframeEvents;
declare const popup: TinyNewWinEvents;
iframe.on('win:ready', (_, event) => {
  event.origin.toUpperCase();
  // @ts-expect-error Routed messages have a MessageEvent.
  event.missing;
});
iframe.emit('ready');
// @ts-expect-error A routed message has a distinct signature from the ready event.
iframe.emit('win:ready', 42);
popup.on('win:ready', (_, event) => event.origin.toUpperCase());
popup.emit('WINDOW_REF_CLOSED');
// @ts-expect-error Routed messages require a MessageEvent.
popup.emit('win:ready', {});

declare const loader: TinyMediaLoader<HTMLImageElement>;
declare const scroller: TinySmartScroller<HTMLElement>;
declare const raffle: TinyAdvancedRaffle;
loader.on('loadstart', ({ src }) => src.toUpperCase());
// @ts-expect-error Missing source URL.
loader.emit('loadstart', {});
scroller.once('onAutoScroll', () => {});
// @ts-expect-error A scroll boundary requires data.
scroller.emit('onScrollBoundary');
raffle.on('itemRemoved', (id) => id.toUpperCase());
// @ts-expect-error Item ids are strings.
raffle.emit('itemRemoved', 42);

const configured: TinyDebugger = new TinyDebugger({
  logger: console,
  id: 'APP',
  debugMode: true,
  logConfigChanges: true,
});
// @ts-expect-error Configuration logging is a boolean option.
new TinyDebugger({ logger: console, id: 'APP', debugMode: true, logConfigChanges: 'yes' });

declare const debug: TinyDebugger;
debug.on('debug:log', (prefix, message) => prefix.concat(message));
declare const player: TinyMediaPlayer;
declare const adapter: BaseMediaAdapter;
declare const radio: TinyRadioFm;
player.on('trackChange', (index) => {
  index.toFixed();
  // @ts-expect-error Track indices are numbers.
  index.toUpperCase();
});
player.on('debug:log', (listenerPrefix) => listenerPrefix.toUpperCase());
player.emit('extension:custom', 42);
// @ts-expect-error Known debug events retain their types on the subclass.
player.emit('setUseLogColors', 1);
adapter.emit('volumeChange', 0.5);
// @ts-expect-error A volume is numeric.
adapter.emit('volumeChange', 'loud');
radio.on('seedChanged', ({ seed }) => seed.toFixed());
// @ts-expect-error Radio events require a numeric seed.
radio.emit('seedChanged', { seed: 'a' });

declare const storage: TinyLocalStorage;
declare const cache: TinyMapCache<{ id: number }>;
storage.emit('setDate', 'today', new Date());
// @ts-expect-error Date values are not timestamps.
storage.emit('setDate', 'today', 123);
cache.on('set', ({ data }) => {
  data.id.toFixed();
  // @ts-expect-error The cache value must retain its generic type.
  data.missing;
});
// @ts-expect-error The data field follows the cache type.
cache.emit('set', { key: 'a', data: { id: 'x' } });

declare const monitor: TinyBrowserMonitor;
declare const api: TinyThrottledApi<() => Promise<number>>;
monitor.on('FPS', (metrics) => metrics.fps.toFixed());
// @ts-expect-error Frame metrics include a timestamp.
monitor.emit('FPS', { fps: 60 });
api.once('ExecTask', (id) => id.toUpperCase());
// @ts-expect-error Task ids are strings.
api.emit('TaskEnded', 1);

declare const service: TinyServiceWorker<string, URL>;
declare const worker: TinyWebWorker;
declare const socket: InstanceType<typeof TinySocketStreamClient>;
service.on('sw:DisplayModeChanged', ({ displayMode }) => {
  const mode: 'twa' | 'standalone' | 'browser' = displayMode;
  // @ts-expect-error Display modes cannot be numbers.
  displayMode.toFixed();
});
service.pushEvents.on('custom', (payload) => payload.data.notificationShown);
// @ts-expect-error A push event requires its payload.
service.pushEvents.emit('custom');
worker.on('ww:Error', ({ error }) => {
  error.message.toUpperCase();
  // @ts-expect-error Worker error payloads have an ErrorEvent.
  error.notAField;
});
socket.on('stream:error', ({ code }) => {
  const mismatch: typeof code = 'hash-mismatch';
  // @ts-expect-error Unknown error codes must remain invalid.
  const invalid: typeof code = 'unchecked';
});
socket.on('stream:start', (payload) => {
  payload.total.toFixed();
  // @ts-expect-error The stream id is a string.
  payload.id.toFixed();
});
// @ts-expect-error A debug fallback must not erase the event contract.
player.emit('trackChange', 'wrong');
// @ts-expect-error Wrong callback signature on a subclass.
worker.on('ww:Error', (error: number) => {});

// @ts-expect-error Service worker events require known permission strings.
service.emit('sw:NotificationPermissionChanged', { permission: 'invalid' });
// @ts-expect-error A transfer start requires metadata.
socket.emit('stream:start');

declare const scrollbar: TinyScrollbar;
type KnownListeners = AllPresent<
  | MissingNames<typeof binEvents.edit, 'start' | 'progress' | 'complete' | 'failure'>
  | MissingNames<typeof popup, 'WINDOW_REF_CLOSED'>
  | MissingNames<typeof scrollbar, keyof TinyScrollbarEvents>
  | MissingNames<typeof loader, keyof MediaLoaderEvents>
  | MissingNames<typeof scroller, keyof TinySmartScrollerEvents>
  | MissingNames<typeof raffle, keyof TinyAdvancedRaffleEvents>
  | MissingNames<typeof player, keyof TinyMediaPlayerEvents>
  | MissingNames<typeof adapter, keyof BaseMediaAdapterEvents>
  | MissingNames<typeof radio, keyof TinyRadioFmEvents>
  | MissingNames<typeof storage, keyof TinyLocalStorageEvents>
  | MissingNames<typeof cache, keyof TinyMapCacheEvents<number>>
  | MissingNames<typeof monitor, keyof TinyBrowserMonitorEvents>
  | MissingNames<typeof api, keyof TinyThrottledApiEvents>
  | MissingNames<typeof service, keyof TinyServiceWorkerEvents>
  | MissingNames<typeof worker, keyof TinyWebWorkerEvents>
  | MissingNames<typeof socket, keyof TinySocketStreamClientEvents>
  | MissingNames<typeof debug, keyof DebuggerBuiltins>
>;
