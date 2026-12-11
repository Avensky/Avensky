import test from "node:test";
import assert from "node:assert/strict";
import { buildCandidate } from "../scripts/ysidro-mouth-candidate.mjs";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";

function pavement(id,x,z,y) {
  return terrainPatch(id,id,[[[x-5,y,z+5],[x-5,y,z-5]],[[x+5,y,z+5],[x+5,y,z-5]]],
    "#474c4d","terrain-grid","firm");
}

test("a tangent departure preserves its two ties and reports an intervening rail", () => {
  const points = [];
  points[12] = {x:-2,z:0};
  points[13] = {x:-1,z:0};
  points[14] = {x:0,z:0};
  points[47] = {x:-27,z:-52};
  points[48] = {x:-27,z:-53};
  const objects = [pavement("bi-internacional-deck-1",0,0,15),pavement("bi-ysidro-port-0",-27,-52,10)];
  const clear = buildCandidate(points,objects);
  assert.ok(clear.peakGrade > 0 && clear.peakGrade < 0.115);
  assert.deepEqual(clear.conflicts,[]);
  assert.equal(clear.mesh.terrain.traffic,"one-way");
  const y = p => clear.mesh.position[1] + clear.mesh.size[1]*p[1];
  assert.ok(Math.abs(y(clear.mesh.terrain.points[0])-15) < 0.001);
  assert.ok(Math.abs(y(clear.mesh.terrain.points.at(-1))-10) < 0.001);
  const rail = pavement("test-parapet",14,-3,15.5);
  const blocked = buildCandidate(points,[...objects,rail]);
  assert.deepEqual(blocked.conflicts.map(c => c.id),[rail.id]);
});
