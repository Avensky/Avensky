import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRegionalResidency } from "../src/world/regionalResidency.ts";
import { regionalSourceHash } from "../src/world/regionalManifest.ts";

const source = JSON.parse(readFileSync(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8"));
const WEST = "u4-west", EAST = "u4-east";
const flush = () => new Promise(resolve => setImmediate(resolve));
const ids = snapshot => snapshot.residentObjects.map(o => o.id);
function setup(prepare = async () => {}, options = {}) {
  let time = 0, changes = 0;
  const controller = createRegionalResidency({
    manifest: source.regional_manifest,
    prepare: async (sector, signal) => {
      const records = await prepare(sector, signal);
      const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
      return records ?? source.authored_layout.objects.filter(object => wanted.has(object.id));
    }, options, now: () => time, changed: () => changes++,
  });
  return {
    c: controller, changes: () => changes,
    at(x, at = time, required = [], velocity = [0, 0, 0]) {
      time = at; controller.update({ position: [x, 6, 0], velocity, required }, time);
    },
    publish() {
      controller.presented(controller.snapshot().mountToken);
      return controller.nextPublication();
    },
  };
}
function acknowledge(c, p) {
  assert.ok(p); assert.equal(c.acknowledge(p.seq, p.ready.map(s => s.id)), true);
}

test("regional source preparation cannot announce support before a committed draw", async () => {
  const h = setup(async sector => {
    assert.equal(await regionalSourceHash(source, [...sector.object_ids, ...sector.dependencies]), sector.source_hash);
  });
  h.at(-80, 0, [WEST]);
  await flush(); await flush();
  assert.deepEqual(h.c.snapshot().preparedSectorIds, [WEST]);
  assert.equal(h.c.snapshot().residentObjects.length, 5);
  assert.equal(h.c.nextPublication(), null);
  assert.equal(h.c.presented(h.c.snapshot().mountToken - 1), false);
  const p = h.publish();
  assert.deepEqual(p.ready.map(s => s.id), [WEST]);
  assert.equal(h.c.acknowledge(p.seq + 1, [WEST]), false);
  acknowledge(h.c, p);
  assert.equal(h.c.snapshot().sectors[WEST], "active");
  h.c.dispose();
});

test("lookahead covers intervening sectors even when its endpoint passes the whole fixture", async () => {
  const h = setup(async () => {}, { lookaheadSeconds: 6 });
  h.at(-80, 0, [WEST], [80, 0, 0]);
  assert.deepEqual(h.c.snapshot().desiredSectorIds, [WEST, EAST]);
  await flush();
  assert.equal(h.c.snapshot().residentObjects.length, 8);
  assert.equal(ids(h.c.snapshot()).filter(id => id === "u4-bridge-deck").length, 1);
  h.c.dispose();
});

test("west to east releases only after the exact receipt and retains the shared object identity", async () => {
  const h = setup();
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  const bridge = h.c.snapshot().residentObjects.find(o => o.id === "u4-bridge-deck");
  h.at(80, 100, [EAST]); await flush();
  const p = h.publish();
  assert.deepEqual(p.ready.map(s => s.id), [EAST]);
  h.at(80, 5000, [EAST]);
  assert.equal(h.c.snapshot().residentObjects.length, 8, "unacknowledged release stays mounted");
  assert.equal(h.c.snapshot().sectors[WEST], "retained");
  assert.equal(h.c.acknowledge(p.seq, [EAST, "unknown"]), false);
  acknowledge(h.c, p);
  assert.equal(h.c.snapshot().residentObjects.length, 4);
  assert.equal(h.c.snapshot().residentObjects.find(o => o.id === "u4-bridge-deck"), bridge);
  assert.equal(h.c.snapshot().stats.released, 1);
  h.c.dispose();
});

test("an old draw token cannot acknowledge newly mounted geometry", async () => {
  const resolve = new Map();
  const h = setup(sector => new Promise(done => resolve.set(sector.id, done)));
  h.at(0, 0, [WEST, EAST]); await flush();
  resolve.get(WEST)(); await flush();
  const oldToken = h.c.snapshot().mountToken;
  assert.equal(h.c.nextPublication(), null);
  resolve.get(EAST)(); await flush();
  assert.equal(h.c.presented(oldToken), false);
  assert.deepEqual(h.c.snapshot().readySectorIds, []);
  acknowledge(h.c, h.publish());
  assert.deepEqual(h.c.snapshot().acceptedSectorIds, [WEST, EAST]);
  h.c.dispose();
});

test("cancellation fences late preparation and non-cooperative work cannot exceed the queue bound", async () => {
  const work = [];
  const h = setup((sector, signal) => new Promise(done => work.push({ id: sector.id, signal, done })), { maxConcurrent: 1 });
  h.at(-80, 0, [WEST]); await flush();
  h.at(80, 100, [EAST]);
  assert.equal(work[0].signal.aborted, true);
  assert.equal(h.c.snapshot().activeJobs, 1);
  assert.equal(work.length, 1, "the abandoned underlying promise still owns its slot");
  work[0].done(); await flush();
  assert.equal(work[1].id, EAST);
  assert.deepEqual(h.c.snapshot().preparedSectorIds, []);
  work[1].done(); await flush();
  assert.deepEqual(h.c.snapshot().preparedSectorIds, [EAST]);
  assert.equal(h.c.snapshot().stats.completed, 1);
  h.c.dispose();
});

test("preparation timeouts stop at a finite retry budget and explicit retry can recover", async () => {
  let calls = 0, succeeds = false;
  const h = setup((_sector, signal) => {
    calls++;
    if (succeeds) return Promise.resolve();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error("cancelled")), { once: true }));
  }, { loadTimeoutMs: 100, maxAttempts: 3 });
  h.at(-80, 0, [WEST]); await flush();
  h.at(-80, 100, [WEST]); await flush();
  h.at(-80, 349, [WEST]); await flush(); assert.equal(calls, 1);
  h.at(-80, 350, [WEST]); await flush(); assert.equal(calls, 2);
  h.at(-80, 450, [WEST]); await flush();
  h.at(-80, 950, [WEST]); await flush(); assert.equal(calls, 3);
  h.at(-80, 1050, [WEST]); await flush();
  h.at(-80, 100000, [WEST]); await flush();
  assert.equal(calls, 3);
  assert.equal(h.c.snapshot().activeJobs, 0);
  assert.equal(h.c.snapshot().queuedJobs, 0);
  assert.match(h.c.snapshot().error, /timed out/);
  assert.deepEqual(h.c.snapshot().residentObjects, []);
  succeeds = true; h.c.retry(); await flush();
  assert.equal(calls, 4); acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().error, null);
  h.c.dispose();
});

