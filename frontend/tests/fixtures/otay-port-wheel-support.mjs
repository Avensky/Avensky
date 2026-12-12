// Replay the installed Airport Road approach to Otay port on the pinned World Core map.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./threeCityCollisionWorld.mjs";
import {wheelTracks} from "./brz-wheel-tracks.mjs";

const target = "160cff9bd59b09d1f431bb28122f1b9929976952";
const root = resolve(process.argv[2] ?? ".");
// A positive offset moves the whole vehicle right relative to each GPS chord.
const lateralOffsetM = Number(process.argv[3] ?? 0);
assert.ok(Number.isFinite(lateralOffsetM), "expected a finite lateral offset in metres");
const git = (...args) => execFileSync("git", ["-C",root,...args], {encoding:"utf8",maxBuffer:16*1024*1024}).trim();
assert.equal(git("rev-parse","HEAD"),target);
git("diff","--quiet","HEAD","--","frontend/src","packages");
const blob = git("rev-parse","HEAD:avenlab-server/src/assets/blocks/binational_practice_colliders.json");
assert.equal(blob,"6a1fb1df60a31d0362bb5683525f90302a0285dd");
const {objects} = JSON.parse(git("cat-file","blob",blob)).authored_layout;
const load = file => import(pathToFileURL(resolve(root,"frontend/src/navigation/lanes",file)));
const {buildDrivingMap} = await load("drivingLanes.ts");
const {routePoints} = await load("laneRoute.ts");
const map = buildDrivingMap(objects);
const pair = [3448,3518];
const [a,b] = pair.map(id => map.lanes[id]);
const roads = [a.road,b.road];
assert.deepEqual(roads,["bi-airport-otay-2","bi-otay-port-0"]);
assert.ok(a.next.includes(pair[1]));
const points = routePoints(map,pair,a.start,b.end);
const firm = objects.filter(o => o.solid && o.terrain?.surface === "firm" && o.piece === "terrain-grid");
const participating = firm.filter(o => roads.includes(o.id));
assert.equal(participating.length,2);
await RAPIER.init();
const named = makeWorld({objects:participating}), all = makeWorld({objects:firm});
const terrain = makeWorld({objects:objects.filter(o => o.solid && o.terrain && o.piece === "terrain-grid")});
const authored = makeWorld({objects});
try {
  const toleranceM = 0.005;
  const coarse = wheelTracks(points,named,all,0.025,undefined,lateralOffsetM);
  const fineSpacingM = 0.001;
  const missSupport = {};
  const missedPoses = new Map();
  const fine = wheelTracks(points,named,all,fineSpacingM,(wheel,ray,sample,stationM) => {
    const tally = missSupport[wheel] ??= {samples:0, within3mOfGps:0, noHitWithin60m:0, surfaces:{}};
    tally.samples++;
    const hit = authored.castRay(ray,60,true);
    if (!hit || hit.toi > 6) {
      const pose = missedPoses.get(sample) ?? {stationM, wheels:[]};
      assert.equal(pose.stationM,stationM);
      pose.wheels.push(wheel);
      missedPoses.set(sample,pose);
    }
    if (!hit) { tally.noHitWithin60m++; return; }
    if (hit.toi <= 6) tally.within3mOfGps++;
    const id = hit.collider.parent().userData.id;
    const below = hit.toi - 3;
    const surface = tally.surfaces[id] ??= {samples:0,minBelowGpsM:below,maxBelowGpsM:below};
    surface.samples++;
    surface.minBelowGpsM = Math.min(surface.minBelowGpsM,below);
    surface.maxBelowGpsM = Math.max(surface.maxBelowGpsM,below);
  },lateralOffsetM);
  for (const track of Object.values(fine)) {
    const miss = track.firstPavementMiss;
    if (!miss) continue;
    const ray = new RAPIER.Ray({x:miss.x,y:miss.y+3,z:miss.z},{x:0,y:-1,z:0});
    const hit = terrain.castRay(ray,60,true);
    track.terrainAtFirstMiss = hit ? {id:hit.collider.parent().userData.id, belowGpsM:hit.toi-3} : null;
  }
  for (const [wheel,track] of Object.entries(fine))
    assert.equal(missSupport[wheel]?.samples ?? 0,track.missingPavement);
  const missingWheelSets = {};
  for (const {stationM,wheels} of missedPoses.values()) {
    const key = wheels.join("+");
    const group = missingWheelSets[key] ??= {poses:0,firstStationM:stationM};
    group.poses++;
    group.firstStationM = Math.min(group.firstStationM,stationM);
  }
  console.log(JSON.stringify({...(lateralOffsetM ? {lateralOffsetM} : {}),target,blob,pair,roads,firmObjects:firm.length,
    authoredSolidObjects:objects.filter(o=>o.solid).length,missSupport,missingWheelSets,toleranceM,fineSpacingM,coarse,fine},null,2));
  assert.ok(Object.values(fine).every(t => t.rays > 0 && !t.missingPavement && t.maxAdjacentStepM <= toleranceM),
    "Otay port transition exceeds the sampled pavement join tolerance or lacks firm pavement");
} finally {
  authored.free();
  terrain.free();
  named.free();
  all.free();
}
