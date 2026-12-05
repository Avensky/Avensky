import assert from "node:assert/strict";
import test from "node:test";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { terrainIndices, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { regionalDrive, regionalMap } from "../src/worldBuilder/generation/regionalDrive.ts";
import { districtDetail } from "../src/worldBuilder/generation/regionDetail.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { distance, interpolate } from "../src/navigation/lanes/drivingLanes.ts";
import { liveDrivingMap, liveCircuit, trailStops } from "../src/navigation/lanes/liveDrivingMap.ts";
import { drivingDirections } from "../src/navigation/lanes/drivingDirections.ts";
import { createNativeConsoleNavigation } from "../src/vehicles/cockpit/nativeConsoleNavigation.ts";

const world=parseMapText(mapExport(regionalMap(regionalDrive())));
const objects=world.authored_layout.objects;
const trails=objects.filter(o=>o.terrain?.trail);
const map=liveDrivingMap(world,"",0,0), stops=trailStops(map);
const north={x:-2.5,y:0,z:-510}, south={x:2.5,y:0,z:-193};
const metres=path=>path.slice(1).reduce((n,p,i)=>n+distance(path[i],p),0);

test("The packed coast has upward faces, supported lanes and no hidden road through the dunes",()=>{
  const surfaces=objects.filter(o=>o.terrain && (o.id.startsWith("coast-") || o.terrain.trail));
  assert.equal(surfaces.length,10);
  for(const {terrain:grid,id} of surfaces) {
    const idx=terrainIndices(grid);
    for(let i=0;i<idx.length;i+=3){
      const [[x,,z],[u,,v],[a,,b]]=idx.slice(i,i+3).map(j=>grid.points[j]);
      assert.ok((v-z)*(a-x)-(u-x)*(b-z)>0,id);
    }
  }
  const heights=landSurvey(trails);
  assert.deepEqual(trails.map(o=>o.terrain.surface),["dirt","sand","sand"]);
  for(const o of trails) {
    const lanes=map.lanes.filter(l=>l.road===o.id);
    assert.equal(lanes.length,2*(o.terrain.points.length/3-1));
    for(const {start,end} of lanes) {
      assert.ok(Math.abs(end.y-start.y)<=.12*Math.hypot(end.x-start.x,end.z-start.z));
      for(const t of [0,.25,.5,.75,1]){
        const p=interpolate(start,end,t);
        if(p.x>6.01) assert.ok(Math.abs(heights(p.x,p.z)-p.y)<.12,o.id);
      }
    }
  }
  assert.equal(heights(220,-360),undefined);
  const props=districtDetail("coast",objects);
  assert.ok(props.some(o=>o.piece==="scenic-pine") && props.some(o=>o.piece==="scenic-rock"));
  assert.ok(props.every(o=>!o.solid && heights(o.position[0],o.position[2])===undefined));
  assert.deepEqual(districtDetail("coast",trails),[]);
  for (const change of [{surface:"firm"},{columns:1},{trail:"true"}])
    assert.throws(()=>validateTerrain({...trails[0].terrain,...change}));
});

test("The bay wraps around both banks without a gap at the city or runway",()=>{
  const height=landSurvey(objects.filter(o=>o.id.startsWith("coast-")));
  for(const z of [-508,-214]){
    for(let x=377;x<=413;x+=2){
      const a=height(x,z-.01), b=height(x,z+.01);
      assert.ok(Math.abs(a-b)<.015, `Bank seam at ${x}, ${z}: ${a} vs ${b}`);
    }
  }
  for(let z=-1237;z<186;z+=3)assert.equal(waterSurfaceAt(objects,440,z),-1.55);
  for(const z of [-800,-501,-330,-185,90])assert.equal(waterSurfaceAt(objects,700,z),-1.55);
  assert.equal(waterSurfaceAt(objects,0,-330),null);
});

test("GPS routes in from either end, preserves the main lap and reports arrival from both sides",()=>{
  assert.deepEqual(stops.map(t=>t.name),["Bluff Dirt Trail","Sand Dunes","Shoreline Drive"]);
  assert.ok(liveCircuit(map).track.lanes.every(i=>!map.lanes[i].road.startsWith("trail-")));
  const cockpit=createNativeConsoleNavigation();
  for(const stop of stops){
    const approaches=[];
    for(const pose of [north,south]){
      const path=drivingDirections(map,pose,undefined,stop);
      assert.ok(path && metres(path)<700);
      assert.ok(distance(path.at(-1),stop)<2.5);
      const view=cockpit.sample(world,{...pose,yaw:null},stop,null);
      assert.equal(view.title,stop.name);
      assert.deepEqual(view.route,path);
      approaches.push(path.at(-1));
      assert.equal(metres(drivingDirections(map,path.at(-1),undefined,stop)),0);
    }
    if(stop.trailId==="trail-shore")assert.ok(distance(...approaches)>3.5);
  }
});

test("Closed, moved or detached paths do not give stale waypoints or phantom asphalt links",()=>{
  const [bluff,dunes,shore]=stops;
  const closed=liveDrivingMap(world,bluff.trailId,0,0);
  assert.deepEqual(trailStops(closed),[dunes,shore]);
  assert.equal(drivingDirections(closed,north,undefined,bluff),null);
  assert.ok(drivingDirections(closed,south,undefined,shore));
  const isolated=liveDrivingMap(world,"trail-dunes|trail-bluff",0,0);
  assert.equal(drivingDirections(isolated,south,undefined,shore),null);
  const edited=structuredClone(world);
  for(const o of edited.authored_layout.objects)if(o.terrain?.trail)o.position[0]+=1;
  const shifted=liveDrivingMap(edited,"",0,0);
  assert.equal(drivingDirections(shifted,north,undefined,bluff),null);
  assert.equal(drivingDirections(shifted,north,undefined,trailStops(shifted)[0]),null);
});
