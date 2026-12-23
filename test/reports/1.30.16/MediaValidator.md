# MediaValidator v1

**Valid samples passed. Metadata checks can accept unusable media.** Version 1.30.16, 2026-12-23, `daf54b75`. See the [baseline](FunctionalAudit.md), [Node contract](../../../docs/v1/webTemplates/media/MediaValidator/v1/Node.md) and [browser contract](../../../docs/v1/webTemplates/media/MediaValidator/v1/Browser.md).

## Existing checks

The [manual CLI](../../libs/MediaValidator.mjs) is outside npm test. `npm run test:mediavalidator -- image <png>` failed to resolve file-type in this checkout. Running `node --import ./test/registerWebTemplatesResolver.mjs test/libs/MediaValidator.mjs image <png>` detected image/png and 3×2. This run exercised 2/3 Node functions. Add the resolver to the script and return a failing exit code on validation errors. The CLI currently logs errors, so exit status alone cannot establish success.

## Independent checks

- Both implementations of validateMagicNumbers with file-type accepted the PNG as image and rejected it as audio. The browser variant used a Blob under Node for this comparison.
- [Node](../../../src/v1/webTemplates/media/MediaValidator/v1/Node/index.mjs) and [Chromium](../../../src/v1/webTemplates/media/MediaValidator/v1/Browser/index.mjs) returned correct image dimensions and one-second WAV and WebM durations. Node used Sharp and music-metadata. Chromium used native decoders.
- **High impact for integrity checks.** Create a red 3×2 RGB PNG with Sharp, then pass `png.subarray(0,-20)` through both Node stages. The intact control decoded successfully. The shortened buffer still returned image/png and `error:null`, but `sharp(buffer).raw().toBuffer()` rejected. The implementation only reads metadata. Offer a full decode for integrity checks and narrow the guide's guarantees. A readable header alone cannot establish pixel integrity.
- **Invalid durations.** Inject `parseBuffer: () => ({format:{duration}})` into validateAudioVideo. All four values NaN, Infinity, 0 and -1 returned success without any stream evidence. Require a finite positive duration for finite files and explicitly define live-stream handling. The browser check excludes zero and NaN but has no finite guard. The invalid values were simulated parser outputs.

Untested cases include live playlists, large uploads, codec-specific corruption, stream-mode CLI behavior and browser resource retention. The browser image path does not explicitly close its bitmap. Measure repeated use before claiming a leak.
