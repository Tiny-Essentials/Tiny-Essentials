---
name: Typed EventEmitter (ICustomEventEmitter)
description: Use when adding, reviewing or debugging typed events in Tiny Essentials. Covers ICustomEventEmitter, ITypedEventEmitter, Node EventEmitter, TinyDebugger and TinyPluginCore subclasses, dynamic routes, generic payloads, autocomplete and strict consumer tests.
---

# Typed events in Tiny Essentials

Read [the shared definitions](../../../../src/v1/jsdoc/EventEmitter.mjs) before
changing an event contract. Both exports are **types only**. Use JSDoc
`@import` or inline `import(...)` in JavaScript and `import type` in TypeScript.
The public type entry point is `tiny-essentials/jsdoc/EventEmitter`.

## Choose the integration

| Existing runtime                     | Type to use                                                              | Reference                                                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Standalone emitter                   | `ICustomEventEmitter<Events>` on the instance                            | [Binary channels](../../../../src/v1/bin/BinEvents.mjs)                                                                                          |
| Direct subclass of Node EventEmitter | A typed constructor returning `ICustomEventEmitter<Events>`              | [Media loader](../../../../src/v1/libs/html/loader/TinyMediaLoader.mjs)                                                                          |
| Generic emitter                      | Forward the value type through the event map, constructor and `@extends` | [Map cache](../../../../src/v1/libs/storage/TinyMapCache.mjs)                                                                                    |
| Existing debugger or plugin base     | `ITypedEventEmitter<Events, typeof Base<Events>>`                        | [Media player](../../../../src/v1/libs/media/TinyMediaPlayer.mjs) and [service worker](../../../../src/v1/libs/sw/browser/TinyServiceWorker.mjs) |

Trace the actual `emit`, `super.emit`, listener and forwarding sites. Check event
names, payload order, optional arguments, overloads and the runtime constructor.
Preserve the existing transport. For example, [TinyWebWorkerEngine](../../../../src/v1/libs/worker/engine/TinyWebWorkerEngine.mjs)
uses `emit` to post messages and `super.emit` for local lifecycle events.

The JavaScript examples below are independent modules under `src/v1/libs/tools/`.
Adjust paths for the real file. Keep the runtime import appropriate to the target:
shared browser code uses `events`, while Node-only CLI code can use `node:events`.

## Define the event map

Each string or symbol key maps to a **listener function**. Its parameters are the
arguments after the event key in `emit`. Use `@typedef {Object}` with `@property`
for ordinary identifiers. Use computed literal keys for names containing punctuation.
Bare quoted keys in multiline JSDoc can leak comment asterisks into emitted
`.d.mts` declarations. See the [Socket.IO client](../../../../src/v1/webTemplates/socket.io/4.8/stream/Client.mjs).

```javascript
import { EventEmitter } from 'events';

/** @import { ICustomEventEmitter } from '../../jsdoc/EventEmitter.mjs' */

/**
 * @typedef {{
 *   ['download:start']: (url: string) => void,
 *   progress: (received: number, total?: number) => void,
 *   complete: () => void,
 * }} DownloadEvents
 */

/** @type {ICustomEventEmitter<DownloadEvents>} */
export const downloads = new EventEmitter();

downloads.on('progress', (received, total) => {
  console.log(received, total);
});
downloads.emit('progress', 42);
```

Choose the narrowest key set that fits the runtime.

- **Closed map:** list the events explicitly. Unknown event names should fail.
- **Dynamic channels:** use `Record<string, (payload: Payload) => void>` for
  arbitrary names sharing a signature. Use a template literal index for a prefix.
- **Known events plus arbitrary strings:** preserve the literal keys with
  `Builtins & Record<string & {}, (...args: any[]) => void>`. Plain `string`
  can erase completion suggestions. An open map intentionally accepts unknown
  names. Test invalid payloads on known keys.
- **Different signatures by route:** put the broad and specific indexes in the
  same object type. Intersecting two records can widen the routed callback to
  `any`. See [TinyIframeEvents](../../../../src/v1/libs/html/events/TinyIframeEvents.mjs).

```javascript
/**
 * @typedef {{
 *   [name: string]: (...args: any[]) => void,
 *   [route: `win:${string}`]: (payload: any, event: MessageEvent) => void,
 * }} WindowEvents
 */
```

## Type a direct subclass

Type the constructor before extending it. An `@implements` annotation alone
leaves the inherited Node method signatures in place. Keep any necessary cast
at the runtime constructor boundary. Preserve the actual constructor parameters
when the base takes arguments.

```javascript
import { EventEmitter } from 'events';

/**
 * @template T
 * @typedef {Object} StoreEvents
 * @property {(entry: {key: string, data: T}) => void} set
 * @property {() => void} clear
 */

/**
 * @template T
 * @typedef {import('../../jsdoc/EventEmitter.mjs').ICustomEventEmitter<StoreEvents<T>>} StoreEmitter
 */

/** @type {new <T>() => StoreEmitter<T>} */
const TypedEmitter = /** @type {any} */ (EventEmitter);

/**
 * @template T
 * @extends {TypedEmitter<T>}
 */
export class Store extends TypedEmitter {
  /**
   * @param {string} key
   * @param {T} data
   * @returns {boolean}
   */
  publish(key, data) {
    return this.emit('set', { key, data });
  }
}
```

