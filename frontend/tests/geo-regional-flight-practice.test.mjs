import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import frame from "../src/worldBuilder/generation/binationalFrame.json" with {type:"json"};
import { regionalAirports, regionalAirportObjects, regionalFlightLegs, runwayId } from "../src/worldBuilder/generation/regionalAirports.ts";
import { advanceFlightPractice, runwayDirection } from "../src/vehicles/flightPractice.ts";

const {project}=geographicFrame(frame);
const objects=regionalAirportObjects(project,(x,z)=>.01*z);
const strips=objects.filter(o=>o.piece==="runway");
const pose=(strip,u,v,height,speed)=>{
  const a=strip.yaw*Math.PI/180;
  return {position:[strip.position[0]+u*Math.cos(a)+v*Math.sin(a),strip.position[1]+strip.size[1]+height+2,
    strip.position[2]-u*Math.sin(a)+v*Math.cos(a)],speed,rotation:[0,0,0,1],bellyOffset:2};
};

test("four airports have real oriented solid runway slabs and individually sourced exteriors",()=>{
  parseLayout({...emptyLayout("binational_practice"),repeat:false,objects});
  assert.equal(strips.length,4);
  for(const airport of regionalAirports){
    const strip=strips.find(o=>o.id===runwayId(airport.code));
    const {x,z}=project(airport.lon,airport.lat);
    assert.equal(strip.position[0],x);assert.equal(strip.position[2],z);
    assert.ok(Math.abs(strip.position[1]-.01*z)<1e-7);
    assert.equal(strip.yaw,180-airport.bearing);
    assert.ok(strip.solid && strip.size[0]>40 && strip.size[2]>=275);
    assert.ok(objects.filter(o=>o.id.startsWith("regional-"+airport.code.toLowerCase()+"-")).length>=2);
  }
  assert.equal(objects.filter(o=>o.name.startsWith("Historic nose-end hangar")).length,4);
  assert.ok(objects.some(o=>o.name.includes("CBX")||o.name.includes("Cross Border Xpress")));
  assert.equal(new Set(regionalFlightLegs.map(l=>l.from+"-"+l.to)).size,12);
  const shortest=regionalFlightLegs.toSorted((a,b)=>a.distanceKm-b.distanceKm)[0];
  assert.deepEqual([shortest.from,shortest.to].sort(),["SDM","TIJ"]);assert.ok(shortest.distanceKm>3 && shortest.distanceKm<5);
});

test("each directed flight requires departure then one second settled on the right oriented runway",()=>{
  for(const leg of regionalFlightLegs) {
    const from=strips.find(o=>o.id===runwayId(leg.from)),to=strips.find(o=>o.id===runwayId(leg.to));
    const next=(state,position,tick)=>advanceFlightPractice(state,from,to,position,tick);
    const start={phase:"departure",settlingSince:null};
    assert.equal(next(start,pose(to,0,0,0,0),10),start);
    const air=next(start,pose(from,2,60,7,30),100);
    assert.equal(air.phase,"airborne");
    for(const invalid of [pose(to,0,0,6,1),pose(to,0,0,0,20),pose(to,30,0,0,1),pose(to,0,to.size[2],0,0),
        {...pose(to,0,0,0,1),rotation:[1,0,0,0]}]) assert.equal(next(air,invalid,200),air);
    const stop=pose(to,0,-34,.04,.2), landing=next(air,stop,260);
    assert.equal(landing.settlingSince,260);
    assert.equal(next(landing,pose(to,0,0,2,3),290).settlingSince,null);
    assert.equal(next(landing,stop,319).phase,"airborne");
    assert.equal(next(landing,stop,320).phase,"arrived");
    assert.match(runwayDirection(to,pose(from,0,0,20,8).position),/game km/);
  }
});

test("each installed strip stays above the graded terrain and supports a full-size 737 from threshold to threshold",async()=>{
  const {readFileSync}=await import("node:fs");
  const {default:RAPIER}=await import("@dimforge/rapier3d-compat");
  const {makeWorld}=await import("./fixtures/threeCityCollisionWorld.mjs");
  const map=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url)));
  const layout=map.authored_layout;
  // Terrain, pavement and surrounding source-built structures can all interrupt an approach.
  // Normalize this probe to the same layout-local frame as the runways.
  const solids=layout.objects.filter(o=>o.solid && (o.terrain || o.parts.length) && !o.model);
  await RAPIER.init();
  const physics=makeWorld({objects:solids});
  try {
    for (const strip of strips.map(o=>layout.objects.find(s=>s.id===o.id))) {
      for(let along=-strip.size[2]/2+2;along<strip.size[2]/2-1;along+=4)
        for(const cross of [-17.3,0,17.3]) {
          const [x,y,z]=pose(strip,cross,along,.7,0).position;
          const hit=physics.castRayAndGetNormal(new RAPIER.Ray({x,y:y-2,z},{x:0,y:-1,z:0}),1.4,true);
          assert.equal(hit?.collider.parent().userData.id,strip.id,strip.name+" support at "+cross+","+along);
          assert.ok(Math.abs(hit.toi-.7)<.035 && hit.normal.y>.99);
        }
    }
  } finally { physics.free(); }
});
