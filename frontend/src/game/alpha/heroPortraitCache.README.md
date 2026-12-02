# Styled portrait cache

Hero cards subscribe to a local cache keyed by model, body color, finish, metallic amount and window tone. Successful bakes notify listeners. The finished-image cache keeps up to 48 entries. Snapshot/render rates do not schedule portrait bakes.

The Vehicle chooser and customization header only read finished images, falling back to factory WebPs. Paint edits update the live garage without starting an independent model decode or WebGL renderer for the small header. Opening Appearance → Portrait prepares the current look; the header and cards then receive the cached image too. Editing changes material parameters and the portrait key, not the size of the source vehicle model.

Components pass an AbortSignal while they need a portrait. Leaving the tab or changing its look releases that request. The serial queue skips an unused job before its model load starts; an already loading model is disposed when it finishes, before renderer and environment construction. A second consumer of the same image keeps the shared job alive. The loader's in-flight network/decode work is not itself aborted. Successful images remain reusable, and cancelled or failed requests can retry.

Factory cards stay static. The explicit portrait still renders the same full vehicle at 320 × 216 with the existing paint and lighting recipe. This avoids hidden duplicate work while editing; it does not establish a faster full-model decode or a measured GPU frame-time improvement.

[Implementation](heroPortraitCache.ts) · [All store update rates](../../store/README.md)
