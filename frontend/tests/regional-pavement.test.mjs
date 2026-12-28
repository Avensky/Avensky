import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { finishPavement } from "../src/world/regionalPavement.ts";

function strip(layer, minX, maxX, minZ, maxZ, h = 0, grade = 0) {
  const geometry = new BufferGeometry();
  const xyz = [[minX,minZ], [minX,maxZ], [maxX,maxZ], [maxX,minZ]]
    .flatMap(([x,z]) => [x, h + z * grade, z]);
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setIndex([0,1,2,0,2,3]);
  return { layer, geometry };
}

const points = piece => piece.geometry.getAttribute("position");

test("near-grade dirt sits below the pavement without disturbing a hill, apron edge or overpass", () => {
  const ground = strip(1,-2,2,6,10,.16);
  const hill = strip(1,-2,2,6,10,5);
  const outside = strip(1,7,8,6,10,.16);
  const road = strip(2,-4,4,0,52);
  const bridge = strip(2,-4,4,0,52,8);
  const layers = finishPavement([ground,hill,outside,road,bridge]);
  assert.ok(points(ground).getY(1) < -.05);
  assert.equal(points(hill).getY(0),5);
  assert.ok(points(outside).getY(0) > .15);
  assert.equal(points(road).getY(1),0);
  assert.equal(points(bridge).getY(1),8);
  const yellow = points(layers.find(l => l.layer === 4));
  const levels = new Set();
  for (let i=0; i<yellow.count; i++) {
    assert.ok(Math.abs(yellow.getX(i)) < .21);
    levels.add(Math.round(yellow.getY(i)));
  }
  assert.deepEqual([...levels].sort(), [0,8]);
});

test("estimated lines follow a grade and never paint through a break or along end caps", () => {
  const layers = finishPavement([strip(2,-4,4,-32,-12,0,.04),strip(2,-4,4,0,20,0,.04)]);
  for (const kind of [3,4]) {
    const p = points(layers.find(l => l.layer === kind));
    assert.ok(p.count > 0);
    for (let i=0; i<p.count; i++) {
      const z = p.getZ(i);
      assert.ok(z <= -12 || z >= 0);
      assert.ok(Math.abs(p.getY(i) - z*.04 - .025) < .001);
      assert.ok(kind === 3 ? Math.abs(p.getX(i)) > 3.6 : Math.abs(p.getX(i)) < .21);
    }
  }
});

test("wide east-west pavement gets intermittent dividers, with no yellow centerline", () => {
  const layers = finishPavement([strip(2,-40,40,-7,7)]);
  assert.equal(layers.some(l => l.layer === 4),false);
  const p = points(layers.find(l => l.layer === 3));
  const painted = new Set();
  for (let i=0; i<p.count; i++) if (Math.abs(p.getZ(i)) < 5) painted.add(p.getX(i));
  assert.ok(painted.has(-10) && painted.has(2));
  assert.ok(!painted.has(-5) && !painted.has(6));
});

test("preserve authored paint, skip bare dirt and avoid duplicate estimates", () => {
  const road = strip(2,-4,4,0,50);
  const white = strip(3,-.1,.1,0,50,.03);
  assert.equal(finishPavement([road,white]).length,2);
  assert.equal(finishPavement([strip(1,-4,4,0,50)]).length,1);
  const layers = finishPavement([road]);
  assert.equal(finishPavement(layers).length,3);
});

test("authored dashes mask only their own pavement, including gaps between dashes", () => {
  const roads = [strip(2,-4,4,0,100), strip(2,8,16,0,100), strip(2,-4,4,0,100,7)];
  const dashes = [30,40,50].map(z => strip(3,-.1,.1,z,z+3,.025));
  const result = finishPavement([...roads, ...dashes]);
  const yellow = points(result.find(l => l.layer === 4));
  const present = new Set();
  for (let i=0; i<yellow.count; i++) {
    const z = yellow.getZ(i);
    if (z < 30 || z > 53) {
      if (yellow.getY(i) < 1 && yellow.getX(i) < 4) present.add("beyond");
      continue;
    }
    if (yellow.getX(i) > 8) present.add("parallel");
    else if (yellow.getY(i) > 6) present.add("upper");
    else present.add("duplicate");
  }
  assert.deepEqual([...present].sort(), ["beyond","parallel","upper"]);
  assert.ok(dashes.every(part => result.includes(part)));
  const count = result.length;
  assert.equal(finishPavement(result).length,count);
});

test("a short wide strip retains both edges at the middle without painting its ends across the lanes", () => {
  const layers = finishPavement([strip(2,-10,10,0,24)]);
  const white = points(layers.find(l => l.layer === 3));
  const edges = new Set();
  for (let i=0; i<white.count; i++) {
    if (Math.abs(white.getX(i)) > 9.5) edges.add(white.getZ(i));
  }
  for (let z=0; z<24; z++) assert.ok(edges.has(z));
});

test("a 28 m freeway gets dashed dividers while a square paved area is left clear", () => {
  const freeway = finishPavement([strip(2,-14,14,0,100)]);
  const p = points(freeway.find(l => l.layer === 3));
  let interior = false;
  for (let i=0; i<p.count; i++) if (Math.abs(p.getX(i)) < 12) interior = true;
  assert.ok(interior);
  assert.equal(finishPavement([strip(2,-14,14,0,28)]).length,1);
});
