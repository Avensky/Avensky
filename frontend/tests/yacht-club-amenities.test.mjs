import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText, partTransform, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { cutYachtClubPoolGround, yachtClubAmenities } from "../src/worldBuilder/generation/yachtClubAmenities.ts";

const groups = yachtClubAmenities(), objects = groups.flatMap(g => g.pieces);
const byId = id => { const o = objects.find(o => o.id === "club-amenity-" + id); assert.ok(o, id); return o; };
const solidParts = items => items.flatMap(o => !o.solid ? [] : o.parts.filter(p => p.solid !== false).map(p => ({ ...partTransform(o, p), id: o.id })));
const solids = solidParts(objects);
const near = (a, b, message = "height") => assert.ok(Math.abs(a - b) < .00001, `${message}: ${a} / ${b}`);
function local(part, x, z) {
  const c = Math.cos(part.yaw), s = Math.sin(part.yaw), dx = x - part.position[0], dz = z - part.position[2];
  return [c * dx - s * dz, s * dx + c * dz];
}
function inside(part, x, z, margin = 0) {
  const [a, b] = local(part, x, z);
  return Math.abs(a) <= part.size[0] / 2 + margin && Math.abs(b) <= part.size[2] / 2 + margin;
}
function blockers([x, y, z], radius = .28, parts = solids) {
  return parts.filter(p => {
    if (p.position[1] + p.size[1] / 2 <= y + .055 || p.position[1] - p.size[1] / 2 >= y + 1.85) return false;
    const [a, b] = local(p, x, z), dx = Math.max(0, Math.abs(a) - p.size[0] / 2), dz = Math.max(0, Math.abs(b) - p.size[2] / 2);
    return Math.hypot(dx, dz) < radius;
  });
}
function supported([x, y, z], parts = solids) {
  return parts.some(p => inside(p, x, z, .000001) && Math.abs(p.position[1] + p.size[1] / 2 - y) < .00001);
}
function walk(points, parts = solids) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / .15);
    for (let k = 0; k <= n; k++) {
      const p = a.map((v, j) => v + (b[j] - v) * k / n);
      assert.ok(supported(p, parts), "continuous floor at " + p);
      assert.deepEqual(blockers(p, .28, parts).map(p => p.id), [], "walk capsule clear at " + p);
    }
  }
}

test("amenities save as editable native physical geometry and use registered furnishing IDs", () => {
  const doc = { ...emptyLayout("coastal_district"), objects, groups: groups.map(g => ({
    id: g.id, name: g.name, kind: "district", parentId: null, objectIds: g.pieces.map(o => o.id),
  })) };
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
  assert.equal(new Set(groups.flatMap(g => g.pieces.map(o => o.id))).size, objects.length);
  for (const o of objects.filter(o => /^(stage-|harbor-)/.test(o.piece))) assert.ok(pieceById(o.piece), o.piece);
  assert.ok(objects.every(o => !o.locked), "each component remains editable");
  assert.deepEqual(yachtClubAmenities(), groups, "reproducible authoring without shared mutable parts");
});

test("a walking capsule reaches the gallery, dining room and every shower through actual open doorways", () => {
  walk([[-55,.5,-62],[-55,.5,-40],[-55,.5,-29],[-55,.5,-25],[-24,.5,-25]]);
  walk([[-55,.5,-40],[-42,.5,-40],[-42,.5,-37]]);
  for (const x of [-73.9,-70.5,-67.1,-63.7])
    walk([[-55,.5,-40],[-65,.5,-40],[-65,.5,-48.5],[x,.5,-48.5],[x,.5,-54.4]]);
  assert.ok(blockers([-76,.5,-40]).length, "west exterior really collides");
  assert.ok(blockers([-34,.5,-40]).length, "east exterior really collides");
  assert.ok(blockers([-70,.5,-45]).length, "privacy partition is physical away from its door");
  assert.ok(blockers([-72.2,.5,-53]).length, "shower divider is physical");
});

test("pool excavation removes turf above the basin without changing supported shore outside it", () => {
  const shore = terrainPatch("club-shore", "Club grounds", [[[-198,.44,-80],[198,.44,-80]],
    [[-198,.44,-15],[198,.44,-15]]], "#84946f", "terrain-grid", "grass");
  const snapshot = structuredClone(shore), cut = cutYachtClubPoolGround(shore), survey = landSurvey(cut);
  assert.deepEqual(shore, snapshot, "the source placement remains unchanged");
  for (let x = 50.2; x < 74; x += 1.7) for (let z = -49.8; z < -40; z += 1.3)
    assert.equal(survey(x, z), undefined, "no turf inside swimming basin at " + [x,z]);
  for (const [x,z] of [[-190,-79],[-55,-62],[48,-45],[76,-45],[62,-53],[62,-37],[190,-16]]) near(survey(x,z),.44);
  const sloped = structuredClone(shore); sloped.terrain.points[2][1] = .4;
  assert.throws(() => cutYachtClubPoolGround(sloped), /graded shore/);
  assert.throws(() => cutYachtClubPoolGround({...shore,yaw:5}), /original rectangular/);
  const water = byId("pool-water");
  assert.equal(water.solid, false);
  near(waterSurfaceAt([water],62,-45),.36);
  const bottom = byId("pool-floor"); near(bottom.position[1] + bottom.size[1],-.85);
  assert.ok(!objects.some(o => o.piece === "stage-prop-59"), "no solid whole-pool catalog proxy over the hole");
});

