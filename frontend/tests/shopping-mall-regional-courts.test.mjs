import test from "node:test";
import { newModel } from "../src/worldBuilder/models/modelCatalog.ts";
import { shoppingMallAssets } from "../src/worldBuilder/models/shoppingMallCatalog.ts";
import assert from "node:assert/strict";
import { regionalCourts } from "../src/worldBuilder/generation/regionalCourts.ts";
import { courtTemplate, storey, parkingCount } from "../src/worldBuilder/generation/courtGeometry.ts";
import { courtCapacity, placeCourt } from "../src/worldBuilder/generation/placeCourt.ts";
import { emptyLayout, layoutJSON, parseLayoutText, MAX_LAYOUT_PARTS, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";

// Offline design check only. Sample the tops of authored walking surfaces at
// half-metre intervals and reject occupied headroom with a 35 cm body margin.
// Independent of the symbolic grid. Slopes use actual per-part rise.
function visit(court, edge, startX = 0, startZ = edge + 12) {
  const cells = new Map();
  const stride = 512;
  const key = (x, z) => Math.floor(x * 2) + Math.floor(z * 2) * stride;
  const solids = [];
  for (const item of court.objects) {
    if (!item.solid) continue;
    for (const part of item.parts) {
      if (part.solid === false) continue;
      const { position: [x, y, z], size: [w, h, d], yaw } = partTransform(item, part);
      const across = Math.abs(Math.sin(yaw)) > .5;
      const dx = (across ? d : w) / 2, dz = (across ? w : d) / 2;
      const slope = (part.rise ?? 0) * item.size[1] / w;
      const top = (u, v) => y + h / 2 + slope * ((u - x) * Math.cos(yaw) - (v - z) * Math.sin(yaw));
      const surface = ["court-paving", "court-parking", "court-gallery", "court-landing",
        "court-approach", "court-ramp"].includes(item.piece) && h < .31;
      const roof = item.piece.startsWith("court-shop-") && h < .31 &&
        Math.abs(top(x, z) - item.position[1] - storey) < 1e-6;
      solids.push({ x, z, dx, dz, top, h, slope, surface: surface || roof });
    }
  }
  function scan(box, margin, fn) {
    const { x, z, dx, dz } = box;
    for (let i = Math.ceil((x - dx - margin) * 2 - .5); i + .5 < (x + dx + margin) * 2; i++) {
      for (let j = Math.ceil((z - dz - margin) * 2 - .5); j + .5 < (z + dz + margin) * 2; j++) {
        fn(i + stride * j, box.top(i / 2 + .25, j / 2 + .25));
      }
    }
  }
  for (const box of solids) if (box.surface) scan(box, 0, (k, y) => {
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push({ k, y, blocked: false, seen: false });
  });
  for (const box of solids) scan(box, .35, (k, y) => {
    const points = cells.get(k);
    if (!points) return;
    for (const p of points) if (y > p.y + .05 && y - box.h < p.y + 1.9) p.blocked = true;
  });
  const find = (x, y, z) => cells.get(key(x, z))?.find(p => Math.abs(y - p.y) < .05);
  const start = find(startX, 0, startZ);
  assert.ok(start && !start.blocked, "parking arrival");
  const queue = [start];
  start.distance = 0;
  start.seen = true;
  for (const p of queue) for (const offset of [-1, 1, -stride, stride]) {
    const candidates = cells.get(p.k + offset);
    if (!candidates) continue;
    for (const next of candidates) {
      if (next.blocked || next.seen || Math.abs(next.y - p.y) > .06) continue;
      queue.push(next);
      next.distance = p.distance + .5;
      next.seen = true;
    }
  }
  const distances = new Map();
  for (const bay of court.bays) {
    const a = bay.yaw * Math.PI / 180;
    for (const distance of [0, 5, 7]) {
      const point = find(bay.x + distance * Math.sin(a), bay.level * storey, bay.z + distance * Math.cos(a));
      if (distance === 0) distances.set(bay.id, point?.distance);
      assert.ok(point?.seen, court.name + " unreachable " + bay.id + " at " + distance);
    }
  }
  return distances;
}

test("Chula Vista cinema is reachable from each surface aisle without a garage", () => {
  const site = regionalCourts.find(s => s.id === "sd-chula-vista-center");
  const court = courtTemplate(site);
  assert.equal(parkingCount(site), 128);
  const theater = court.bays.find(b => b.tenant === "Bayfront Cinema");
  assert.equal(theater.level, 1);
  for (const z of [-46, -26, 78]) {
    const walk = visit(court, 66, 0, z);
    assert.ok(walk.get(theater.id) > 0 && walk.get(theater.id) < 230);
  }
});

test("direct parking ramps shorten gallery walks and either lower route works alone", () => {
  const sites = regionalCourts.filter(s => s.parkingRamp);
  assert.equal(sites.length, 6);
  for (const site of sites) {
    const edge = site.rows.length * 12 - 6;
    const court = courtTemplate(site);
    const rear = visit(courtTemplate({ ...site, parkingRamp: false }), edge);
    const both = visit(court, edge);
    const eastOnly = { ...court, objects: court.objects.filter(o => o.id !== "level-1-ramp") };
    const east = visit(eastOnly, edge);
    for (const bay of court.bays.filter(b => b.level > 0)) {
      assert.ok(both.get(bay.id) <= rear.get(bay.id) - 60, site.name + " lacks a shorter route");
      assert.equal(both.get(bay.id), east.get(bay.id));
    }
  }
});

test("all regional courts have distinct plans, fixed tenants and open routes from parking", () => {
  assert.equal(regionalCourts.length, 22);
  assert.equal(new Set(regionalCourts.map(s => s.id)).size, 22);
  assert.equal(new Set(regionalCourts.map(s => s.rows.join("/"))).size, 22);
  assert.ok(regionalCourts.every(site => site.id !== "sd-plaza-bonita"));
  let units = 0;
  for (const site of regionalCourts) {
    const court = courtTemplate(site);
    units += court.bays.length;
    assert.equal(new Set(court.bays.map(b => b.tenant)).size, court.bays.length);
    assert.ok(court.bays.some(b => b.tenant === site.signature[1]));
    assert.equal(new Set(court.objects.map(o => o.id)).size, court.objects.length);
    assert.ok(parkingCount(site) >= 16);
    assert.equal(court.objects.filter(o => o.name === site.title + " · " + site.landmark).length, 1);
    for (const ramp of court.objects.filter(o => o.piece === "court-ramp")) {
      const piers = court.objects.find(o => o.id === ramp.id.replace("-ramp", "-piers"));
      const deck = partTransform(ramp, ramp.parts[0]);
      for (const part of piers.parts) {
        const post = partTransform(piers, part);
        const along = (post.position[0] - deck.position[0]) * Math.cos(deck.yaw)
          - (post.position[2] - deck.position[2]) * Math.sin(deck.yaw);
        const underside = deck.position[1] - deck.size[1] / 2 +
          along / deck.size[0] * ramp.parts[0].rise * ramp.size[1];
        assert.ok(Math.abs(underside - post.position[1] - post.size[1] / 2) < 1e-6);
      }
    }
    for (const o of court.objects) {
      assert.ok(o.parts.length > 0 && o.parts.length <= 512);
      for (const p of o.parts) for (let axis = 0; axis < 3; axis++) {
        const radius = (p.size[axis] + (axis === 1 ? Math.abs(p.rise ?? 0) : 0)) / 2;
        assert.ok(p.size[axis] >= .001 && p.size[axis] <= 4);
        assert.ok(Math.abs(p.position[axis] - (axis === 1 ? .5 : 0)) + radius <= .500001,
          o.id + " exceeds bounds on " + axis);
      }
    }
    visit(court, site.rows.length * 12 - 6);
  }
  assert.equal(units, 383);
});

test("route checks catch blocked storefronts and broken upper links", () => {
  const site = regionalCourts[0], edge = site.rows.length * 12 - 6;
  const court = courtTemplate(site);
  const shop = court.objects.find(o => o.id === court.bays[0].id);
  shop.parts.push({ shape: "box", position: [0, .35, .43], size: [.3, .7, .04] });
  assert.throws(() => visit(court, edge), /unreachable/);
  const broken = courtTemplate(site);
  broken.objects = broken.objects.filter(o => o.piece !== "court-ramp");
  assert.throws(() => visit(broken, edge), /unreachable/);
});

test("rotated placement round-trips independently, preserving IDs, ownership and the base", () => {
  for (const site of regionalCourts) {
    const base = emptyLayout("binational_practice");
    const court = courtTemplate(site);
    const { layout, groupId } = placeCourt(base, court, null, [100, 2, -50], 90);
    assert.equal(base.objects.length, 0);
    assert.equal(layout.groups[0].id, groupId);
    assert.deepEqual(layout.groups[0].objectIds, layout.objects.map(o => o.id));
    assert.deepEqual(parseLayoutText(layoutJSON(layout)), layout);
    for (const [i, placed] of layout.objects.entries()) {
      const original = court.objects[i];
      const [x, y, z] = original.position;
      assert.equal(placed.id, groupId + "-" + original.id);
      assert.ok(Math.abs(placed.position[0] - (100 + z)) < 1e-6);
      assert.ok(Math.abs(placed.position[1] - (2 + y)) < 1e-6);
      assert.ok(Math.abs(placed.position[2] - (-50 - x)) < 1e-6);
    }
    const second = placeCourt(layout, court, groupId, [300, 0, 0], 0);
    assert.notEqual(second.groupId, groupId);
    assert.equal(second.layout.groups[1].parentId, groupId);
    assert.equal(second.layout.objects.length, layout.objects.length * 2);
  }
});

test("invalid coordinates, missing groups and insufficient headroom cannot commit", () => {
  const base = emptyLayout("binational_practice"), court = courtTemplate(regionalCourts[0]);
  assert.throws(() => placeCourt(base, court, null, [NaN, 0, 0], 0), /finite/);
  assert.throws(() => placeCourt(base, court, "missing", [0, 0, 0], 0));
  const template = court.objects[0];
  const full = { ...base, objects: Array.from({ length: MAX_LAYOUT_PARTS / 512 }, (_, i) =>
    ({ ...template, id: "part-" + i, parts: Array(512).fill(template.parts[0]) })) };
  assert.equal(courtCapacity(full, court).free, 0);
  assert.throws(() => placeCourt(full, court, null, [0, 0, 0], 0), /budget/);
  assert.equal(base.objects.length, 0);
});

test("reserve each active private mall group exactly once before and after hydration", () => {
  const asset = shoppingMallAssets[0];
  const original = asset.colliders;
  const base = emptyLayout("binational_practice");
  const court = courtTemplate(regionalCourts[0]);
  const model = newModel(asset), other = newModel(asset);
  other.collision.roof = false;
  base.objects = [model, other].map((m, i) => ({
    ...court.objects[0], id: "galleria-" + i, piece: "prefab-" + m.asset, model: m, parts: [],
  }));
  try {
    asset.colliders = [];
    assert.equal(courtCapacity(base, court).free, MAX_LAYOUT_PARTS - 5);
    asset.colliders = ["floor", "walls", "roof"].map(role => ({ role, vertices: [], indices: [] }));
    assert.equal(courtCapacity(base, court).free, MAX_LAYOUT_PARTS - 5);
  } finally {
    asset.colliders = original;
  }
});