test("a failed adjoining sector leaves current support installed and retries without a new world", async () => {
  let broken = true;
  const h = setup(async sector => { if (sector.id === EAST && broken) throw Error("source mismatch"); });
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  const retained = [...h.c.snapshot().residentObjects];
  h.at(-8, 100, [WEST]); await flush();
  h.at(-8, 350, [WEST]); await flush();
  h.at(-8, 850, [WEST]); await flush();
  assert.match(h.c.snapshot().error, /source mismatch/);
  assert.deepEqual(h.c.snapshot().residentObjects, retained);
  assert.deepEqual(h.c.snapshot().acceptedSectorIds, [WEST]);
  assert.equal(h.c.nextPublication(), null);
  broken = false; h.c.retry(); await flush();
  assert.equal(h.c.snapshot().residentObjects.length, 8);
  acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().error, null);
  h.c.dispose();
});

test("a lost receipt pins both possible server states until a newer successful receipt", async () => {
  const h = setup();
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  h.at(80, 100, [EAST]); await flush();
  const lost = h.publish(); h.c.publicationFailed(lost.seq, "connection delayed");
  h.at(-80, 5000, [WEST]);
  assert.equal(h.c.snapshot().residentObjects.length, 8);
  const current = h.publish();
  assert.ok(current.seq > lost.seq);
  assert.equal(h.c.acknowledge(lost.seq, [EAST]), false);
  acknowledge(h.c, current);
  h.at(-80, 7000, [WEST]);
  assert.equal(h.c.snapshot().residentObjects.length, 5);
  assert.deepEqual(h.c.snapshot().acceptedSectorIds, [WEST]);
  h.c.dispose();
});

test("a lost entering publication pins both placement resources until its replacement receipt", async () => {
  const immutable = {}, released = [];
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
    return { objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([[placement, immutable]]), release: () => released.push(sector.id) };
  }, { releaseDelayMs: 0 });

  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  h.at(80, 100, [EAST]); await flush();
  const lost = h.publish();
  h.at(80, 5000, [EAST]);
  h.c.publicationFailed(lost.seq, "receipt transport closed");
  assert.deepEqual(released, [], "transport failure cannot release either possible server state");
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);

  const replacement = h.publish();
  assert.ok(replacement.seq > lost.seq);
  assert.deepEqual(released, [], "both placement leases remain pinned through replacement publication");
  assert.equal(h.c.acknowledge(lost.seq, [EAST]), false);
  assert.deepEqual(released, [], "a late receipt for the failed transport cannot release support");
  acknowledge(h.c, replacement);
  assert.deepEqual(released, [WEST]);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-west"), false);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);
  h.c.dispose();
  assert.deepEqual(released, [WEST, EAST]);
});