For a fixed map use `new () => ICustomEventEmitter<DownloadEvents>` and
`class Downloader extends TypedEmitter`. For generic values, keep the same
type parameter through every layer. A constructor returning `StoreEmitter<any>`
silently loses the type of `entry.data`.

## Extend TinyDebugger or TinyPluginCore

Pass the same concrete map to the helper and to the generic base. Omitting
the inner type argument lets an inherited open overload accept a wrong payload
for a known subclass event.

```javascript
import TinyDebugger from './TinyDebugger.mjs';

/** @import { ITypedEventEmitter } from '../../jsdoc/EventEmitter.mjs' */

/**
 * @typedef {{
 *   ['track:change']: (index: number) => void,
 * }} PlayerEvents
 */

/** @type {ITypedEventEmitter<PlayerEvents, typeof TinyDebugger<PlayerEvents>>} */
const TypedDebugger = TinyDebugger;

/** Player with debugger and track events. */
export class Player extends TypedDebugger {
  /**
   * @param {number} index
   * @returns {boolean}
   */
  select(index) {
    return this.emit('track:change', index);
  }
}
```

For [TinyPluginCore](../../../../src/v1/libs/plugin/TinyPlugin.mjs), import the
named class and use `ITypedEventEmitter<EngineEvents, typeof TinyPluginCore<EngineEvents>>`.
For a non-generic base, use `typeof Base`. Keep the original class as the runtime
constructor and preserve its `super(...)` contract.

When maintaining the helpers themselves, preserve these invariants:

- `ITypedEventEmitter` keeps the static side via `Omit<T, 'prototype'>`, forwards
  `ConstructorParameters<T>` and intersects the emitter with `InstanceType<T>`.
  Applying `Omit` to the instance loses private-field identity. An unrestricted
  rest parameter on the constructor loses argument checking.
- [TinyDebugger](../../../../src/v1/libs/tools/TinyDebugger.mjs) keeps a built-in
  `emit` signature and passes the extra string keys into the open map.
  `TinyPluginCore` forwards its own `Extra` through `@extends`. Verify built-in,
  subclass and custom events whenever either base changes.

## Check the 12 typed methods

For `E` equal to the event map and `K extends keyof E`, the listener type is
`E[K]`. Remaining Node emitter methods retain their inherited signatures.

| Methods                                                                                        | Arguments                             | Declared result          |
| ---------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------ |
| `on`, `once`, `off`, `addListener`, `removeListener`, `prependListener`, `prependOnceListener` | `event: K, listener: E[K]`            | `ICustomEventEmitter<E>` |
| `removeAllListeners`                                                                           | `event?: K`                           | `ICustomEventEmitter<E>` |
| `emit`                                                                                         | `event: K, ...args: Parameters<E[K]>` | `boolean`                |
| `listeners`, `rawListeners`                                                                    | `event: K`                            | `E[K][]`                 |
| `listenerCount`                                                                                | `event: K, listener?: E[K]`           | `number`                 |

Emitter methods can be chained. Keep the original instance when calling
subclass-specific methods after registration. The helper's return type only
guarantees the emitter interface.

## Verify the published types

Follow the [consumer type test guide](../../../../test/AGENTS.md#consumer-type-tests).
Use [the main fixture](../../../../test/types/EventEmitter.mts) for Node and browser
consumers and [the worker fixture](../../../../test/types/worker/EventEmitter.mts)
for worker globals. Import from `dist/` and build first. Keep strict mode and
declaration checking enabled. Avoid leaking ambient types defined only in the
source project, such as the service worker's local `SyncEvent`.

1. Test valid calls on the real class, inferred callback arguments, constructor
   arguments and listener chaining. Include symbol keys and dynamic routes where relevant.
2. Put a reasoned `@ts-expect-error` immediately above each invalid call. Try
   a wrong argument on a known event, a wrong callback and a missing property
   on an inferred value. An unused directive can reveal a fallback overload or `any`.
3. Check the named keys in the fixture's `KnownListeners` or worker assertions.
   Inspect completions inside `on('')` and `emit('')` in source and a compiled
   consumer. Check inherited debugger events and subclass events. A transport
   override or a dynamic-only route needs its own signature test.
4. Format changed files and run the checks from the repository root.

```bash
npm run build
npm run test:types:events
npm run test:types
npm test
```

Inspect emitted declarations on failure. Fix the owning JSDoc and rebuild.
Never edit `dist/` by hand. See the [1.30.14 audit](../../../../test/reports/1.30.14/EventEmitter.md)
for reproductions of earlier declaration and autocomplete failures.
