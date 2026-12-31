import assert from "node:assert/strict";
import test from "node:test";
import { harborLoopMap } from "../src/worldBuilder/generation/harborLoop.ts";
import {
  dismissLegacyWorldProject, legacyWorldProjectDismissed, listStoredWorldProjects,
  makeWorldProject, readStoredWorldProject, removeStoredWorldProject,
  updateStoredWorldProject, updateWorldProjectDocument, worldProjectStorageKey,
  writeStoredWorldProject,
} from "../src/worldBuilder/state/worldProjectStorage.ts";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

class LegacyStorage {
  records = new Map();
  full = false;
  get length() { return this.records.size; }
  getItem(key) { return this.records.get(key) ?? null; }
  key(index) { return [...this.records.keys()][index] ?? null; }
  removeItem(key) { this.records.delete(key); }
  setItem(key, value) {
    if (this.full) throw new DOMException("setItem exceeded quota", "QuotaExceededError");
    this.records.set(key, String(value));
  }
}

async function withDatabase(run) {
  const database = createProjectIndexedDB(), storage = new LegacyStorage();
  const old = new Map(["indexedDB", "localStorage"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: database.factory });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  try { await run(database, storage); }
  finally {
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

const source = harborLoopMap();
const draft = (name, identity) => makeWorldProject({ name, source }, identity);

test("large Harbor projects save with full localStorage; old projects migrate without changing their original bytes", async () => {
  await withDatabase(async (_database, storage) => {
    const original = writeStoredWorldProject(draft("Existing harbor"), storage);
    storage.setItem("unrelated-profile", "keep this exact data");
    const originalText = storage.getItem(worldProjectStorageKey(original.project.id));
    storage.full = true;
    const created = await writeStoredWorldProject(draft("New harbor"));
    assert.ok(created.document.authored_layout.objects.length > 600);
    assert.equal(storage.getItem(worldProjectStorageKey(created.project.id)), null, "new worlds do not consume the full localStorage budget");
    assert.equal((await listStoredWorldProjects()).length, 2);
    assert.deepEqual((await readStoredWorldProject(original.project.id)).document, original.document);
    assert.equal(storage.getItem(worldProjectStorageKey(original.project.id)), originalText);
    assert.equal(storage.getItem("unrelated-profile"), "keep this exact data");
    await updateStoredWorldProject(original.project.id, record => updateWorldProjectDocument(record, record.document,
      { ...record.document.authored_layout, title: "Updated in IndexedDB" }));
    assert.equal((await readStoredWorldProject(original.project.id)).project.name, "Updated in IndexedDB");
    assert.equal(storage.getItem(worldProjectStorageKey(original.project.id)), originalText, "a stale local copy never overwrites a newer database record");
  });
});

test("request success is not saved: abort preserves the complete old project and retry commits", async () => {
  await withDatabase(async database => {
    const original = await writeStoredWorldProject(draft("Before abort"));
    database.holdWrites();
    let settled = false;
    const pending = updateStoredWorldProject(original.project.id, record => updateWorldProjectDocument(record,
      { ...record.document, source_revision: "new-source" }, { ...record.document.authored_layout, title: "After commit" }));
    void pending.then(() => { settled = true; }, () => { settled = true; });
    await database.waitForPendingWrite();
    assert.equal(settled, false);
    assert.equal(database.records.get(worldProjectStorageKey(original.project.id)).project.name, "Before abort");
    database.releaseWrites(new DOMException("Device capacity reached", "QuotaExceededError"));
    await assert.rejects(pending, { name: "QuotaExceededError" });
    assert.deepEqual(await readStoredWorldProject(original.project.id), original);
    const updated = await updateStoredWorldProject(original.project.id, record => updateWorldProjectDocument(record,
      { ...record.document, source_revision: "new-source" }, { ...record.document.authored_layout, title: "After commit" }));
    assert.equal(updated.project.name, "After commit");
    assert.equal(updated.document.source_revision, "new-source");
  });
});

test("concurrent partial saves merge latest documents and queued writes cannot revive deletion", async () => {
  await withDatabase(async database => {
    const original = await writeStoredWorldProject(draft("Concurrent harbor"));
    await Promise.all([
      updateStoredWorldProject(original.project.id, record => updateWorldProjectDocument(record,
        { ...record.document, source_revision: "source-kept" }, record.document.authored_layout)),
      updateStoredWorldProject(original.project.id, record => updateWorldProjectDocument(record,
        record.document, { ...record.document.authored_layout, title: "Layout kept" })),
    ]);
    const combined = await readStoredWorldProject(original.project.id);
    assert.equal(combined.document.source_revision, "source-kept");
    assert.equal(combined.project.name, "Layout kept");
    database.holdWrites();
    const save = updateStoredWorldProject(original.project.id, record => record);
    await database.waitForPendingWrite();
    const remove = removeStoredWorldProject(original.project.id);
    const stale = updateStoredWorldProject(original.project.id, record => record);
    const rejected = assert.rejects(stale, /no longer saved/);
    database.releaseWrites();
    await save; await remove; await rejected;
    assert.deepEqual(await listStoredWorldProjects(), []);
    await assert.rejects(writeStoredWorldProject(combined), /no longer saved/);
  });
});

test("legacy map deletion remains dismissed with full localStorage and synchronous database-open failures can retry", async () => {
  await withDatabase(async (database, storage) => {
    const original = draft("Old map", { legacyMapId: source.map_id });
    writeStoredWorldProject(original, storage);
    storage.full = true;
    database.failOpenOnce();
    await assert.rejects(listStoredWorldProjects(), { name: "SecurityError" });
    assert.equal((await listStoredWorldProjects()).length, 1, "retry opens the database after a synchronous SecurityError");
    await dismissLegacyWorldProject(original.project.id, source.map_id);
    assert.equal(await legacyWorldProjectDismissed(source.map_id), true);
    assert.deepEqual(await listStoredWorldProjects(), []);
    assert.ok(storage.getItem(worldProjectStorageKey(original.project.id)), "failed legacy marker write preserves old bytes; the committed database tombstone wins");
    await assert.rejects(readStoredWorldProject(original.project.id), /no longer saved/);
  });
});