test("two readers release their west placement leases only after their exact publications", async () => {
  const immutable = {}, released = [], leases = new Map();
  const prepareFor = reader => async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
    const lease = `${reader}:${sector.id}`;
    leases.set(placement, (leases.get(placement) ?? 0) + 1);
    return {
      objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([[placement, immutable]]),
      release: () => {
        released.push(lease);
        leases.set(placement, leases.get(placement) - 1);
      },
    };
  };
  const first = setup(prepareFor("first"), { releaseDelayMs: 0 });
  const second = setup(prepareFor("second"), { releaseDelayMs: 0 });

  first.at(-80, 0, [WEST]); second.at(-80, 0, [WEST]);
  await flush(); await flush();
  acknowledge(first.c, first.publish()); acknowledge(second.c, second.publish());
  assert.equal(leases.get("u4-road-west"), 2);

  first.at(80, 100, [EAST]); await flush();
  const lost = first.publish();
  first.at(80, 5000, [EAST]);
  first.c.publicationFailed(lost.seq, "receipt transport closed");
  const replacement = first.publish();
  assert.ok(replacement.seq > lost.seq);
  assert.equal(first.c.acknowledge(lost.seq, [EAST]), false);
  acknowledge(first.c, replacement);

  assert.deepEqual(released, [`first:${WEST}`]);
  assert.equal(leases.get("u4-road-west"), 1,
    "the second reader keeps the departed west placement leased");
  assert.equal(second.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.deepEqual(second.c.snapshot().acceptedSectorIds, [WEST]);
  assert.equal(leases.get("u4-road-east"), 1);

  first.c.dispose();
  assert.deepEqual(released, [`first:${WEST}`, `first:${EAST}`]);
  assert.equal(leases.get("u4-road-west"), 1);

  second.at(80, 6000, [EAST]); await flush();
  const secondTransition = second.publish();
  second.at(80, 11000, [EAST]);
  assert.equal(leases.get("u4-road-west"), 1,
    "the final west lease stays pinned while the second publication is pending");
  assert.equal(leases.get("u4-road-east"), 1);
  assert.equal(second.c.acknowledge(secondTransition.seq, [WEST]), false);
  assert.equal(leases.get("u4-road-west"), 1,
    "a receipt with the wrong ready set cannot release the final west lease");
  acknowledge(second.c, secondTransition);
  assert.deepEqual(released, [`first:${WEST}`, `first:${EAST}`, `second:${WEST}`]);
  assert.equal(leases.get("u4-road-west"), 0);
  assert.equal(second.c.snapshot().residentResources.has("u4-road-west"), false);
  assert.equal(second.c.snapshot().residentResources.get("u4-road-east"), immutable);

  second.c.dispose();
  assert.deepEqual(released,
    [`first:${WEST}`, `first:${EAST}`, `second:${WEST}`, `second:${EAST}`]);
  assert.equal(leases.get("u4-road-west"), 0);
  assert.equal(leases.get("u4-road-east"), 0);
});

test("repeated round trips keep a bounded live union and dispose fences pending completion", async () => {
  const h = setup(async () => {}, { releaseDelayMs: 0 });
  for (let n = 0; n < 20; n++) {
    const west = n % 2 === 0;
    h.at(west ? -80 : 80, n * 1000, [west ? WEST : EAST]); await flush();
    acknowledge(h.c, h.publish());
    assert.equal(h.c.snapshot().residentObjects.length, west ? 5 : 4);
    assert.equal(h.c.snapshot().activeJobs, 0);
    assert.equal(h.c.snapshot().queuedJobs, 0);
  }
  assert.equal(h.c.snapshot().stats.peakResidentObjects, 8);
  h.c.dispose();
  assert.equal(h.c.snapshot().residentObjects.length, 0);
  let done;
  const late = setup(() => new Promise(resolve => { done = resolve; }));
  late.at(-80); await flush(); late.c.dispose();
  const changes = late.changes(); done(); await flush();
  assert.equal(late.changes(), changes);
  assert.equal(late.c.snapshot().residentObjects.length, 0);
  assert.equal(late.c.nextPublication(), null);
});

