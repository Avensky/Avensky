import assert from "node:assert/strict";
import test from "node:test";
import { regionalRelief } from "../src/worldBuilder/generation/regionalRelief.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";

const bounds = { x0: 0, x1: 496, z0: 0, z1: 436 };
const region = {
  bounds, prefix: "demo", xCuts: [], zCuts: [], openings: [], roads: [],
  elevation: (x,z) => 14 + 8*Math.sin(x/28)*Math.cos(z/35), water: () => false,
};
const detail = {x0: 140, x1: 350, z0: 120, z1: 315, spacing: 18};

test("a finer area shares the complete outer edge with coarse relief and replaces its footprint exactly once", () => {
  const coarse = landSurvey(regionalRelief(region).land);
  const {land} = regionalRelief({...region, detail});
  const mixed = landSurvey(land);
  for (let x=124; x<=372; x+=2) for (const z of [109,327])
    assert.ok(Math.abs(mixed(x,z)-coarse(x,z)) < .0001);
  for (let z=109; z<=327; z+=2) for (const x of [124,372])
    assert.ok(Math.abs(mixed(x,z)-coarse(x,z)) < .0001);
  for (const [x,z] of [[35,50],[95,181],[442,145],[265,400]])
    assert.ok(Math.abs(mixed(x,z)-coarse(x,z)) < .0001);
  let area = 0;
  for (const patch of land) {
    const points = patch.terrain.points, indices = terrainIndices(patch.terrain);
    for (let i=0; i<indices.length; i+=3) {
      const [a,b,c] = indices.slice(i,i+3).map(j => points[j]);
      area += Math.abs((b[0]-a[0])*(c[2]-a[2]) - (c[0]-a[0])*(b[2]-a[2])) * patch.size[0] * patch.size[2]/2;
    }
  }
  assert.ok(Math.abs(area-496*436)<.001);
  assert.ok(Math.abs(mixed(241,219)-region.elevation(241,219)) < 1);
});

test("refinement preserves holes and rejects invalid or unbounded requests before dense sampling", () => {
  const opening={x0:170,x1:230,z0:175,z1:200};
  const {land} = regionalRelief({...region, openings:[opening], detail});
  const surface = landSurvey(land);
  assert.equal(surface(200,185), undefined);
  assert.ok(Number.isFinite(surface(168,185)));
  for (const changes of [{spacing:0}, {spacing:1e-12}, {x0:-1}, {z1:NaN}])
    assert.throws(() => regionalRelief({...region, detail:{...detail,...changes}}), /detail area/);
});
