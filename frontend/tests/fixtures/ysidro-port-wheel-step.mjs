// Static tire-center clearance of the two named pavements, independent of barriers.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const target = "c6c2e7f5da359af3bd1ba3e2f666be3898fd8498";
const installed = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const toleranceM = 0.005; // Same geometric join tolerance as the shared pavement fixture.

function height(world, x, z, rayTop) {
  const hit = world.castRay(new RAPIER.Ray({ x, y: rayTop, z }, { x: 0, y: -1, z: 0 }), 30, true);
  return hit ? rayTop - hit.toi : null;
}

// Station is chassis travel along the chord. Sample the two pavements independently
// so the top face of the deck cannot mask the port surface underneath it.
export function measureEdge(deck, port, a, b, along, lateral) {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  assert.ok(span > 0);
  const dx = (b[0] - a[0]) / span, dz = (b[2] - a[2]) / span;
  const top = Math.max(a[1], b[1]) + 6;
  const at = station => [a[0] + dx * (along + station) + dz * lateral,
    a[2] + dz * (along + station) - dx * lateral];
  const deckAt = station => height(deck, ...at(station), top);
  let low = 0, high = span;
  assert.ok(deckAt(low) !== null && deckAt(high) === null, "track must leave the deck within this chord");
  while (high - low > 0.001) {
    const mid = (low + high) / 2;
    if (deckAt(mid) === null) high = mid;
    else low = mid;
  }
  const station = (low + high) / 2;
  // A 2 cm baseline straddles the boundary, away from triangle edge rounding.
  const upperY = deckAt(station - 0.01);
  const lowerY = height(port, ...at(station + 0.01), top);
  assert.ok(upperY !== null && deckAt(station + 0.01) === null, "ambiguous outgoing support");
  assert.ok(lowerY !== null, "missing port pavement after the deck edge");
  return { chassisStationM: station, wheelXZ: at(station), upperY, lowerY, dropM: upperY - lowerY };
}

if (import.meta.main) {
  const [checkout, file] = process.argv.slice(2);
  assert.ok(checkout && file, "supply the target checkout and its route export");
  const route = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(route.revision, target);
  assert.equal(route.bay, "curb-park-bin-ib-palm-3-0-0");
  assert.equal(createHash("sha256").update(JSON.stringify(route.waypoints)).digest("hex"),
    "15ff1f8d875e0ae5709c8b74a668de0fe245e4d5bc2fc6602447e2cc1018dd98");
  const git = (...args) => execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const blob = git("rev-parse", target + ":" + installed).trim();
  assert.equal(blob, route.mapBlob);
  const { objects } = JSON.parse(git("cat-file", "blob", blob)).authored_layout;
  const pavements = id => objects.filter(o => id.test(o.id) && o.solid && o.terrain);
  const deck = pavements(/^bi-internacional-deck-\d+$/);
  const port = pavements(/^bi-ysidro-port-0$/);
  assert.ok(deck.length && port.length === 1);
  await RAPIER.init();
  const upper = makeWorld({ objects: deck }), lower = makeWorld({ objects: port });
  try {
    const tracks = [];
    // Stock BRZ dimensions in the target's vehicle_setup.rs, local +Z forward.
    for (const [axle, along, width] of [["front", 1.38, 1.68], ["rear", -1.22, 1.78]]) {
      for (const [side, sign] of [["left", -1], ["right", 1]]) {
        const measurement = measureEdge(upper, lower, route.waypoints[21], route.waypoints[22], along, sign * width / 2);
        tracks.push({ axle, side, ...measurement });
      }
    }
    console.log(JSON.stringify({ target, blob, segment: [21, 22], toleranceM, tracks }, null, 2));
    assert.ok(tracks.every(track => Math.abs(track.dropM) <= toleranceM), "deck-to-port wheel tracks exceed pavement join tolerance");
  } finally {
    upper.free();
    lower.free();
  }
}
