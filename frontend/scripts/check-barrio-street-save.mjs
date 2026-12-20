// Isolated editor-store test of a quota failure after an existing street save.
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function checkBarrioStreetSave(editor, original, streetId, expected) {
  const frontend = resolve(editor, "frontend");
  const { JSDOM } = createRequire(resolve(frontend, "package.json"))("jsdom");
  const quota = 5_000_000;
  const dom = new JSDOM("", {url:"https://editor.example", storageQuota:quota});
  const storage = dom.window.localStorage;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {configurable:true, value:storage});
  const loader = registerHooks({resolve(specifier, context, next) {
    return next(context.parentURL?.startsWith(pathToFileURL(frontend + "/src/").href) &&
      specifier.startsWith(".") && !extname(specifier) ? specifier + ".ts" : specifier, context);
  }});
  try {
    const {useLayoutStore:store, layoutStorageKey} = await import(pathToFileURL(
      resolve(frontend, "src/worldBuilder/state/layoutStore.ts")).href);
    const state = store.getState;
    const key = layoutStorageKey(original.map_id);
    await state().initialize(original.map_id, original);
    state().select(streetId);
    assert.equal(await state().save(), true);
    const before = storage.getItem(key);
    assert.deepEqual(JSON.parse(before), original);
    const saved = state().saved;
    const filler = "other-same-origin-key";
    storage.setItem(filler, "x".repeat(quota - key.length - before.length - filler.length));
    state().update({name:expected.objects.find(o => o.id === streetId).name});
    assert.deepEqual(state().doc, expected);
    assert.equal(await state().save(), false);
    assert.equal(state().saved, saved);
    assert.equal(storage.getItem(key), before);
    assert.equal(state().selected, streetId);
    assert.equal(state().past.length, 1);
    assert.deepEqual(state().doc, expected);

    storage.removeItem(filler);
    assert.equal(await state().save(), true);
    assert.equal(state().saved, state().doc);
    assert.equal(state().past.length, 1);
    // Clearing only the in-memory document forces initialization to read storage.
    store.setState({doc:null});
    await state().initialize(original.map_id, original);
    assert.deepEqual(state().doc, expected);
    return {quotaCodeUnits:quota, firstSaveCodeUnits:before.length, retryCodeUnits:storage.getItem(key).length};
  } finally {
    loader.deregister();
    dom.window.close();
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
}
