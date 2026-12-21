import test from "node:test";
import assert from "node:assert/strict";
import { approach, home, move, project, region } from "../src/worldBuilder/orbit/orbitCamera.ts";

test("SoCal-Baja stays on the visible face until rotated behind Earth", () => {
  assert.ok(project(home).visible);
  assert.equal(project({ ...home, lon: region.lon + Math.PI }).visible, false);
});

test("flight takes the short way around, centers the region and preserves the return camera", () => {
  const from = Object.freeze({ ...home, lon: region.lon + 8*Math.PI - .5 });
  assert.deepEqual(approach(from,0),from);
  assert.ok(Math.abs(approach(from,.5).lon-from.lon-.25)<1e-8);
  const pin = project(approach(from,1));
  assert.ok(pin.visible && Math.hypot(pin.x,pin.y)<1e-8);
  assert.equal(from.zoom,1);
});

test("orbit has bounded pitch and zoom, with lighter movement when zoomed in", () => {
  assert.equal(move(home,0,20,9).zoom,1.85);
  assert.equal(move(home,0,-20,.1).zoom,.82);
  assert.equal(move(home,0,-20).lat,-1.35);
  assert.equal(move(home,0,20).lat,1.35);
  assert.ok(move(home,.4,0).lon < move({...home,zoom:1.8},.4,0).lon);
});