test("the pool has a usable terrace gate, broad descending steps and a continuous real basin floor", () => {
  walk([[30,.5,-33],[47,.5,-33],[47,.5,-45],[49.6,.5,-45]]);
  const heights = [.5];
  for (let i = 0; i < 6; i++) {
    const p = [50.3 + i * .6, .5 - (i + 1) * .225, -45];
    assert.ok(supported(p), "supported pool tread " + i);
    assert.deepEqual(blockers(p), [], "head/body clearance on pool tread " + i);
    heights.push(p[1]);
  }
  for (let i = 1; i < heights.length; i++) near(heights[i-1]-heights[i],.225,"pool step rise");
  walk([[53.6,-.85,-45],[70,-.85,-45],[70,-.85,-48]]);
  assert.ok(blockers([44,.5,-45]).length, "pool fence blocks entry away from the open gate");
  assert.deepEqual(blockers([44,.5,-33]), [], "pool gate is not a hidden collider");
});

test("the tennis gate, both playing halves and sailing school reach the promenade without crossing hit boundaries", () => {
  walk([[90.5,.5,-25],[90.5,.5,-42],[105,.5,-42],[105,.5,-53],[130,.5,-53],[130,.5,-42]]);
  assert.ok(blockers([116.5,.5,-42]).some(o => o.id.endsWith("tennis-net")), "the net blocks a direct walk");
  assert.ok(blockers([96,.5,-50]).length, "fence outside the gate has a hit boundary");
  walk([[-118,.5,-16],[-118,.5,-25],[-140,.5,-25],[-140,.5,-40],[-155,.5,-40],[-155,.5,-46]]);
  assert.ok(blockers([-158,.5,-55.7]).length, "boathouse back wall collides");
});

test("new physical obstacles preserve the public drive and central yacht passenger aisle", () => {
  for (let x = -188; x <= 188; x += 2) for (const z of [-74,-70,-66])
    assert.deepEqual(blockers([x,.5,z]), [], "drive clearance " + [x,z]);
  for (let z = -62; z <= -15; z += 1) for (const x of [-6,0,6])
    assert.deepEqual(blockers([x,.5,z]), [], "passenger aisle " + [x,z]);
  for (const p of solids) {
    const c=Math.abs(Math.cos(p.yaw)),s=Math.abs(Math.sin(p.yaw));
    const hx=(c*p.size[0]+s*p.size[2])/2, hz=(s*p.size[0]+c*p.size[2])/2;
    assert.ok(p.position[0]-hx>=-198 && p.position[0]+hx<=198,p.id+" supported in grounds X");
    assert.ok(p.position[2]-hz>=-80 && p.position[2]+hz<=-15+.00001,p.id+" supported in grounds Z");
  }
});

test("adjacent level floors and pool coping do not create duplicate contact planes", () => {
  const floors = solids.filter(p => Math.abs(p.position[1] + p.size[1]/2 - .5) < .00001 && p.size[0] > .1 && p.size[2] > .1);
  for (let i=0;i<floors.length;i++) for (const b of floors.slice(i+1)) {
    const a=floors[i];
    assert.equal(a.yaw,0); assert.equal(b.yaw,0);
    const overlapX=Math.min(a.position[0]+a.size[0]/2,b.position[0]+b.size[0]/2)-Math.max(a.position[0]-a.size[0]/2,b.position[0]-b.size[0]/2);
    const overlapZ=Math.min(a.position[2]+a.size[2]/2,b.position[2]+b.size[2]/2)-Math.max(a.position[2]-a.size[2]/2,b.position[2]-b.size[2]/2);
    assert.ok(overlapX<=.00001 || overlapZ<=.00001, `${a.id} and ${b.id}: coplanar ${overlapX} × ${overlapZ}`);
  }
});

test("the integrated landing keeps its existing scenery out of the new room and pool routes", async () => {
  const { yachtClubLanding } = await import("../src/worldBuilder/generation/yachtClubLanding.ts");
  const doc = yachtClubLanding(17), parts = solidParts(doc.objects);
  walk([[-55,.5,-62],[-55,.5,-40],[-55,.5,-25],[-24,.5,-25]], parts);
  walk([[30,.5,-33],[47,.5,-33],[47,.5,-45],[49.6,.5,-45]], parts);
  walk([[90.5,.5,-25],[90.5,.5,-42],[105,.5,-42],[105,.5,-53],[130,.5,-53]], parts);
  const turf = landSurvey(doc.objects.filter(o => o.terrain?.surface === "grass"));
  assert.equal(turf(62,-45), undefined, "integrated generator actually excavates the pool");
  for (const palm of doc.objects.filter(o => o.id.startsWith("club-palm-"))) {
    const [x,,z] = palm.position;
    assert.ok(x < -79 || x > -31 || z < -59 || z > -30, palm.id + " clears clubhouse roofs");
  }
});
