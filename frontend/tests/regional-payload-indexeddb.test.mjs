import assert from "node:assert/strict";
import test from "node:test";
import { build } from "vite";
import { checkWeatherGl, webGL } from "./helpers/weatherGl.mjs";

// This runs the production cache against Chromium's real IndexedDB. It checks
// storage/transaction behavior, separately from GPU or physical-device timing.
test("native IndexedDB keeps one persistent LRU byte/count budget across cache owners", webGL, async () => {
  const entry = "virtual:regional-cache-check";
  const source = `
    import { createRegionalPayloadCache } from "/src/world/regionalPayloadCache.ts";
    globalThis.__regionalCacheCheck = async () => {
      const options = { name: "regional-native-cache-test", maxEntries: 2, maxBytes: 8, timeoutMs: 2000 };
      const first = createRegionalPayloadCache(options), second = createRegionalPayloadCache(options);
      const key = letter => "v1:" + letter.repeat(64), bytes = value => new Uint8Array([value, value, value, value]).buffer;
      const data = value => value && [...new Uint8Array(value)];
      await Promise.all([first.write(key("a"), bytes(1)), second.write(key("b"), bytes(2))]);
      const touched = data(await first.read(key("a")));
      await second.write(key("c"), bytes(3));
      const evicted = await first.read(key("b")) === undefined;
      const reopened = createRegionalPayloadCache(options);
      const persisted = data(await reopened.read(key("a")));
      await reopened.write(key("d"), new Uint8Array(9).buffer);
      const oversized = await first.read(key("d")) === undefined;
      const stored = await new Promise((resolve, reject) => {
        const request = indexedDB.open(options.name, 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result, tx = db.transaction("payloads", "readonly");
          const index = tx.objectStore("payloads").get("__index"), keys = tx.objectStore("payloads").getAllKeys();
          tx.oncomplete = () => { db.close(); resolve({ index: index.result, keys: keys.result }); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
      const cancel = new AbortController(); cancel.abort();
      await first.write(key("e"), bytes(5), cancel.signal);
      const cancelled = await second.read(key("e")) === undefined;
      await second.remove(key("a"));
      const removed = await reopened.read(key("a")) === undefined;
      return { touched, evicted, persisted, oversized, cancelled, removed, count: stored.index.length,
        bytes: stored.index.reduce((sum, item) => sum + item.size, 0), rawKeys: stored.keys.length };
    };
  `;
  const result = await build({ configFile: false, logLevel: "error",
    plugins: [{ name: "regional-cache-check", resolveId: id => id === entry ? "\0" + entry : undefined,
      load: id => id === "\0" + entry ? source : undefined }],
    build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } },
  });
  const output = Array.isArray(result) ? result[0].output : result.output;
  const bundle = output.find(item => item.type === "chunk").code;
  const report = await checkWeatherGl({ bundle }, async (_context, data) => {
    (0, eval)(data.bundle);
    return await globalThis.__regionalCacheCheck();
  });
  assert.deepEqual(report.touched, [1, 1, 1, 1]);
  assert.deepEqual(report.persisted, [1, 1, 1, 1]);
  assert.equal(report.evicted, true);
  assert.equal(report.oversized, true);
  assert.equal(report.cancelled, true);
  assert.equal(report.removed, true);
  assert.equal(report.count, 2);
  assert.equal(report.bytes, 8);
  assert.equal(report.rawKeys, 3, "only two bounded payloads and the small index persist");
});
