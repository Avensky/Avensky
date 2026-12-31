import assert from "node:assert/strict";
import test from "node:test";
import { createRegionalPayloadCache } from "../src/world/regionalPayloadCache.ts";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

const key = letter => "v1:" + letter.repeat(64);
const bytes = value => new Uint8Array([value, value, value, value]).buffer;
const data = value => value && [...new Uint8Array(value)];

test("persistent regional bytes enforce one count/size budget with LRU refresh across cache instances", async () => {
  const database = createProjectIndexedDB();
  let now = 10;
  const options = { database: database.factory, maxBytes: 8, maxEntries: 2, now: () => now };
  const first = createRegionalPayloadCache(options), next = createRegionalPayloadCache(options);
  await first.write(key("a"), bytes(1));
  // The second owner's write and the first owner's refresh share a clock tick.
  now++;
  await next.write(key("b"), bytes(2));
  await first.read(key("a"));
  await next.write(key("c"), bytes(3));
  assert.equal(await first.read(key("b")), undefined);
  assert.deepEqual(data(await next.read(key("a"))), [1, 1, 1, 1]);
});

test("concurrent writes and LRU refresh share one persistent byte budget", async () => {
  const database = createProjectIndexedDB();
  let now = 10;
  const options = { database: database.factory, maxBytes: 8, maxEntries: 2, now: () => now++ };
  const first = createRegionalPayloadCache(options), next = createRegionalPayloadCache(options);
  await Promise.all([first.write(key("a"), bytes(1)), next.write(key("b"), bytes(2))]);
  assert.deepEqual(data(await first.read(key("a"))), [1, 1, 1, 1]);
  await next.write(key("c"), bytes(3));
  assert.equal(await first.read(key("b")), undefined, "least recently used bytes are evicted transactionally");
  assert.deepEqual(data(await next.read(key("a"))), [1, 1, 1, 1]);
  assert.deepEqual(data(await first.read(key("c"))), [3, 3, 3, 3]);
  const index = database.records.get("__index");
  assert.equal(index.length, 2);
  assert.equal(index.reduce((sum, entry) => sum + entry.size, 0), 8);
  await first.write(key("d"), new Uint8Array(9).buffer);
  assert.equal(database.records.has(key("d")), false, "oversized entries cannot consume persistent space");
  await first.remove(key("a"));
  assert.equal(await next.read(key("a")), undefined);
  assert.equal(database.records.get("__index").length, 1);
});

test("quota or unavailable storage remains a cache miss without losing committed entries", async () => {
  const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory, maxEntries: 1 });
  await cache.write(key("a"), bytes(1));
  database.failNextWrite();
  await cache.write(key("b"), bytes(2));
  assert.deepEqual(data(await cache.read(key("a"))), [1, 1, 1, 1], "failed replacement rolls back its eviction too");
  assert.equal(await cache.read(key("b")), undefined);
  database.failOpenOnce();
  assert.equal(await cache.read(key("a")), undefined);
  assert.deepEqual(data(await cache.read(key("a"))), [1, 1, 1, 1], "the next load may use recovered storage");
  database.records.set(key("a"), new Uint8Array([1]).buffer);
  assert.equal(await cache.read(key("a")), undefined);
  assert.equal(database.records.has(key("a")), false, "a truncated stored record is removed");
});

test("a corrupt persistent index cannot leave uncounted payloads outside the global budget", async () => {
  const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory, maxBytes: 4, maxEntries: 1 });
  await cache.write(key("a"), bytes(1));
  database.records.set("__index", [{ key: key("a"), size: "broken", used: 1 }]);
  database.records.set(key("b"), bytes(2));
  await cache.write(key("c"), bytes(3));
  assert.deepEqual([...database.records.keys()].sort(), ["__index", key("c")].sort());
  assert.equal(database.records.get("__index")[0].size, 4);
});

test("cancelled and blocked cache transactions cannot delay sector preparation indefinitely", async () => {
  const database = createProjectIndexedDB(), cache = createRegionalPayloadCache({ database: database.factory, timeoutMs: 20 });
  database.holdWrites();
  const signal = new AbortController();
  const writing = cache.write(key("a"), bytes(1), signal.signal);
  await database.waitForPendingWrite();
  signal.abort(); await writing;
  assert.equal(database.records.has(key("a")), false);
  const timeout = cache.write(key("b"), bytes(2));
  await database.waitForPendingWrite();
  await timeout;
  assert.equal(database.records.has(key("b")), false);
  database.releaseWrites();
  const blocked = createRegionalPayloadCache({ timeoutMs: 20, database: { open: () => ({}) } });
  assert.equal(await blocked.read(key("a")), undefined);
});
