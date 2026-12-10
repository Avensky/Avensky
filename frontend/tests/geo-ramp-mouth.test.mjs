import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { screenTracks } from "../scripts/review-905.mjs";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { syntheticRampMouth } from "../src/worldBuilder/roads/rampMouth.ts";
import { graphReachable, pathProfile } from "../src/worldBuilder/roads/regionalRoadNetwork.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const design = { movement: "diverge", mainLevel: 1, rampLevel: 1,
  permitted: true, taperM: 36, gradeAlongZ: .04 };

test("synthetic mouth rejects unresolved turns, level changes and excessive shared grade", () => {
  for (const change of [{permitted:false}, {permitted:undefined}, {movement:"both"},
    {mainLevel:0}, {mainLevel:undefined,rampLevel:undefined}, {mainLevel:.5,rampLevel:.5},
    {gradeAlongZ:Infinity}, {taperM:0}])
    assert.throws(() => syntheticRampMouth({...design, ...change}), /movement|levels|taper/);
  for (const gradeAlongZ of [.091, -.091])
    assert.throws(() => syntheticRampMouth({...design, gradeAlongZ}), /steep_grade/);
});

function review(movement, taperM) {
  const merge = movement === "merge";
  const {network, navigation, pavement} = syntheticRampMouth({...design, movement, taperM});
  const [common, main, ramp] = network.links;
  assert.equal(validateTerrain(pavement.terrain), 26);
  assert.equal(buildDrivingMap([pavement]).lanes.length, 0);
  assert.equal(graphReachable(network, merge ? common.to : common.from, merge).size, 4);
  assert.equal(graphReachable(network, merge ? common.to : common.from, !merge).size, 1);
  assert.ok(pathProfile(ramp.path).maxGrade <= .040001);
  const offsets = ramp.path.map(p => p[0]);
  assert.equal(Math.abs(offsets.at(-1)-offsets[0]), ramp.widthM);
  const angles = offsets.slice(1).map((x,i) => {
    assert.ok(x < offsets[i]);
    return Math.atan((offsets[i]-x) / Math.abs(ramp.path[i+1][2]-ramp.path[i][2])) * 180/Math.PI;
  });

  const {lanes} = buildDrivingMap(navigation);
  assert.equal(lanes.length, 14);
  const transitions = [], yields = [];
  let probes = 0, maxErrorM = 0;
  const world = makeWorld({objects:[pavement]});
  function check(points) {
    const result = screenTracks(world, points, [pavement.id]);
    assert.equal(result.missing, 0, JSON.stringify(result.firstMissing));
    probes += result.probes;
    maxErrorM = Math.max(maxErrorM, result.maxErrorM);
  }
  try {
    for (const lane of lanes) {
      assert.equal(lane.start.z > lane.end.z, merge);
      check([lane.start, lane.end]);
      for (const next of lane.next) {
        const target = lanes[next];
        transitions.push([lane.road, target.road]);
        check([lane.end, ...laneTurn(lane, target)]);
      }
      for (const other of lane.yieldTo ?? []) yields.push([lane.road, lanes[other].road]);
    }
  } finally {
    world.free();
  }
  assert.equal(transitions.length, 13);
  assert.deepEqual(transitions.filter(([a,b]) => a !== b).sort(),
    [main, ramp].map(link => merge ? [link.id, common.id] : [common.id, link.id]).sort());
  assert.deepEqual(yields, merge ? [[ramp.id, main.id]] : []);
  const closed = buildDrivingMap(navigation, new Set([ramp.id])).lanes;
  assert.equal(closed.length, 2);
  assert.equal(closed.flatMap(lane => lane.next).length, 1);
  assert.ok(maxErrorM < .01);
  return { movement, taperM, probes, maxErrorM, peakDegrees: Math.max(...angles) };
}

for (const movement of ["merge", "diverge"]) {
  test("synthetic right-hand " + movement + " keeps both directed paths supported across the taper", async t => {
    await RAPIER.init();
    const short = review(movement, 36), long = review(movement, 72);
    t.diagnostic(JSON.stringify([short,long]));
    assert.ok(long.peakDegrees < .52 * short.peakDegrees);
    assert.ok(long.maxErrorM < short.maxErrorM);
  });
}
