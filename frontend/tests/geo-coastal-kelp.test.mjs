import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildKelpBed, laJollaKelpBeds } from "../src/world/coastalKelp.ts";
import { isRegionalWater, oceanHorizon } from "../src/world/regionalSurfaceGeometry.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { ground } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";

const map = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url)));
const water = oceanHorizon(map.authored_layout.objects.filter(isRegionalWater));

test("roots stay on the outer La Jolla shelf and the canopy stays on its rendered wave triangle", () => {
  for (const bed of laJollaKelpBeds) {
    const { geometry, knots, roots } = buildKelpBed(bed, water);
    assert.ok(roots.length >= 5);
    for (const [x,z] of roots) {
      assert.ok(x < -1150 && z < -1650 && ground(x,z) <= -1.5);
      assert.ok(water.some(({position,size}) => Math.abs(x-position[0]) <= size[0]/2 && Math.abs(z-position[2]) <= size[2]/2));
    }
    const {position,kelpKnots,kelpWeights} = geometry.attributes;
    assert.ok(knots.length < 128 && geometry.index.count < 70000);
    for (let i=0; i<position.count; i++) {
      const ids = [kelpKnots.getX(i),kelpKnots.getY(i),kelpKnots.getZ(i)];
      const w = [kelpWeights.getX(i),kelpWeights.getY(i),kelpWeights.getZ(i)];
      assert.ok(ids.every(id => Number.isInteger(id) && id >= 0 && id < knots.length));
      assert.ok(w.every(v => v >= -1e-6 && v <= 1.000001));
      if (position.getY(i) < -2.75) assert.deepEqual(w,[0,0,0]);
      if (position.getY(i) <= 0) continue;
      assert.ok(Math.abs(w[0]+w[1]+w[2]-1) < .00001);
      for (const [axis,world] of [[0,bed.x+position.getX(i)],[1,bed.z+position.getZ(i)]])
        assert.ok(Math.abs(world - ids.reduce((v,id,n) => v+knots[id][axis]*w[n],0)) < .001);
    }
    geometry.dispose();
  }
});

test("removing the water removes its habitat", () => {
  const {geometry,roots} = buildKelpBed(laJollaKelpBeds[0], []);
  assert.equal(roots.length,0);
  assert.equal(geometry.index.count,0);
  geometry.dispose();
});

test("the cove shoreline covers submerged corners between the old cell centres and the beach", () => {
  const groundAt = landSurvey(map.authored_layout.objects);
  let samples = 0;
  for (let z = -1895; z <= -1865; z+=1) for (let x = -1178; x <= -1145; x+=1) {
    if (groundAt(x,z) >= -.02) continue;
    samples++;
    assert.ok(water.some(t => Math.abs(x-t.position[0]) <= t.size[0]/2 && Math.abs(z-t.position[2]) <= t.size[2]/2));
  }
  assert.ok(samples > 300);
});
