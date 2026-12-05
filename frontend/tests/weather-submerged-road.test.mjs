import assert from "node:assert/strict";
import test from "node:test";
import { cameraWater, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { cameraGround } from "../src/utils/cameraGround.ts";
import { swellHeight } from "../src/world/coastalWaves.ts";

function tunnel() {
  // Same inclined tunnel and non-zero grid origin as the Coast regression.
  const slab = (piece, y) => ({
    piece, solid: true, yaw: -90, position: [0, y, 0], size: [80, 2, 10],
    parts: [{ shape: "box", position: [0, .125, 0], size: [1, .25, 1], rise: 4 }],
  });
  return {
    surface: { road_y: 0 }, layout: { kind: "fixed_grid", origin: [1, -1] }, cell: [200, 200],
    authored_layout: { repeat: false, objects: [
      { piece: "coastal-water-visual", yaw: 0, position: [0, -12, 0], size: [120, 4, 48] },
      slab("excavated-road", -24.5), slab("excavated-tunnel-roof", -18),
    ] },
  };
}

test("underwater fog and audio stay outside the sloping bore without suppressing the sea above", () => {
  const map = tunnel(), submerged = cameraWater(map).submergedAt;
  assert.equal(submerged(200, -17, -180), false);
  assert.equal(submerged(200, -17, -220), true);
  assert.equal(submerged(206, -21, -180), true);
  assert.equal(submerged(200, -23, -180), true);
  assert.equal(submerged(200, -9, -180), true);
  assert.equal(submerged(200, -20, -170), false);
  assert.equal(waterSurfaceAt(map.authored_layout.objects, 0, 20), -8);
  const level = -8 + swellHeight(200, -180, 140);
  assert.equal(submerged(200, level - .26, -180, 140), true);
  assert.equal(submerged(200, level - .24, -180, 140), false);
});

test("an open trench, scenery, a roof above water or an unsupported ceiling cannot drain a lake", () => {
  for (const change of [
    (road, roof) => { roof.solid = false; },
    (road, roof) => { roof.parts[0].solid = false; },
    (road, roof) => { roof.position[1] = 2; },
    (road, roof) => { roof.destruction = { enabled: true }; },
    road => { road.solid = false; },
    road => { road.position[1] -= 30; },
  ]) {
    const map = tunnel(), [lake, road, roof] = map.authored_layout.objects;
    lake.piece = "excavated-water";
    change(road, roof);
    assert.equal(cameraWater(map).submergedAt(200, -17, -180), true);
  }
});

test("chase cameras follow the cut and bore while exterior cameras remain above water", () => {
  const map = tunnel();
  assert.equal(cameraGround(map, 200, -180, -17), -22 + .35);
  assert.equal(cameraGround(map, 200, -170, -20), -21 + .35);
  assert.equal(cameraGround(map, 206, -180, -17), .35);
  map.authored_layout.ground = false;
  assert.equal(cameraGround(map, 200, -180, -9), -8 + .35);
  assert.equal(cameraGround(map, 200, -180, -17), -22 + .35);
});
