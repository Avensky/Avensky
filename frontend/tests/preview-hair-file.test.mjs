import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { importHairFile, localHairUrl, restoreHairFile, sharedHairAvailable, subscribeHairFiles } from "../src/game/characters/previewHairFile.ts";

test("only exact catalog bytes reach the actor, including after a cached preview is restored", async t => {
  const bytes = "a fitted private export";
  const style = { sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length, label: "Waves" };
  const store = new Map();
  t.mock.method(globalThis, "fetch", async () => new Response("login", { headers: { "content-type": "text/html", "content-length": String(style.size) } }));
  assert.equal(await sharedHairAvailable(style, "/model", new AbortController().signal), false);
  Object.defineProperty(globalThis, "caches", { configurable: true, value: {
    open: async () => ({ put: async (k, v) => store.set(k, v), match: async k => store.get(k)?.clone() }),
  } });
  t.after(() => { delete globalThis.caches; });
  let changes = 0;
  const stop = subscribeHairFiles(() => changes++);
  t.after(stop);
  await assert.rejects(importHairFile(style, new Blob(["wrong"])), /Choose the fitted file/);
  await assert.rejects(importHairFile(style, new Blob(["x".repeat(style.size)])), /differs/);
  assert.equal(localHairUrl(style), undefined);
  await importHairFile(style, new Blob([bytes]));
  assert.match(localHairUrl(style), /^blob:/);
  assert.equal(changes, 1);
  const fresh = await import("../src/game/characters/previewHairFile.ts?fresh");
  assert.equal(await fresh.restoreHairFile(style), true);
  assert.match(fresh.localHairUrl(style), /^blob:/);
  assert.equal(await restoreHairFile({ ...style, sha256: "0".repeat(64) }), false);
});