test("downloaded records own residency and separately decoded shared objects retain one identity", async () => {
  const received = new Map();
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const records = structuredClone(source.authored_layout.objects.filter(object => wanted.has(object.id)));
    received.set(sector.id, records);
    return records;
  }, { releaseDelayMs: 0 });
  h.at(-80, 0, [WEST]); await flush();
  const original = source.authored_layout.objects.find(object => object.id === "u4-bridge-deck");
  const bridge = h.c.snapshot().residentObjects.find(object => object.id === original.id);
  assert.notEqual(bridge, original, "source snapshot objects do not supply prepared render records");
  assert.equal(bridge, received.get(WEST).find(object => object.id === original.id));
  const stableArray = h.c.snapshot().residentObjects;
  acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().residentObjects, stableArray, "readiness changes do not rebuild the object union");
  h.at(80, 100, [EAST]); await flush();
  assert.notEqual(received.get(EAST).find(object => object.id === original.id), bridge);
  acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().residentObjects.find(object => object.id === original.id), bridge);
  assert.equal(h.c.snapshot().residentObjects.length, 4);
  h.c.dispose();
  assert.deepEqual(h.c.snapshot().residentObjects, []);
});

test("a conflicting shared record cannot partially install its sector and retry uses fresh records", async () => {
  let corrupt = true;
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const records = structuredClone(source.authored_layout.objects.filter(object => wanted.has(object.id)));
    if (corrupt && sector.id === EAST) records.find(object => object.id === "u4-bridge-deck").color = "#ff0000";
    return records;
  }, { maxAttempts: 1, releaseDelayMs: 0 });
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  const before = h.c.snapshot().residentObjects;
  h.at(80, 100, [EAST]); await flush();
  assert.equal(h.c.snapshot().residentObjects, before);
  assert.match(h.c.snapshot().error, /shared regional object changed/);
  assert.equal(h.c.nextPublication(), null);
  corrupt = false; h.c.retry(); await flush(); acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().residentObjects.length, 4);
  assert.equal(h.c.snapshot().error, null);
  h.c.dispose();
});

test("preparation must return every owned and borrowed record before mounting", async () => {
  const h = setup(async () => [], { maxAttempts: 1 });
  h.at(-80, 0, [WEST]); await flush();
  assert.match(h.c.snapshot().error, /object set changed/);
  assert.deepEqual(h.c.snapshot().residentObjects, []);
  assert.equal(h.c.nextPublication(), null);
  h.c.dispose();
});

test("owned preparation remains pinned through pending receipts and releases shared resources by sector", async () => {
  const shared = {}, released = [];
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    return { objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([["u4-bridge-deck", shared]]), release: () => released.push(sector.id) };
  }, { releaseDelayMs: 0 });
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().residentResources.get("u4-bridge-deck"), shared);
  h.at(80, 100, [EAST]); await flush();
  const pending = h.publish(); h.at(80, 5000, [EAST]);
  assert.deepEqual(released, [], "accepted or pending support owns its decoded model lease");
  acknowledge(h.c, pending);
  assert.deepEqual(released, [WEST]);
  assert.equal(h.c.snapshot().residentResources.get("u4-bridge-deck"), shared);
  h.c.dispose(); h.c.dispose();
  assert.deepEqual(released, [WEST, EAST]);
  assert.equal(h.c.snapshot().residentResources.size, 0);
});

test("distinct placements hand off one immutable resource only after the entering receipt commits", async () => {
  const immutable = {}, released = [];
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
    return { objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([[placement, immutable]]), release: () => released.push(sector.id) };
  }, { releaseDelayMs: 0 });
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);

  h.at(80, 100, [EAST]); await flush();
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable,
    "the entering placement reuses the prepared immutable resource");
  const entering = h.publish();
  h.at(80, 5000, [EAST]);
  assert.deepEqual(released, [], "the departed placement remains leased while the receipt is pending");

  acknowledge(h.c, entering);
  assert.deepEqual(released, [WEST]);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-west"), false);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable,
    "the entering placement keeps the shared resource after the old sector releases");
  h.c.dispose();
  assert.deepEqual(released, [WEST, EAST]);
});

