import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";
import {cameraWater} from "../src/worldBuilder/generation/waterRegions.ts";
import {excavationRun} from "../src/worldBuilder/generation/excavationProfile.ts";
import {glassCoursePoint,glassGates,crossesGlassGate,onGlasswaterCourse} from "../src/worldBuilder/generation/glasswaterCourse.mjs";

const map=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url)));
const objects=map.authored_layout.objects;
const byId=new Map(objects.map(o=>[o.id,o]));
const roads=prefix=>objects.filter(o=>o.id.startsWith(prefix+"road-")).sort((a,b)=>Number(a.id.split("-").at(-1))-Number(b.id.split("-").at(-1)));
const publicPrefix="south-bay-tube-", racePrefix="south-bay-glass-run-";
const length=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]));
function reachable(map,from,target){
  const open=map.lanes.flatMap((l,i)=>l.road===from?[i]:[]),seen=new Set(open);
  for(let i=0;i<open.length;i++)for(const id of map.lanes[open[i]].next){
    if(map.lanes[id].road===target)return true;
    if(!seen.has(id)){seen.add(id);open.push(id);}
  }
  return false;
}
test("Strand and National City can route through the dry public bore in both directions",()=>{
  const publicRoad=roads(publicPrefix);
  assert.equal(publicRoad.length,24);
  const corridor=publicRoad.map(excavationRun), water=cameraWater(map);
  for(let i=0;i<corridor.length;i++){
    const {a,b}=corridor[i];
    if(i)assert.ok(length(corridor[i-1].b,a)<.002);
    assert.ok(Math.abs(b[1]-a[1])<.11*Math.hypot(b[0]-a[0],b[2]-a[2]));
    for(const t of [.1,.5,.9]){
      const [x,y,z]=a.map((v,k)=>v+t*(b[k]-v));
      assert.ok(!water.submergedAt(x,y+1,z),"dry camera on span "+i);
      if(y<-.8)assert.ok(Math.abs(water.roadFloorAt(x,y+1,z)-y)<.02);
    }
  }
  const west="bay-strand-0",east="south-bay-street-22-0-36";
  const graph=buildDrivingMap([...publicRoad,byId.get(west),byId.get(east)]);
  assert.ok(reachable(graph,west,east));assert.ok(reachable(graph,east,west));
});
test("Glasswater closes at the Strand grid, crosses on two levels and accepts only ordered forward gate passages",()=>{
  const race=roads(racePrefix),water=cameraWater(map);assert.equal(race.length,48);
  const access=excavationRun(byId.get(racePrefix+"access"));
  assert.ok(length(access.b,glassCoursePoint(36))<.002);
  for(let i=0;i<48;i++){
    const {a,b}=excavationRun(race[i]);assert.ok(length(a,glassCoursePoint(i))<.002);
    assert.ok(length(b,glassCoursePoint(i+1))<.002);
    const mid=a.map((v,k)=>(v+b[k])/2);mid[1]+=1;
    assert.ok(onGlasswaterCourse(mid));assert.ok(!water.submergedAt(...mid));
  }
  assert.equal(glassCoursePoint(0)[1]-glassCoursePoint(24)[1],18);
  for(let i=0;i<12;i++){
    const a=glassCoursePoint(36+i*4-.45),b=glassCoursePoint(36+i*4+.45);a[1]++;b[1]++;
    assert.ok(crossesGlassGate(a,b,i));assert.ok(!crossesGlassGate(b,a,i));
    a[1]+=8;b[1]+=8;assert.ok(!crossesGlassGate(a,b,i));
  }
  const local=buildDrivingMap([byId.get("bay-strand-0"),byId.get(racePrefix+"access"),...race]);
  assert.ok(reachable(local,"bay-strand-0",racePrefix+"road-23"));
});

test("a continuous Glasswater drive takes both decks and finishes only after the return to the grid",()=>{
  const pose=i=>{
    const [x,y,z]=glassCoursePoint(i);
    return [x,y+1.1,z];
  };
  let previous=pose(36),next=1;
  const passed=[];
  // Use unevenly spaced snapshots straddling the gates, including the finish.
  for(let i=1;i<=241;i++){
    const station=36+i/5+(i%2 ? .03 : -.03);
    const current=pose(station);
    assert.ok(onGlasswaterCourse(current));
    if(crossesGlassGate(previous,current,next)){
      assert.ok(Math.abs(station-(36+4*next))<.25,"wrong crossing for gate "+next);
      passed.push(next++);
    }
    previous=current;
  }
  assert.equal(glassGates.length,12);
  assert.deepEqual(passed,[1,2,3,4,5,6,7,8,9,10,11,12]);
  // Both road surfaces are legal, but each belongs to its own checkpoint.
  for(const [station,otherGate] of [[48,9],[72,3]]){
    assert.ok(onGlasswaterCourse(pose(station)));
    assert.ok(!crossesGlassGate(pose(station-.2),pose(station+.2),otherGate));
  }
});
