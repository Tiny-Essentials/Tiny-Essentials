// Compile only. Check the emitted root and the event maps it references.
import { searchEmojis, compileGlob, type EmojiRecord } from '../../dist/v1/index.mjs';
import type { TinyDebuggerEvents } from '../../dist/v1/libs/tools/TinyDebugger.mjs';
import type { TinyServiceWorkerEvents } from '../../dist/v1/libs/sw/browser/TinyServiceWorker.mjs';
import type { TinyWebWorkerEvents } from '../../dist/v1/libs/worker/browser/TinyWebWorker.mjs';
const results: EmojiRecord[] = searchEmojis({ name: 'Brazil' }).items;
compileGlob('*.mjs');
declare const debug: TinyDebuggerEvents;
declare const sw: TinyServiceWorkerEvents;
declare const ww: TinyWebWorkerEvents;
debug['debug:log']('prefix', 'message');
sw['sw:DisplayModeChanged']({ displayMode: 'browser' });
ww['ww:Started']();
// @ts-expect-error Debug log messages must be strings.
debug['debug:log']('prefix', 123);
// @ts-expect-error Unknown display mode.
sw['sw:DisplayModeChanged']({ displayMode: 'unknown' });
// @ts-expect-error The worker error must be an ErrorEvent.
ww['ww:Error']({ error: 123 });