test("failed entering placement retries before the departed placement releases its resource", async () => {
  const immutable = {}, released = [];
  let rejectEast = true;
  const h = setup(async sector => {
    if (sector.id === EAST && rejectEast) throw Error("east placement payload unavailable");
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
    return { objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([[placement, immutable]]), release: () => released.push(sector.id) };
  }, { maxAttempts: 1, releaseDelayMs: 0 });

  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  h.at(80, 100, [EAST]); await flush();
  assert.match(h.c.snapshot().error, /east placement payload unavailable/);
  assert.deepEqual(h.c.snapshot().acceptedSectorIds, [WEST]);
  assert.deepEqual(released, [], "the admitted west placement stays leased after east fails");
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-east"), false);
  assert.equal(h.c.nextPublication(), null);

  rejectEast = false; h.c.retry(); await flush();
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);
  const entering = h.publish();
  h.at(80, 5000, [EAST]);
  assert.deepEqual(released, [], "the retry still creates before releasing the departed placement");
  acknowledge(h.c, entering);
  assert.deepEqual(released, [WEST]);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-west"), false);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);
  h.c.dispose();
  assert.deepEqual(released, [WEST, EAST]);
});

test("a prepared entering resource rolls back before publication and retries without releasing support", async () => {
  const immutable = {}, released = [];
  let corruptEast = true;
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    const objects = structuredClone(source.authored_layout.objects.filter(object => wanted.has(object.id)));
    const placement = sector.id === WEST ? "u4-road-west" : "u4-road-east";
    const attempt = sector.id === EAST && corruptEast ? "east-invalid" : sector.id;
    if (attempt === "east-invalid") objects.find(object => object.id === "u4-bridge-deck").color = "#ff0000";
    return { objects, resources: new Map([[placement, immutable]]), release: () => released.push(attempt) };
  }, { maxAttempts: 1, releaseDelayMs: 0 });

  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  const mounted = h.c.snapshot().residentObjects;
  const resources = h.c.snapshot().residentResources;
  h.at(80, 100, [EAST]); await flush();
  assert.match(h.c.snapshot().error, /shared regional object changed/);
  assert.deepEqual(released, ["east-invalid"], "the rejected prepared lease is returned exactly once");
  assert.equal(h.c.snapshot().residentObjects, mounted, "a failed install does not replace mounted support");
  assert.equal(h.c.snapshot().residentResources, resources, "a failed install does not rebuild the resource union");
  assert.deepEqual(h.c.snapshot().acceptedSectorIds, [WEST]);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-east"), false);
  assert.equal(h.c.nextPublication(), null);

  corruptEast = false; h.c.retry(); await flush();
  assert.equal(h.c.snapshot().residentResources.get("u4-road-west"), immutable);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);
  const entering = h.publish();
  h.at(80, 5000, [EAST]);
  assert.deepEqual(released, ["east-invalid"], "retry mounts before the departed lease releases");
  acknowledge(h.c, entering);
  assert.deepEqual(released, ["east-invalid", WEST]);
  assert.equal(h.c.snapshot().residentResources.has("u4-road-west"), false);
  assert.equal(h.c.snapshot().residentResources.get("u4-road-east"), immutable);
  h.c.dispose();
  assert.deepEqual(released, ["east-invalid", WEST, EAST]);
});

test("failed resource transfers and late cancelled preparation return their owned leases", async () => {
  const shared = {}, released = [];
  const h = setup(async sector => {
    const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
    return { objects: source.authored_layout.objects.filter(object => wanted.has(object.id)),
      resources: new Map([["u4-bridge-deck", sector.id === WEST ? shared : {}]]), release: () => released.push(sector.id) };
  }, { maxAttempts: 1 });
  h.at(-80, 0, [WEST]); await flush(); acknowledge(h.c, h.publish());
  h.at(80, 100, [EAST]); await flush();
  assert.match(h.c.snapshot().error, /shared regional resource changed/);
  assert.deepEqual(released, [EAST], "a rejected transfer cannot leak resources or acquire partial references");
  assert.equal(h.c.snapshot().residentResources.get("u4-bridge-deck"), shared);
  h.c.dispose(); assert.deepEqual(released, [EAST, WEST]);

  let finish, lateReleases = 0;
  const late = setup(() => new Promise(resolve => { finish = resolve; }));
  late.at(-80, 0, [WEST]); await flush(); late.c.dispose();
  finish({ objects: [], release: () => lateReleases++ }); await flush();
  assert.equal(lateReleases, 1, "an obsolete success still has an ownership obligation");
  assert.deepEqual(late.c.snapshot().residentObjects, []);

  let failedReleases = 0;
  const invalid = setup(async () => ({ objects: [], release: () => failedReleases++ }), { maxAttempts: 1 });
  invalid.at(-80, 0, [WEST]); await flush();
  assert.equal(failedReleases, 1); assert.match(invalid.c.snapshot().error, /object set changed/);
  invalid.c.dispose(); assert.equal(failedReleases, 1);
});
