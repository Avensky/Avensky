import test from "node:test";
import assert from "node:assert/strict";
import { partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { lakeAster } from "../src/worldBuilder/generation/lakeAster.ts";
import { pondGarden } from "../src/worldBuilder/generation/parkPond.ts";
import { riverValley, valleyMap } from "../src/worldBuilder/generation/riverValley.ts";
import { cameraWater, inlandWaterSurface, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";

test("rendered lake, pond and river surfaces sit on the swimming datum across tiled and moved placements", () => {
  for (const objects of [pondGarden("duck"), pondGarden("park"), lakeAster().objects, riverValley().objects]) {
    const water = objects.filter(o => o.parts.some(part => inlandWaterSurface(o, part)));
    assert.deepEqual(water, objects.filter(o => o.piece === "excavated-water"));
    assert.ok(water.length > 1);
    for (const row of water) {
      const moved = {...row, id:"land-1-" + row.id, yaw:37,
        position:row.position.map((value, i) => value + [8, 4, -13][i])};
      const {position:[x,y,z], size} = partTransform(moved, moved.parts[0]);
      assert.ok(inlandWaterSurface(moved, moved.parts[0]));
      for (const seconds of [0, 13, 120]) {
        assert.ok(Math.abs(waterSurfaceAt([moved], x, z, seconds) - (y + size[1]/2)) < 1e-6);
      }
    }
  }
});

test("river immersion follows the flat channel through time while keeping the bridge dry",()=>{
  const doc=riverValley(), map=valleyMap(doc), physical=cameraWater(map);
  const water=doc.objects.filter(o=>o.piece==="excavated-water");
  for (const row of water) {
    const [x,,z]=row.position;
    for (const seconds of [0,13,120]) {
      assert.equal(waterSurfaceAt(water,x,z,seconds),0);
      assert.equal(physical.submergedAt(x,-.30,z,seconds),true);
      assert.equal(physical.submergedAt(x,-.20,z,seconds),false);
    }
  }
  for (const road of doc.objects.filter(o=>o.piece==="excavated-road")) {
    const {position:[x,y,z],size}=partTransform(road,road.parts[0]);
    assert.equal(physical.submergedAt(x,y+size[1]/2+.5,z,13),false);
  }
});

test("solid edits, coastal waves and extra authored parts retain their original materials", () => {
  const row = colliderBox("water", "excavated-water", [0,0,0], [10,.04,2], "#42696e", 0, false);
  const part = row.parts[0], detail = {...part, color:"#f6c85c"};
  assert.equal(inlandWaterSurface({...row,solid:true}, part), false);
  assert.equal(inlandWaterSurface({...row,piece:"coastal-water-visual"}, part), false);
  assert.equal(inlandWaterSurface({...row,parts:[part,detail]}, detail), false);
});
