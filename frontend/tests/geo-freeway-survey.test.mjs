import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { driveLane, pilotCourse, previewStep } from "../src/navigation/lanes/lanePilot.ts";
import { lanePath, locateLane, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { geo } from "../src/worldBuilder/generation/miniSanDiegoProjection.ts";
import { corridors, freewayStudy, sampledStretch, traces } from "../src/worldBuilder/roads/freewaySurvey.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function reference(line) {
  const points=line.map(([lon,lat])=>geo(lon,lat)), station=[0];
  for(let i=1;i<points.length;i++) station.push(station[i-1]+distance(points[i-1],points[i]));
  function at(d) {
    const i=station.findIndex((v,i)=>i>0 && v>=d);
    if(i<0)return points.at(-1);
    const t=(d-station[i-1])/(station[i]-station[i-1]);
    const a=points[i-1],b=points[i];
    return {x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)};
  }
  return {at,length:station.at(-1)};
}

test("every slider station selects one contiguous surveyed reach without jumping between alignments", () => {
  for(const [route] of corridors){
    const main=traces[route].map(reference).sort((a,b)=>b.length-a.length)[0];
    for(let slider=0;slider<=100;slider++){
      const {length,points}=sampledStretch(route,slider/100);
      assert.equal(length,Math.min(280,main.length));
      const start=(main.length-length)*slider/100;
      for(let i=0;i<points.length;i++){
        const expected=main.at(start+length*i/(points.length-1));
        assert.ok(distance(expected,points[i])<5,route+" diverges from its survey at "+slider);
        if(i)assert.ok(distance(points[i-1],points[i])>.1 && distance(points[i-1],points[i])<12);
      }
    }
    assert.deepEqual(sampledStretch(route,-1),sampledStretch(route,0));
    assert.deepEqual(sampledStretch(route,2),sampledStretch(route,1));
  }
});

function laneRuns(graph,lanes) {
  const predecessors=new Set(graph.lanes.flatMap(l=>l.next));
  const starts=graph.lanes.map((_,i)=>i).filter(i=>!predecessors.has(i));
  const ends=graph.lanes.map((_,i)=>i).filter(i=>!graph.lanes[i].next.length);
  assert.equal(starts.length,lanes);
  assert.equal(ends.length,lanes);
  assert.equal(starts.filter(i=>graph.lanes[i].road.startsWith("lane-1-")).length,Math.ceil(lanes/2));
  return starts.map(first=>{
    const road=graph.lanes[first].road, last=ends.find(i=>graph.lanes[i].road===road);
    assert.ok(last!==undefined,road+" has a through exit");
    const path=lanePath(graph,{lane:first,t:0},{lane:last,t:1});
    assert.deepEqual(new Set(path),new Set(graph.lanes.flatMap((l,i)=>l.road===road ? [i] : [])));
    assert.ok(path.every(i=>graph.lanes[i].next.every(n=>graph.lanes[n].road===road)));
    assert.equal(lanePath(graph,{lane:last,t:1},{lane:first,t:0}),null);
    return {first,last,road};
  });
}

test("ground and viaduct exports connect every real lane from end to end in only its signed direction",()=>{
  for (const [index,[route]] of corridors.entries()){
    for (const elevated of [false,true]){
      const lanes=2+index%7;
      const section=freewayStudy(route,index/10,lanes,elevated);
      const graph=buildDrivingMap(section.objects);
      assert.ok(graph.lanes.every(l=>l.road.startsWith("lane-")));
      const runs=laneRuns(graph,lanes);
      assert.equal(section.objects.some(o=>o.piece==="viaduct-deck"),elevated);
      for(const spawn of section.spawns){
        const yaw=spawn.yaw*Math.PI/180, [x,y,z]=spawn.position;
        const current=locateLane(graph,{x,y,z},yaw);
        assert.ok(current && current.distance<4);
        const l=graph.lanes[current.lane], run=runs.find(r=>r.road===l.road);
        assert.equal(l.road,spawn.team==="red"?"lane-1-0":"lane--1-0");
        const dx=l.end.x-l.start.x,dz=l.end.z-l.start.z;
        assert.ok((dx*Math.sin(yaw)+dz*Math.cos(yaw))/Math.hypot(dx,dz)>.93);
        assert.ok(lanePath(graph,current,{lane:run.last,t:1}).length>10);
      }
    }
  }
});

test("steering from each spawn keeps all four tires on the correct surveyed carriageway, including bends and deck seams",async()=>{
  await RAPIER.init();
  // Wide shoulders at these two reaches previously folded around close survey
  // vertices. Include an odd asymmetric roadway as well as the widest viaduct.
  for(const [route,fraction,lanes,elevated] of [["8",.72,8,false],["94",.44,8,true],["94",.75,7,true],["52",.01,3,false],["94",.39,8,true]]){
    const section=freewayStudy(route,fraction,lanes,elevated);
    const graph=buildDrivingMap(section.objects), runs=laneRuns(graph,lanes);
    const world=makeWorld(section);
    try{
      for(const spawn of section.spawns){
        const yaw=spawn.yaw*Math.PI/180, [x,y,z]=spawn.position;
        const start=locateLane(graph,{x,y,z},yaw), lane=graph.lanes[start.lane];
        const run=runs.find(r=>r.road===lane.road);
        const path=lanePath(graph,start,{lane:run.last,t:1});
        const course=pilotCourse({points:routePoints(graph,path,{x,y,z},graph.lanes[run.last].end)});
        const car={x,z,yaw,speed:0};
        let metres=0,finished=false;
        for(let tick=0;tick<70*60;tick++){
          const control=driveLane(course,car,metres);
          metres=control.metres;
          if (control.finished){finished=true;break;}
          previewStep(car,control,1/60);
          if(tick%4)continue;
          const dx=Math.sin(car.yaw),dz=Math.cos(car.yaw);
          for(const [axle,track] of [[1.38,.84],[-1.22,.89]]) for (const s of [-track,track]){
            const ray=new RAPIER.Ray({x:car.x+axle*dx-s*dz,y:y+1,z:car.z+axle*dz+s*dx},{x:0,y:-1,z:0});
            const hit=world.castRayAndGetNormal(ray,1.3,true);
            assert.equal(hit?.collider.parent().userData.id,lane.road,
              route+" "+spawn.team+" tire left its lane at "+metres.toFixed(1)+" m for "+hit?.collider.parent().userData.id);
            assert.ok(Math.abs(hit.toi-1)<.02 && hit.normal.y>.99);
          }
        }
        assert.ok(finished,route+" "+spawn.team+" reached the other end");
      }
    }finally{world.free();}
  }
});
