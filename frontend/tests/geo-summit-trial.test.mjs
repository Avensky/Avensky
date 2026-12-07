import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {liveDrivingMap,liveSummitTrial} from "../src/navigation/lanes/liveDrivingMap.ts";
import {driveLane,pilotCourse,previewStep,startPilot} from "../src/navigation/lanes/lanePilot.ts";
import {viaductLapTimer} from "../src/navigation/lanes/viaductLap.ts";
import {armSummitTrial,leaveSummitTrial,updateSummitTrial,useSummitTrial} from "../src/ui/Minimap/summitTrialSession.ts";
import {useNavigationStore} from "../src/store/world/navigationStore.ts";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";

const world=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url)));
const course=liveSummitTrial(liveDrivingMap(world,""));
function sample(station) {
  const frames=course.frames,stations=course.stations;
  let i=1; while(i<frames.length-1 && stations[i]<station)i++;
  const a=frames[i-1].point,b=frames[i].point,t=(station-stations[i-1])/(stations[i]-stations[i-1]);
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
}

test("the installed point-to-point gates follow contiguous downhill pavement to La Jolla Shores",async()=>{
  assert.equal(course.kind,"point-to-point");
  const [start,,,finish]=course.gates;
  assert.ok(start.station>4 && finish.station<course.length-4);
  assert.ok(start.point.y-finish.point.y>45 && finish.station-start.station>720);
  assert.equal(liveSummitTrial(liveDrivingMap(world,"sd-summit-road-28")),undefined);
  for(const id of ["sd-summit-road-0","sd-summit-road-67","sd-torrey-road-0"]) {
    const modified={...world,authored_layout:{...world.authored_layout,objects:world.authored_layout.objects.filter(o=>o.id!==id)}};
    assert.equal(liveSummitTrial(liveDrivingMap(modified,"")),undefined);
  }
  await RAPIER.init();
  const physics=makeWorld(world.authored_layout);
  try{
    for(const g of course.gates){
      const a=sample(g.station-.5),b=sample(g.station+.5),h=Math.hypot(b.x-a.x,b.z-a.z);
      const dx=(b.x-a.x)/h,dz=(b.z-a.z)/h;
      for(const [axle,track] of [[1.38,.84],[-1.22,.89]]) for(const side of [-track,track]){
        const point=sample(g.station+axle),offset=2.1+side;
        const ray=new RAPIER.Ray({x:point.x-dz*offset,y:point.y+.85,z:point.z+dx*offset},{x:0,y:-1,z:0});
        const hit=physics.castRayAndGetNormal(ray,1.4,true);
        assert.ok(hit?.collider.parent().userData.id.startsWith("sd-summit-road-"),"gate tire touched "+hit?.collider.parent().userData.id);
        assert.ok(Math.abs(hit.toi-.85)<.30 && hit.normal.y>.92);
      }
    }
  }finally{physics.free();}
});

test("the editor driver steers a grounded car from summit start to Shores finish",async()=>{
  await RAPIER.init();
  const physics=makeWorld(world.authored_layout), timer=viaductLapTimer(course);
  const points=course.frames.map(f=>f.point);
  const road=pilotCourse({points:points.map((p,i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    const dx=b.x-a.x,dz=b.z-a.z,h=Math.hypot(dx,dz);
    return {x:p.x-2*dz/h,y:p.y,z:p.z+2*dx/h};
  })});
  const car=startPilot(road);
  let metres=0,reading,finished=false;
  try{
    for(let tick=0;tick<150*60;tick++){
      const control=driveLane(road,car,metres);
      metres=control.metres;
      const y=road.sample(metres).y;
      if(tick%5===0){
        const dx=Math.sin(car.yaw),dz=Math.cos(car.yaw);
        for(const [axle,track] of [[1.38,.84],[-1.22,.89]]) for(const side of [-track,track]){
          // At the ends an axle can already be over the adjoining public road.
          if(metres<4 || metres>road.length-4)continue;
          const ray=new RAPIER.Ray({x:car.x+axle*dx-side*dz,y:y+1,z:car.z+axle*dz+side*dx},{x:0,y:-1,z:0});
          const hit=physics.castRayAndGetNormal(ray,1.5,true);
          const id=hit?.collider.parent().userData.id;
          assert.ok(id?.startsWith("sd-summit-road-") || (reading?.laps===1 && id==="sd-torrey-road-0"),
            "wheel left the trial pavement at "+metres.toFixed(1)+" m on "+id);
        }
        reading=timer({x:car.x,y:y+.7,z:car.z},tick);
      }
      if(control.finished){finished=true;break;}
      previewStep(car,control,1/60);
    }
    assert.ok(finished);assert.equal(reading.laps,1);assert.ok(reading.last>0);
  }finally{physics.free();}
});

test("a complete descent records interpolated elapsed time once; a shortcut, wrong-way start or reset cannot finish",()=>{
  const [start,,,finish]=course.gates;
  const timer=viaductLapTimer(course);
  let reading;
  for(let tick=0;tick<course.length*3;tick+=4)reading=timer(sample(tick/3),tick);
  assert.equal(reading.laps,1);assert.equal(reading.next,null);
  assert.ok(Math.abs(reading.last-(finish.station-start.station)/20)<.02);
  assert.equal(reading.best,reading.last);
  for (const interrupt of ["off-road","teleport","missing-wheel","reverse","tick-reset"]) {
    const wrong=viaductLapTimer(course);
    let tick=0;
    for(let m=0;m<course.length;m+=2){
      tick+=6;
      if(m>=100 && m<140){
        const p=sample(m);
        reading=wrong(interrupt==="off-road"?{...p,y:p.y+15}:interrupt==="teleport"?sample(m+370):
          interrupt==="reverse"?sample(200-m):interrupt==="missing-wheel"?null:p,interrupt==="tick-reset"?0:tick);
      }else reading=wrong(sample(m),tick);
    }
    assert.equal(reading.laps,0,interrupt);
  }
  const uphill=viaductLapTimer(course);
  for(let m=course.length-2,t=0;m>0;m-=2)reading=uphill(sample(m),t+=6);
  assert.equal(reading.laps,0);assert.equal(reading.next,null);
});

test("solo timing requires the player's opt-in, survives a folded GPS and is released when the session changes",()=>{
  const session="driver:practice", wheels=[{grounded:true}];
  const send=(key,m,tick,id="mine")=>{
    const p=sample(m);
    updateSummitTrial(key,world,{tick,entities:[]},{id,position:[p.x,p.y+.6,p.z],wheels});
  };
  for(let m=0;m<160;m+=2)send(session,m,m*3);
  assert.equal(useSummitTrial.getState().active,null);
  armSummitTrial(course,world);
  assert.equal(useNavigationStore.getState().destination,course.frames[0].point);
  for(let m=0;m<course.length;m+=2)send(session,m,500+m*3);
  assert.equal(useSummitTrial.getState().active.reading.laps,1);
  assert.equal(useNavigationStore.getState().destination,null);
  useNavigationStore.getState().setDestination({x:4,z:9});
  send("new-room",10,4000);
  assert.equal(useSummitTrial.getState().active,null);
  assert.deepEqual(useNavigationStore.getState().destination,{x:4,z:9});
  armSummitTrial(course,world);
  send("new-room",0,5000,"mine");send("new-room",4,5005,"other-car");
  assert.equal(useSummitTrial.getState().active,null);
  leaveSummitTrial();
});
