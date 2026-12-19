import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {bayLoopRoutes} from "./fixtures/bayLoopRoute.mjs";
import {region} from "../src/worldBuilder/generation/binationalGeo.ts";
import {binationalRoads} from "../src/worldBuilder/roads/binationalRoads.ts";
import {districtRoads} from "../src/worldBuilder/generation/binationalDistricts.ts";
import {regionalExpansion} from "../src/worldBuilder/generation/regionalExpansion.ts";
import {streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import {cityRoadPaint} from "../src/worldBuilder/scene/cityRoadPaint.ts";
import {threeCityRanges} from "../src/world/threeCityStreaming.ts";
import {worldTemplateGroups} from "../src/store/selection/worldTemplates.ts";
import {currentOpenWorld} from "../src/game/social/openWorld.ts";
import inventory from "../src/worldBuilder/generation/unifiedWorldMigration.json" with {type:"json"};
import maps from "../src/store/selection/generated/maps.json" with {type:"json"};
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import graph from "../../avenlab-server/src/assets/navigation/binational_practice.json" with {type:"json"};

const {objects}=doc.authored_layout;
const original=[...binationalRoads().paths,...districtRoads()];
const {paths}=regionalExpansion(original);
const road=id=>[...original,...paths].find(p=>p.id===id);
const start=id=>road(id).points[0], end=id=>road(id).points.at(-1);
test("one normal starting world with original files still recoverable",()=>{
  const groups=worldTemplateGroups(maps);
  assert.deepEqual(groups.filter(g=>g.label!=="Archive").flatMap(g=>g.maps.map(m=>m.id)),[doc.map_id]);
  assert.deepEqual(inventory.sources.map(o=>o.id).sort(),maps.filter(m=>m.id!==doc.map_id).map(m=>m.id).sort());
  for(const source of inventory.sources) {
    const file=readFileSync(new URL("../../"+source.archive.path,import.meta.url));
    assert.equal(createHash("sha256").update(file).digest("hex"),source.archive.sha256,source.id);
  }
  const view={regional_world_id:7,garage_world_id:3,worlds:[
    {id:3,map:"harbor_gate",listed:true},{id:7,map:doc.map_id,listed:true}]};
  assert.equal(currentOpenWorld(view).id,7);
  view.worlds[1].locked=true;
  assert.equal(currentOpenWorld(view),undefined);
  delete view.regional_world_id;
  assert.equal(currentOpenWorld(view).id,3);
});
const loop=["bin-horton-avenue-2-1","bin-barrio-approach","bay-bridge","bay-village","bay-strand","-bin-ib-palm","i5-2","-bin-downtown-feeder"];
test("Bay Loop closes through real shared sockets and all new lanes have a return to downtown",()=>{
  bayLoopRoutes(graph.lanes);
  // The retained source endpoints still define the external I-5 sockets;
  // the installed divided-road route between them is checked above.
  const legs=loop.map(id=>id.startsWith("-")?[end(id.slice(1)),start(id.slice(1))]:[start(id),end(id)]);
  legs.forEach(([,to],i)=>assert.deepEqual(to,legs[(i+1)%legs.length][0],loop[i]));
  const home=graph.lanes.findIndex(l=>l.road==="bin-horton-cross-1-1-0");
  const incoming=graph.lanes.map(()=>[]);
  graph.lanes.forEach((l,i)=>l.next.forEach(n=>incoming[n].push(i)));
  for(const links of [graph.lanes.map(l=>l.next),incoming]){
    const seen=new Set([home]);
    for(const i of seen) for(const next of links[i])seen.add(next);
    for(const p of paths.filter(p=>p.id!=="north-end")){
      const ids=graph.lanes.flatMap((l,i)=>l.road.startsWith(p.id+"-")?[i]:[]);
      assert.ok(ids.length && ids.every(i=>seen.has(i)),p.id);
    }
  }
});
test("Rapier finds wheel support on both sides of the full Bay Loop, new roads and trails",async t=>{
  await RAPIER.init();
  const world=makeWorld(doc.authored_layout);
  let samples=0;
  try{
    const reconciledApproaches=new Set(['bin-downtown-feeder-1','bin-ib-palm-0']);
    const corridors=new Set([...paths,...loop.filter(id=>id!=="i5-2").map(id=>road(id.replace(/^-/, "")))]);
    for(const path of corridors)for(let i=1;i<path.points.length;i++){
      // These two stable owners now share the retained I-5 contact plane.
      // Their installed guides are checked in both directions below; the old
      // source-box elevation is no longer their physical driving surface.
      if(reconciledApproaches.has(path.id+'-'+(i-1)))continue;
      const a=path.points[i-1], b=path.points[i], length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      assert.ok(Math.abs(b[1]-a[1])/length<=(path.surface==="sand" || path.surface==="dirt" ? .16001 : .10001));
      // Sample long segments at least every 4 m, including both tire tracks.
      const n=Math.max(3,Math.ceil(length/4));
      for(let j=0;j<n;j++)for(const lane of [-1,1])for(const wheel of [-.82,.82]){
        const u=(j+.5)/n;
        const shift=lane*Math.min(2.3,path.width/4)+wheel;
        const x=a[0]+(b[0]-a[0])*u-(b[2]-a[2])/length*shift;
        const z=a[2]+(b[2]-a[2])*u+(b[0]-a[0])/length*shift;
        const y=a[1]+(b[1]-a[1])*u;
        const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+.6,z},{x:0,y:-1,z:0}),1.1,true);
        const item=hit?.collider.parent().userData;
        assert.ok(hit && hit.normal.y>.8 && (item.terrain?.traffic||item.terrain?.trail||item.piece==="excavated-road"),
          JSON.stringify({id:path.id,i,u,x,z,y,surface:item?.id}));
        samples++;
      }
    }
    // Check both wheel tracks on the installed I-5 return and every directed
    // guide of the two reconciled approach owners, using their actual elevations.
    const {returning}=bayLoopRoutes(graph.lanes);
    const installedGuides=new Set([
      ...returning.filter(index=>graph.lanes[index].road.startsWith('south-bay-i5-')),
      ...graph.lanes.flatMap((lane,index)=>reconciledApproaches.has(lane.road)?[index]:[]),
    ]),checkedApproaches=new Set();
    for(const index of installedGuides){
      const lane=graph.lanes[index];
      if(reconciledApproaches.has(lane.road))checkedApproaches.add(lane.road);
      const a=lane.start,b=lane.end, length=Math.hypot(b.x-a.x,b.z-a.z);
      assert.ok(Math.abs(b.y-a.y)/length<=.10001,lane.road+' grade');
      const n=Math.max(2,Math.ceil(length/4));
      for(let j=0;j<n;j++)for(const wheel of [-.82,.82]){
        const u=(j+.5)/n,x=a.x+(b.x-a.x)*u-(b.z-a.z)/length*wheel;
        const z=a.z+(b.z-a.z)*u+(b.x-a.x)/length*wheel;
        const y=a.y+(b.y-a.y)*u;
        const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+.6,z},{x:0,y:-1,z:0}),1.1,true);
        const item=hit?.collider.parent().userData;
        assert.ok(hit && hit.normal.y>.8 && item.terrain?.traffic,
          JSON.stringify({road:lane.road,u,x,z,y,surface:item?.id}));
        samples++;
      }
    }
    assert.deepEqual(checkedApproaches,reconciledApproaches,'Both reconciled street owners retain installed driving guides');
    // A valid surface on either side of the pavement edge can still hide
    // a drop. Trace each tire across the overlap in both trail directions.
    const sand=road("north-sand").points;
    for(const [a,b] of [sand,sand.toReversed()])for(const wheel of [-.82,.82]){
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);
      let previous;
      for(let d=.5;d<=23;d+=.25){
        const x=a[0]+Math.sin(yaw)*d+Math.cos(yaw)*wheel;
        const z=a[2]+Math.cos(yaw)*d-Math.sin(yaw)*wheel;
        const hit=world.castRay(new RAPIER.Ray({x,y:a[1]+1,z},{x:0,y:-1,z:0}),2,true);
        assert.ok(Number.isFinite(hit?.toi));
        if(previous!=null)assert.ok(Math.abs(hit.toi-previous)<.03,"step at I-5 wash "+d);
        previous=hit.toi;
        samples++;
      }
    }
    t.diagnostic(samples+" wheel samples");
  } finally { world.free(); }
});
test("controlled downtown approaches, painted bike strips, closures and aerial ranges",()=>{
  const stops=objects.filter(o=>o.piece==="regional-stop");
  assert.equal(stops.length,9);
  for(const s of stops) assert.equal(streetControls(s)[0].rule,"stop");
  const paint=objects.filter(o=>o.id.startsWith("bin-")&&o.piece==="lane-paint");
  assert.equal(paint.filter(p=>p.id.includes("-signal-line-")).length,14);
  assert.equal(paint.filter(p=>p.id.startsWith("bin-horton-bike-")).length,4);
  assert.equal(paint.length,18);
  for(const p of paint)assert.ok(!p.solid && p.parts.every(m=>!m.solid));
  const bikeStreets=objects.filter(o=>o.id.startsWith("bin-horton-")&&o.piece==="excavated-road");
  assert.equal(bikeStreets.length,12);
  for(const road of bikeStreets)assert.equal(road.parts.filter(m=>m.color==="#3a8976"&&!m.solid).length,2);
  for(const id of ["i5-4","1-port","sr905-west"])
    assert.ok(objects.some(o=>o.id.startsWith("end-"+id+"-") && o.solid));
  assert.ok(cityRoadPaint(objects.filter(o=>o.id.startsWith("bay-bridge-"))).yellow.length>0);
  for(const touch of [true,false]){
    const range=(auto,high,stream=false)=>threeCityRanges(500,auto,touch,doc.map_id,high,stream).skyline;
    assert.ok(range(true,true)>range(true,false));
    assert.equal(range(false,true),500);
    assert.ok(range(true,true,true)<9*512);
  }
  for(const p of paths) for(const [x,,z] of p.points)
    assert.ok(x>region.bounds.west&&x<region.bounds.east&&z>region.bounds.north&&z<region.bounds.south);
});
