import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { screenTracks } from "../scripts/review-905.mjs";
import { buildDrivingMap, laneTurn } from "../src/navigation/lanes/drivingLanes.ts";
import { locateLane, lanePath } from "../src/navigation/lanes/laneRoute.ts";
import { validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { syntheticRampMouth } from "../src/worldBuilder/roads/rampMouth.ts";
import { pavementCrossings } from "../src/worldBuilder/roads/roadClearance.ts";
import { graphReachable, pathProfile } from "../src/worldBuilder/roads/regionalRoadNetwork.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const design = { movement: "diverge", mainLevel: 1, rampLevel: 1,
  permitted: true, taperM: 36, gradeAlongZ: .04, designHeightM: 0 };

test("synthetic mouth rejects unresolved turns, level changes and excessive shared grade", () => {
  for (const change of [{permitted:false}, {permitted:undefined}, {movement:"both"},
    {mainLevel:0}, {mainLevel:undefined,rampLevel:undefined}, {mainLevel:.5,rampLevel:.5},
    {gradeAlongZ:Infinity}, {taperM:0}])
    assert.throws(() => syntheticRampMouth({...design, ...change}), /movement|levels|taper/);
  assert.throws(() => syntheticRampMouth({...design, designHeightM:undefined}), /height/);
  assert.throws(() => syntheticRampMouth({...design, taperM:9000}), /budget/);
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

// Fixed heading per chord. Exercise only the authored rail solids, with
// synthetic envelopes and no tire forces, articulated trailer or suspension.
function sweep(world, a, b, width, length) {
  const velocity = {x:b.x-a.x, y:b.y-a.y, z:b.z-a.z};
  const yaw = Math.atan2(velocity.x, velocity.z) / 2;
  return world.castShape({x:a.x, y:a.y+.75, z:a.z},
    {x:0, y:Math.sin(yaw), z:0, w:Math.cos(yaw)}, velocity,
    new RAPIER.Cuboid(width/2, .55, length/2), 1, true);
}

test("graded shoulder panels cover both edges and clear synthetic car and truck sweeps", async t => {
  await RAPIER.init();
  for (const movement of ["merge","diverge"]) for (const taperM of [36,72]) {
    const {navigation, rails, pavement} = syntheticRampMouth({...design,movement,taperM});
    const {lanes} = buildDrivingMap(navigation);
    assert.equal(new Set(rails.map(r => r.id)).size, rails.length);
    const world = makeWorld({objects:rails});
    let rays = 0, sweeps = 0;
    try {
      // Check each shoulder independently at grade, including both sides
      // of the fork. Never credit the opposite edge or the ground.
      const points = pavement.terrain.points.map(p =>
        p.map((v,i) => v*pavement.size[i]+pavement.position[i]));
      for (let i=0; i<points.length-2; i++) {
        const a = points[i], b = points[i+2], sign = i%2 ? 1 : -1;
        const steps = Math.ceil((b[2]-a[2])/.1);
        for (let j=0; j<steps; j++) {
          const [x,y,z] = a.map((v,k) => v+(b[k]-v)*(j+.5)/steps);
          const ray = new RAPIER.Ray({x:x-sign, y:y+.7, z}, {x:sign,y:0,z:0});
          assert.ok(world.castRay(ray, 1, true), JSON.stringify({movement,taperM,x,y,z}));
          rays++;
        }
      }
      for (const lane of lanes) {
        const paths = [[lane.start,lane.end], ...lane.next.map(n => [lane.end,...laneTurn(lane,lanes[n])])];
        for (const path of paths) for (let i=1; i<path.length; i++) {
          for (const [width,length] of [[1.9,4.6],[2.6,10]]) {
            const hit = sweep(world, path[i-1], path[i], width, length);
            assert.equal(hit?.collider.parent().userData.id, undefined,
              JSON.stringify({movement,taperM,road:lane.road,width,i}));
            sweeps++;
          }
        }
      }
      // A deliberately overwide envelope must actually collide.
      const common = lanes.find(l => l.road.endsWith("-common"));
      assert.ok(sweep(world,common.start,common.end,8,4));
      t.diagnostic(JSON.stringify({movement,taperM,panels:rails.length,rays,sweeps}));
    } finally {
      world.free();
    }
  }
});

test("stacked synthetic mouths keep GPS, closures and pavement hits on their own deck", async () => {
  await RAPIER.init();
  const low = syntheticRampMouth(design);
  const high = syntheticRampMouth({...design, mainLevel:3, rampLevel:3, designHeightM:6});
  const mouths = [low, high];
  const navigation = mouths.flatMap(m => m.navigation);
  const map = buildDrivingMap(navigation);
  const {lanes} = map;
  assert.equal(lanes.length, 28);
  const routes = mouths.map(m => {
    const [common,,ramp] = m.network.links;
    const start = locateLane(map, lanes.find(l => l.road === common.id).start);
    const end = locateLane(map, lanes.findLast(l => l.road === ramp.id).end);
    assert.equal(lanes[start.lane].road, common.id);
    assert.equal(lanes[end.lane].road, ramp.id);
    assert.equal(lanePath(map,start,end).length, 13);
    assert.equal(lanePath(map,end,start), null);
    return {start,end};
  });
  assert.equal(lanePath(map,routes[0].start,routes[1].end), null);
  assert.equal(lanePath(map,routes[1].start,routes[0].end), null);
  const lowerRamp = low.network.links[2].id;
  const closed = buildDrivingMap(navigation, new Set([lowerRamp]));
  assert.equal(closed.lanes.length, 16);
  assert.equal(closed.lanes.filter(l => l.road === high.network.links[2].id).length, 12);

  // A design height alone still cannot establish the underside.
  const mains = mouths.map(m => m.network.links[1]);
  const [crossing] = pavementCrossings(mains);
  assert.equal(crossing.surfaceGapM, 6);
  assert.equal(crossing.headroomM, null);
  const [assumed] = pavementCrossings([mains[0], {...mains[1], deckDepthM:.8}]);
  assert.equal(assumed.headroomM, 5.2);

  const world = makeWorld({objects:mouths.map(m => m.pavement)});
  try {
    for (const lane of lanes) {
      const deck = mouths.find(m => m.network.links.some(l => l.id === lane.road));
      assert.ok(deck);
      for (const next of lane.next)
        assert.ok(deck.network.links.some(l => l.id === lanes[next].road));
      const ray = new RAPIER.Ray({...lane.start,y:lane.start.y+1}, {x:0,y:-1,z:0});
      const hit = world.castRay(ray, 10, true);
      assert.equal(hit.collider.parent().userData.id, deck.pavement.id);
      assert.ok(Math.abs(hit.toi-1) < .001);
    }
  } finally {
    world.free();
  }
});
