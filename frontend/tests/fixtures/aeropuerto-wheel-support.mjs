// Independent static BRZ wheel-ray screen of the proposed Otay detour's first join.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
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
const decks=makeWorld({objects:selected.slice(0,2)}), pavement=makeWorld({objects:selected});
const tracks={};
try {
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
  console.log(JSON.stringify({target,blob,pair,toleranceM:.005,tracks},null,2));
  assert.ok(Object.values(tracks).every(t=>!t.missingPavement && t.maxAdjacentStepM<=.005),
    "sampled wheel track exceeds the pavement join tolerance");
} finally {decks.free();pavement.free();}
