import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { scenicCourse, scenicRoutes } from "../previews/scenicDrive.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";

const installed = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
const {objects} = JSON.parse(readFileSync(installed)).authored_layout;
const routes = scenicRoutes(objects);
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

test("every installed road contributes its surveyed sockets to one connected drive network", () => {
  assert.ok(routes.has("sd-city-market") && routes.has("sd-foothills") && routes.has("sd-summit"));
  const sockets = new Map();
  let total = 0;
  for (const [id, route] of routes) {
    assert.ok(route.name.trim());
    const course = scenicCourse(route.pieces);
    assert.ok(course?.length > 3, id);
    total += route.pieces.size;
    let previous;
    for (let i = 0; i < route.pieces.size; i++) {
      const {a, b} = excavationRun(route.pieces.get(i));
      if (previous) assert.ok(distance(previous, a) < .15, id);
      previous = b;
      for (const point of [a, b]) {
        const key = point.map(v => Math.round(v * 100)).join(",");
        if (!sockets.has(key)) sockets.set(key, new Set());
        sockets.get(key).add(id);
      }
    }
  }
  assert.equal(total, objects.filter(o => o.piece === "excavated-road").length);
  const neighbors = new Map([...routes.keys()].map(id => [id, new Set()]));
  for (const sharing of sockets.values()) for (const id of sharing) {
    for (const other of sharing) neighbors.get(id).add(other);
  }
  const reached = new Set(["sd-city-market"]);
  for (const id of reached) for (const next of neighbors.get(id)) reached.add(next);
  assert.equal(reached.size, routes.size);
});

test("the camera stays on the right side of level and graded slabs with a forward view at either end", () => {
  for (const [id, {pieces}] of routes) {
    const course = scenicCourse(pieces);
    let chainage = 0;
    for (let i = 0; i < pieces.size; i++) {
      const {a, b, width} = excavationRun(pieces.get(i));
      const length = distance(a, b), mid = chainage + length / 2;
      chainage += length;
      if (mid > course.length) continue;
      const [x, y, z] = course.station(mid).eye;
      const dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz);
      const across = (-(x - (a[0]+b[0])/2)*dz + (z - (a[2]+b[2])/2)*dx)/run;
      const height = y - (a[1]+b[1])/2;
      assert.ok(across > 1 && across < width/2-.5, `${id} slab ${i} offset ${across}`);
      assert.ok(height >= 1 && height <= 2, `${id} slab ${i} clearance ${height}`);
    }
    assert.deepEqual(course.station(-1000), course.station(0));
    assert.deepEqual(course.station(course.length+1000), course.station(course.length));
    for (const metres of [0, course.length]) {
      const {eye, target} = course.station(metres);
      assert.ok(distance(eye, target) >= 2.5, id);
      const delta = metres === 0 ? .1 : -.1;
      const nearby = course.station(metres+delta).eye;
      const forward = target.reduce((sum, v, i) => sum + (v-eye[i])*(nearby[i]-eye[i])/delta, 0);
      assert.ok(forward > 0, id);
    }
  }
});

test("stepping the camera through each route and junction produces finite, continuous motion", () => {
  for (const [id, {pieces}] of routes) {
    const course = scenicCourse(pieces);
    let metres = 0;
    for (let i = 0; i < pieces.size; i++) {
      const {a, b} = excavationRun(pieces.get(i));
      metres += distance(a, b);
      const lo = course.station(metres-.05), hi = course.station(metres+.05);
      assert.ok([...lo.eye, ...lo.target, ...hi.eye, ...hi.target].every(Number.isFinite), id);
      assert.ok(distance(lo.eye, hi.eye) < .25 && distance(lo.target, hi.target) < .25, id);
    }
  }
});

test("saved routes with a missing index, a moved deck or an absent solid floor cannot be driven", () => {
  const {pieces} = routes.get("sd-city-market");
  const index = Math.floor(pieces.size/2);
  const middle = pieces.get(index);
  const missing = new Map(pieces);
  missing.delete(index);
  assert.equal(scenicCourse(missing), undefined);
  const moved = new Map(pieces).set(index, {...middle, position: middle.position.map((v, i) => i === 0 ? v+5 : v)});
  assert.equal(scenicCourse(moved), undefined);
  assert.equal(scenicCourse(new Map(pieces).set(index, {...middle, parts: []})), undefined);
});
