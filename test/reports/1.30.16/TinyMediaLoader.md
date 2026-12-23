# HTML media loaders

**High priority. Default timing breaks ordinary loads and shared caching can suppress writes.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [baseline](FunctionalAudit.md), [loader guide](../../../docs/v1/libs/html/loader/TinyMediaLoader.md) and [fetch contract](../../../docs/v1/libs/html/loader/TinyFetchLoader.md).

`npm run test:mjs -- mediaLoader` passed 112/112 in the [suite](../../libs/TinyMediaLoader.mjs). Progress passed 26 checks, mirror 25 and fetch 61. Recorded functions were progress 15/15, mirror 18/22, fetch 11/13, base 53/105, cache 22/48, image 0/42, image probe 0/30, buffer reader 0/22 and ISO boxes 0/3. Beta loaders and media probe were absent.

## Independent results

- Instantiate TinyImageLoader, TinyAudioLoader and TinyVideoLoader with `{src, stream:false}` and await load. PNG, WAV and WebM all rejected with `Media load timed out after Infinityms.` With `timeout:0`, all three passed. Image dimensions were 3×2, audio lasted 1 s and video was 64×48 for 1 s. CommonJS TinyFetchLoader with a 30 ms delayed Response reproduced the issue. Node warned that Infinity became 1 ms. The [timer](../../../src/v1/libs/html/loader/TinyMediaLoader.mjs#L2004) should skip nonfinite delays. Zero is a temporary workaround that disables the deadline.
- Share one TinyMediaCache between two [fetch loaders](../../../src/v1/libs/html/loader/formats/TinyFetchLoader.mjs#L168) with identical URL, text response and POST bodies A then B. Have the transport echo each body and count calls. Expected two calls and A then B. Observed one call and A twice. Cache lookup precedes transport and uses the URL. Bypass caching and concurrent sharing for mutations by default. Test request variants separately.
- Set top-level `body:'fallback'` and use a transport that constructs `new Request(url,init)`. Both GET and HEAD received the body and failed construction despite documented omission. POST with `init.body:''` received fallback instead of the explicit empty string. Check method and property presence before applying defaults.

A separate TinyMediaProbe push with the whole WebM returned 64×48. WAV returned null for dimensions, consistent with audio-only input. Streaming, fragmented containers, animated images, range resume, concurrent mirror cancellation and cache eviction under pressure still need coverage.
