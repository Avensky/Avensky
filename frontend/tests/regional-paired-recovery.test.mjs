import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import test from "node:test";
import road from "./fixtures/regional-contract.json" with { type: "json" };
import { createRegionalResidency } from "../src/world/regionalResidency.ts";

const deck = "u4-bridge-deck";
const west = "u4-west", east = "u4-east";
const both = [west, east];
const ids = packet => packet.ready.map(item => item.id);

// Only the loader, presentation callback and receipts are simulated.
function driver(t, start, failures) {
  const end = start === west ? east : west;
  const sign = start === west ? -1 : 1;
  const bridge = {}, releases = [];
  let time = 0;
  const c = createRegionalResidency({
    manifest: road.regional_manifest,
    now: () => time,
    prepare: async sector => {
      if (sector.id === end && failures > 0) {
        failures--;
        throw Error("injected sector failure");
      }
      const wanted = new Set([...sector.object_ids, ...sector.dependencies]);
      return {
        objects: structuredClone(road.authored_layout.objects.filter(obj => wanted.has(obj.id))),
        resources: new Map([[deck, bridge]]),
        release: () => releases.push(sector.id),
      };
    },
  });
  t.after(() => c.dispose());
  return {
    c, start, end,
    at(ms, x, required = start) {
      time = ms;
      c.update({ position: [sign * x, 6, 0], required: [required] });
    },
    publish(expected) {
      c.presented(c.snapshot().mountToken);
      const packet = c.nextPublication();
      assert.ok(packet);
      assert.deepEqual(ids(packet).sort(), [...expected].sort());
      return packet;
    },
    accept(packet) {
      assert.equal(c.acknowledge(packet.seq, ids(packet)), true);
    },
    check(accepted, mounted, released = []) {
      const s = c.snapshot();
      assert.deepEqual(s.acceptedSectorIds, accepted);
      assert.deepEqual(s.preparedSectorIds.toSorted(), mounted.toSorted());
      assert.equal(s.residentResources.get(deck), bridge);
      assert.equal(s.residentObjects.filter(obj => obj.id === deck).length, 1);
      assert.equal(s.activeJobs, 0);
      assert.equal(s.queuedJobs, 0);
      assert.deepEqual(releases, released);
    },
    finish(order) {
      const { stats } = c.snapshot();
      assert.equal(stats.peakResidentObjects, 8);
      assert.equal(stats.completed, 2);
      assert.equal(stats.released, 1);
      c.dispose();
      assert.deepEqual(releases, order);
      assert.equal(c.snapshot().residentResources.size, 0);
      return stats;
    },
  };
}

for (const side of both) {
  test(`opposite regional crossings with lost receipt from ${side} and peer retry exhaustion`, async t => {
    const a = driver(t, side, 0), b = driver(t, a.end, 3);
    const pair = [a, b];
    for (const d of pair) d.at(0, 80);
    await flush();
    for (const d of pair) {
      d.accept(d.publish([d.start]));
      d.check([d.start], [d.start]);
      d.at(100, 8);
    }
    await flush();
    const lost = a.publish(both);
    a.c.publicationFailed(lost.seq, "injected receipt loss");
    for (const ms of [350, 850]) {
      b.at(ms, 8);
      await flush();
    }
    assert.match(b.c.snapshot().error, /injected sector failure/);
    assert.equal(b.c.nextPublication(), null);
    b.check([b.start], [b.start]);
    b.c.retry();
    await flush();
    assert.equal(b.c.nextPublication(), null, "retry still needs presentation");
    b.accept(b.publish(both));
    assert.equal(b.c.snapshot().error, null);

    // A backs away while B crosses. Both have left the preload zone.
    a.at(900, 80);
    b.at(900, -80, b.end);
    const drop = b.publish([b.end]);
    b.accept(drop);
    b.at(2049, -80, b.end);
    b.check(ids(drop), both);
    b.at(2050, -80, b.end);
    b.check(ids(drop), [b.end], [b.start]);
    a.at(2050, 80);
    a.check([a.start], both);
    const reset = a.publish([a.start]);
    assert.ok(reset.seq > lost.seq);
    assert.equal(a.c.acknowledge(lost.seq, ids(reset)), false);
    assert.equal(a.c.acknowledge(lost.seq, ids(lost)), false);
    // Even a current sequence cannot authorize a mismatched ready set.
    assert.equal(a.c.acknowledge(reset.seq, ids(lost)), false);
    a.check([a.start], both);
    const peer = b.finish([b.start, b.end]);
    a.check([a.start], both);
    a.accept(reset);
    a.check([a.start], [a.start], [a.end]);
    assert.equal(a.c.snapshot().error, null);
    const retreat = a.finish([a.end, a.start]);
    assert.equal(retreat.started, 2);
    assert.equal(peer.started, 5);
    t.diagnostic(JSON.stringify({ lostReceiptSide: side, retreat, peer }));
  });
}
