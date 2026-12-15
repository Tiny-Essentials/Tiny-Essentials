import TinyWebWorkerEngine, {
  type TinyWebWorkerEngineEvents,
} from '../../../dist/v1/libs/worker/engine/TinyWebWorkerEngine.mjs';
import TinyServiceWorkerEngine, {
  type TinyServiceWorkerEngineEvents,
  type SyncEventObj,
} from '../../../dist/v1/libs/sw/service/TinyServiceWorkerEngine.mjs';

declare const worker: TinyWebWorkerEngine;
declare const service: TinyServiceWorkerEngine;
worker.on('beforeMessage', (message) => {
  message.type.toUpperCase();
  // @ts-expect-error Message types are strings.
  message.type.toFixed();
});
worker.once('messageError', ({ data }) => data.event.data);
// The worker engine overrides emit to post messages to the main thread.
worker.emit('progress', { percent: 30 });
service.on('installError', ({ event, error }) => {
  event.waitUntil(Promise.resolve());
  error.message.toUpperCase();
  // @ts-expect-error The event is an ExtendableEvent.
  event.notAnEventProperty;
});
service.on('debug:log', (prefix, message) => prefix.concat(message));

declare const sync: SyncEventObj;
const lastChance: boolean = sync.event.lastChance;
sync.event.waitUntil(Promise.resolve());
// @ts-expect-error Install errors require an ExtendableEvent.
service.emit('installError', { event: 'invalid', error: new Error() });
// @ts-expect-error Worker message callbacks receive a MessageObj.
worker.once('afterMessage', (value: number) => {});

type KeysPresent<
  K,
  Names extends Extract<K, keyof TinyWebWorkerEngineEvents | keyof TinyServiceWorkerEngineEvents>,
> = Names;
type WorkerKeys = KeysPresent<Parameters<typeof worker.on>[0], keyof TinyWebWorkerEngineEvents>;
type ServiceKeys = KeysPresent<
  Parameters<typeof service.on>[0],
  keyof TinyServiceWorkerEngineEvents
>;
