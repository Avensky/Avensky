// Independent static BRZ wheel-ray screen of the proposed Otay detour's first join.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {sweep} from "./905-opening-sweep.mjs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./threeCityCollisionWorld.mjs";

const target="160cff9bd59b09d1f431bb28122f1b9929976952";
const mapPath="avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const root=resolve(process.argv[2] ?? ".");
const git=(...args)=>execFileSync("git",["-C",root,...args],{encoding:"utf8",maxBuffer:8*1024*1024}).trim();
assert.equal(git("rev-parse","HEAD"),target,"use the pinned World Core checkout");
git("diff","--quiet","HEAD","--","frontend/src","packages");
const blob=git("rev-parse","HEAD:"+mapPath);
assert.equal(blob,"6a1fb1df60a31d0362bb5683525f90302a0285dd");
const {objects}=JSON.parse(git("cat-file","blob",blob)).authored_layout;
const load=name=>import(pathToFileURL(resolve(root,"frontend/src/navigation/lanes",name)).href);
const {buildDrivingMap}=await load("drivingLanes.ts");
const {routePoints}=await load("laneRoute.ts");
const map=buildDrivingMap(objects), pair=[184,188], [from,to]=pair.map(n=>map.lanes[n]);
assert.deepEqual([from.road,to.road],["bi-internacional-deck-1","bi-aeropuerto-deck-0"]);
assert.ok(from.next.includes(pair[1]));
const points=routePoints(map,pair,from.start,to.end);
const ids=[from.road,to.road,"bi-chaparral-centro-0"];
const selected=ids.map(id=>objects.find(o=>o.id===id && o.solid && o.terrain));
assert.ok(selected.every(Boolean));
await RAPIER.init();
function wheelTracks(points, decks, pavement) {
  const tracks = {};
  for (const [axle,along,width] of [["F",1.38,1.68],["R",-1.22,1.78]]) {
    for (const [side,sign] of [["L",-1],["R",1]]) {
      const stats={rays:0,missingDeck:0,missingPavement:0,maxErrorM:0,worst:null,maxAdjacentStepM:0,step:null};
      tracks[axle+side]=stats;
      let station=0;
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i], length=Math.hypot(b.x-a.x,b.z-a.z);
        const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length, steps=Math.ceil(length/.025);
        // At each chord boundary test both incident headings, with +Z forward.
        let previous=null;
        for (let j=0;j<=steps;j++) {
          const distance=length*j/steps;
          const x=a.x+dx*(distance+along)+dz*sign*width/2;
          const z=a.z+dz*(distance+along)-dx*sign*width/2;
          const y=a.y+(b.y-a.y)*j/steps;
          const ray=new RAPIER.Ray({x,y:y+3,z},{x:0,y:-1,z:0});
          stats.rays++;
          if (!decks.castRay(ray,6,true)) stats.missingDeck++;
          const hit=pavement.castRay(ray,6,true);
          if (!hit) { stats.missingPavement++; previous=null; continue; }
          const delta=3-hit.toi;
          const road=hit.collider.parent().userData.id, surfaceY=y+delta;
          if (previous && road!==previous.road && Math.abs(surfaceY-previous.y)>stats.maxAdjacentStepM) {
            stats.maxAdjacentStepM=Math.abs(surfaceY-previous.y);
            stats.step={fromStationM:previous.station,toStationM:station+distance,
              fromRoad:previous.road,toRoad:road,changeM:surfaceY-previous.y};
          }
          previous={y:surfaceY,road,station:station+distance};
          if (Math.abs(delta)>stats.maxErrorM) {
            stats.maxErrorM=Math.abs(delta);
            stats.worst={stationM:station+distance,x,z,deltaM:delta,road};
          }
        }
        station+=length;
      }
    }
  }
  return tracks;
}

function railSweep(points, rails) {
  const poses = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    const yaw = Math.atan2(b.z-a.z, b.x-a.x);
    // At each corner also sweep the change in heading about the shared waypoint.
    poses.push([a.x, a.y, a.z, yaw], [b.x, b.y, b.z, yaw]);
  }
  return sweep(rails, {halfLength: 2.12, halfWidth: 0.89, poses});
}

function measure(routes, surfaces) {
  const decks = makeWorld({objects: surfaces.slice(0, 2)});
  const pavement = makeWorld({objects: surfaces});
  const parapets = objects.filter(o => o.solid && /^bi-(internacional|aeropuerto)-deck-parapet-/.test(o.id));
  assert.equal(parapets.length, 6);
  const rails = makeWorld({objects: parapets});
  try {
    return Object.fromEntries(Object.entries(routes).map(([name, trace]) => [name, {
      waypoints: trace.length,
      tracks: wheelTracks(trace, decks, pavement),
      parapets: railSweep(trace, rails),
    }]));
  } finally {
    decks.free();
    pavement.free();
    rails.free();
  }
}

const exportPath = process.argv[3];
if (exportPath) {
  const trial = JSON.parse(readFileSync(exportPath, "utf8"));
  const candidate = "c88fdc5cb9edf0d2358d8b687723e2a0180f644b";
  assert.equal(trial.fixture, "internacional-aeropuerto-through-miter");
  assert.equal(trial.revision, target);
  assert.equal(trial.mapBlob, blob);
  const digest = createHash("sha256").update(JSON.stringify(trial.pavement)).digest("hex");
  assert.equal(digest, "402aedaf81a79abab412487637e12a409bec05d8cbc097b3f84dc5bf9278f563");
  assert.deepEqual(trial.pavement.map(o => o.id), ids.slice(0, 2));
  const replacements = new Map(trial.pavement.map(o => [o.id, o]));
  const rebuiltMap = buildDrivingMap(objects.map(o => replacements.get(o.id) ?? o));
  const [entry, exit] = pair.map(i => rebuiltMap.lanes[i]);
  assert.deepEqual([entry.road, exit.road], ids.slice(0, 2));
  assert.ok(entry.next.includes(pair[1]));
  const rebuilt = routePoints(rebuiltMap, pair, entry.start, exit.end);
  const routes = measure({original: points, rebuilt}, [...trial.pavement, selected[2]]);
  console.log(JSON.stringify({target, candidate, blob, digest, pair, toleranceM: .005, routes}, null, 2));
  for (const [name, result] of Object.entries(routes)) {
    assert.equal(result.parapets.hitIntervals, 0, name + " parapet clearance");
    for (const [wheel, t] of Object.entries(result.tracks)) {
      assert.ok(t.rays > 0 && !t.missingDeck && !t.missingPavement && t.maxErrorM <= .005
        && t.maxAdjacentStepM <= .005, name + " " + wheel + " through-deck support");
    }
  }
} else {
  const {tracks} = measure({installed: points}, selected).installed;
  console.log(JSON.stringify({target,blob,pair,toleranceM:.005,tracks},null,2));
  assert.ok(Object.values(tracks).every(t=>!t.missingPavement && t.maxAdjacentStepM<=.005),
    "sampled wheel track exceeds the pavement join tolerance");
}
