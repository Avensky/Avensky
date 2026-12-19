import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {setTimeout as pause} from 'node:timers/promises';
import {mapExport} from '../../frontend/src/worldBuilder/document/mapDocument.ts';
import {excavationRun} from '../../frontend/src/worldBuilder/generation/excavationProfile.ts';
import {lakeMap} from '../../frontend/src/worldBuilder/generation/lakeAster.ts';
import {cameraWater} from '../../frontend/src/worldBuilder/generation/waterRegions.ts';
import {driveLane,pilotCourse} from '../../frontend/src/navigation/lanes/lanePilot.ts';
import {binary,observedVehicle,spawnGroundedPair,withDrivers} from './driver-fixture.mjs';

const installed=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
function fixture(layout){
  const prefix='south-bay-tube-road-';
  const spans=Array.from({length:6},(_,i)=>excavationRun(layout.objects.find(o=>o.id===prefix+(i+9))));
  assert.ok(spans.every(s=>s?.width>9));
  const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
  const mid=[mix(spans[0].a,spans[0].b,.3),...spans.slice(0,-1).map(s=>s.b),mix(spans.at(-1).a,spans.at(-1).b,.7)];
  const a=mid[0],b=mid.at(-1),dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
  assert.ok(len>100&&mid.every(p=>p[1]<-10),'requires a deep public tunnel section');
  const lane=direction=>(direction===1?mid:[...mid].reverse()).map(([x,y,z])=>({
    x:x+direction*2.2*dz/len,y,z:z-direction*2.2*dx/len}));
  const paths=[lane(1),lane(-1)],map='coastal_district';
  const objects=layout.objects.filter(o=>{
    const r=Math.hypot(o.size[0],o.size[2])/2;
    return o.position[0]+r>=Math.min(a[0],b[0])-18&&o.position[0]-r<=Math.max(a[0],b[0])+18&&
      o.position[2]+r>=Math.min(a[2],b[2])-18&&o.position[2]-r<=Math.max(a[2],b[2])+18;
  });
  const bounded={...layout,map_id:map,objects,groups:[],spawns:layout.spawns.slice(0,2).map((s,i)=>{
    const [a,b]=paths[i];return {...s,position:[a.x,a.y,a.z],yaw:Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI};
  })};
  const document=JSON.parse(mapExport(lakeMap(bounded,'Native South Bay public bore drive')));
  assert.ok(Buffer.byteLength(JSON.stringify(document))<1024*1024-2048);
  const water=cameraWater(document),courses=paths.map(points=>pilotCourse({points}));
  for(const p of paths[0]){
    assert.equal(water.submergedAt(p.x,p.y+1,p.z),false,'dry bore');
    assert.equal(water.submergedAt(p.x,-.6,p.z),true,'water above the bore in this fixture');
  }
  const witnesses=spans.slice(0,-1).map(s=>({x:s.b[0],z:s.b[2]}));
  return {map,document,water,courses,len,witnesses};
}

test('two native BRZs pass underwater across five sealed public bore seams',{
  skip:!binary&&'Set AVENSKY_TEST_GAME_BIN to the real game server',timeout:140000,
},async t=>{
  const {map,document,water,courses,len,witnesses}=fixture(JSON.parse(await readFile(installed,'utf8')).authored_layout);
  await withDrivers(async connect=>{
    const drivers=[await connect('StrandBoreWest','female'),await connect('StrandBoreEast','male')];
    const owner=drivers[0],{world_id}=await owner.ok('world_create',{map,name:'Bay bore crossing',listed:true});
    await owner.ok('mode_join',{mode:'editor',map,hero:'brz'});
    await owner.ok('editor_apply',{world_id,document});await owner.ok('mode_leave');
    await spawnGroundedPair(drivers,world_id,map);
    const distances=(car,p)=>Math.hypot(car.position[0]-p.x,car.position[2]-p.z);
    const assigned=drivers.map(d=>distances(d.vehicle(),courses[0].sample(0))<distances(d.vehicle(),courses[1].sample(0))?0:1);
    assert.notEqual(assigned[0],assigned[1]);
    const meters=[0,0],peak=[0,0],ticks=[new Set(),new Set()],seams=drivers.map(()=>drivers.map(()=>new Set()));
    let minY=Infinity,maxError=0,seq=0;const until=Date.now()+85000;
    while(Date.now()<until){
      for(const [j,observer] of drivers.entries()){
        ticks[j].add(observer.latest.get('snapshot').data.tick);
        for(const [i,driver] of drivers.entries()){
          const car=observedVehicle(observer,driver),[x,y,z]=car.position;
          assert.equal(car.room_id,world_id);
          assert.ok(y< -8&&car.wheels.length===4&&car.wheels.every(w=>w.grounded),'ground contact lost or resurfaced: '+car.position);
          assert.equal(water.submergedAt(x,y,z),false);
          const floor=water.roadFloorAt(x,y,z);
          assert.ok(floor!==null&&y-floor>.55&&y-floor<1.5,'wrong road deck: '+car.position);
          minY=Math.min(minY,y);
          for(const wheel of car.wheels){
            const [wx,wy,wz]=wheel.position,tyreY=wy-wheel.radius;
            const h=water.roadFloorAt(wx,wy,wz);
            assert.ok(h!==null&&Math.abs(tyreY-h)<.12,'tyre lost tunnel pavement at '+wheel.position);
            maxError=Math.max(maxError,Math.abs(tyreY-h));
          }
          for(const [k,joint] of witnesses.entries())if(distances(car,joint)<4)seams[j][i].add(k);
        }
      }
      for(const [i,d] of drivers.entries()){
        const car=d.vehicle(),[qx,qy,qz,qw]=car.rotation,course=courses[assigned[i]];
        const yaw=Math.atan2(2*(qx*qz+qy*qw),1-2*(qx*qx+qy*qy));
        const control=driveLane(course,{x:car.position[0],z:car.position[2],yaw,speed:car.speed},meters[i]);
        meters[i]=control.metres;peak[i]=Math.max(peak[i],car.speed);
        const remaining=course.length-meters[i],target=remaining<4?0:Math.min(8,Math.sqrt(Math.max(0,remaining-2)*5));
        d.send({type:'input',seq:++seq,dt:1/30,steer:Math.max(-1,Math.min(1,-control.steering*.68/.6)),
          throttle:car.speed<target?control.throttle:0,brake:Math.max(control.brake,Math.min(1,Math.max(0,(car.speed-target)*.4))),
          handbrake:0,vehicleMask:1,playerMask:0});
      }
      if(drivers.every((d,i)=>courses[assigned[i]].length-meters[i]<4&&d.vehicle().speed<.6)){
        assert.ok(ticks.every(set=>set.size>=50)&&peak.every(v=>v>4)&&minY< -11);
        assert.ok(seams.flat().every(set=>set.size===5),'both sockets must see each car cross all five witnesses');
        t.diagnostic(JSON.stringify({publicBoreLengthMetres:len,progressMetres:meters,snapshotCounts:ticks.map(s=>s.size),
          peakSpeedMetresPerSecond:peak,minimumChassisHeight:minY,maxTyreErrorMetres:maxError}));return;
      }
      await pause(33);
    }
    assert.fail('Native bore drive timed out: '+JSON.stringify({meters,positions:drivers.map(d=>d.vehicle().position)}));
  },25000);
});
