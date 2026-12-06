import test from "node:test";
import assert from "node:assert/strict";
import { partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { lakeAster } from "../src/worldBuilder/generation/lakeAster.ts";
import { pondGarden } from "../src/worldBuilder/generation/parkPond.ts";
import { inlandWaterSurface, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";

test("rendered lake and pond surfaces sit on the swimming datum across tiled and moved placements", () => {
  for (const objects of [pondGarden("duck"), pondGarden("park"), lakeAster().objects]) {
    const water = objects.filter(o => o.parts.some(part => inlandWaterSurface(o, part)));
    assert.deepEqual(water, objects.filter(o => o.piece === "excavated-water"));
    assert.ok(water.length > 1);
    for (const row of water) {
      const moved = {...row, id:"land-1-" + row.id, yaw:37,
        position:row.position.map((value, i) => value + [8, 4, -13][i])};
      const {position:[x,y,z], size} = partTransform(moved, moved.parts[0]);
      assert.ok(inlandWaterSurface(moved, moved.parts[0]));
      for (const seconds of [0, 13]) {
        assert.ok(Math.abs(waterSurfaceAt([moved], x, z, seconds) - (y + size[1]/2)) < 1e-6);
      }
    }
  }
});

test("solid edits, coastal waves and extra authored parts retain their original materials", () => {
  const row = colliderBox("water", "excavated-water", [0,0,0], [10,.04,2], "#42696e", 0, false);
  const part = row.parts[0], detail = {...part, color:"#f6c85c"};
  assert.equal(inlandWaterSurface({...row,solid:true}, part), false);
  assert.equal(inlandWaterSurface({...row,piece:"coastal-water-visual"}, part), false);
  assert.equal(inlandWaterSurface({...row,parts:[part,detail]}, detail), false);
});
