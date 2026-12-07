import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";
import { enabledMarinaVite } from "./fixtures/enabled-marina.mjs";
import marina from "../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };
import assets from "../scripts/staging-marina-fleet.json" with { type: "json" };
import profiles from "../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import { footprint, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { isMooredMarinaBoat, marinaDetailTier, nearScenery } from "../src/worldBuilder/props/sceneryDetail.ts";
const vite = await createServer(enabledMarinaVite);
after(() => vite.close());
const { stagingFlightMap } = await vite.ssrLoadModule("/src/worldBuilder/generation/stagingFlightMap.ts");
const { stagingSceneryFor } = await vite.ssrLoadModule("/src/worldBuilder/props/stagingScenery.ts");

const { objects } = stagingFlightMap().authored_layout;
const boats = objects.filter(isMooredMarinaBoat);
const byId = id => objects.find(item => item.id === id);
const almost = (a, b) => assert.ok(Math.abs(a - b) < .001, `${a} versus ${b}`);
const surface = item => item.position[1] + item.size[1];

// All the new slips and the two launch reservations are axis-aligned in world space.
function bounds(item) {
  const points = footprint(item);
  return [Math.min(...points.map(p => p[0])), Math.max(...points.map(p => p[0])),
    Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[1]))];
}
function separated(a, b) {
  return a[1] < b[0] || b[1] < a[0] || a[3] < b[2] || b[3] < a[2];
}

test("moored hulls fit their catalog scale, float clear of the docks and leave the launches open", () => {
  assert.equal(boats.length, 14);
  assert.equal(new Set(boats.map(boat => boat.piece)).size, 13);
  const structures = objects.filter(o => o.piece === "naval-berth" || o.piece === "coastal-land"
    || o.id.startsWith("marina-") && !isMooredMarinaBoat(o));
  for (const boat of boats) {
    const model = stagingSceneryFor(boat.piece);
    const profile = profiles.find(p => p.id === boat.piece) ?? marina.collectionMoorings.find(b => b.piece === boat.piece);
    assert.equal(model.kind, "boat");
    assert.deepEqual(boat.size, model.size);
    for (const [x, z] of footprint(boat)) {
      almost(boat.position[1] + profile.draft, waterSurfaceAt(objects, x, z));
    }
    assert.ok(boat.solid && boat.parts.some(p => p.solid));
    for (const other of [...structures, ...boats].filter(o => o !== boat))
      assert.ok(separated(bounds(boat), bounds(other)), boat.id + " overlaps " + other.id);
  }
});

test("the collection berths lie alongside the pontoon and every boat has three registered tiers", () => {
  const deck = bounds(byId("marina-pontoon"));
  assert.equal(assets.length, 24);
  for (const item of marina.collectionMoorings) {
    const boat = byId(item.id), extent = bounds(boat);
    assert.ok(extent[0] >= deck[0] && extent[1] <= deck[1], boat.name);
    const gap = deck[2] - extent[3];
    assert.ok(gap >= .30 && gap <= .85, boat.name + " mooring gap " + gap);
    assert.ok(boat.parts.some(part => part.solid
      && (part.position[1] - part.size[1] / 2) * boat.size[1] < item.draft
      && (part.position[1] + part.size[1] / 2) * boat.size[1] > item.draft), boat.name + " hull crosses the waterline");
    const model = stagingSceneryFor(boat.piece);
    const slug = boat.piece.replace("stage-marina-", "");
    assert.deepEqual(model.urls, ["helm", "dock", "distance"].map(tier =>
      "/models/staging-air-water/marina-fleet/" + slug + "-" + tier + ".glb"));
    const tiers = model.urls.map(url => assets.find(asset => asset.url === url));
    assert.ok(tiers.every(tier => tier && tier.size > 0 && /^[a-f0-9]{64}$/.test(tier.sha256)));
    assert.ok(tiers[0].size > tiers[1].size && tiers[1].size > tiers[2].size, boat.name);
  }
});

test("marina detail tiers respect mobile budgets and avoid repeatedly switching at boundaries", () => {
  assert.equal(marinaDetailTier(8, -1, true), 1);
  assert.equal(marinaDetailTier(8, -1, false), 0);
  assert.equal(marinaDetailTier(24, 0, false), 0);
  assert.equal(marinaDetailTier(28, 0, false), 1);
  assert.equal(marinaDetailTier(50, 1, true), 1);
  assert.equal(marinaDetailTier(55, 1, true), 2);
  assert.equal(marinaDetailTier(45, 2, true), 2);
  assert.equal(marinaDetailTier(88, 1, false), 1);
  assert.equal(marinaDetailTier(91, 1, false), 2);
  assert.equal(marinaDetailTier(79, 2, false), 2);
});

test("the gangway reaches the quay and all three walkable finger piers at deck height", () => {
  const gangway = byId("marina-access-gangway"), dock = byId("marina-pontoon"), shore = byId("shore-south");
  const plank = gangway.parts[0], slab = partTransform(gangway, plank);
  const middle = slab.position[1] + slab.size[1] / 2, rise = plank.rise * gangway.size[1];
  almost(gangway.yaw, 90);
  almost(middle + rise / 2, surface(shore));
  almost(middle - rise / 2, surface(dock));
  almost(gangway.position[2] - slab.size[0] / 2, bounds(shore)[3]);
  almost(gangway.position[2] + slab.size[0] / 2, bounds(dock)[2]);
  assert.ok(rise > 0 && rise / slab.size[0] < .08);
  const fingers = objects.filter(o => o.id.startsWith("marina-finger-"));
  assert.equal(fingers.length, 3);
  for (const finger of fingers) {
    almost(surface(finger), surface(dock));
    almost(bounds(finger)[2], bounds(dock)[3]);
  }
});

test("boats use close-up art at the dock and cheaper silhouettes across the basin", () => {
  const boat = byId("marina-moored-motor-yacht");
  const eye = distance => ({ x: bounds(boat)[1] + distance, y: -7, z: boat.position[2] });
  assert.ok(nearScenery(boat, eye(12), false, true));
  assert.ok(!nearScenery(boat, eye(98), false, true));
  assert.ok(nearScenery(boat, eye(98), true, true));
  assert.ok(nearScenery(boat, eye(170), false));
  assert.ok(!nearScenery(boat, eye(230), true));
});
