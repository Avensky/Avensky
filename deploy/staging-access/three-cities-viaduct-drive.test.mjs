import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {setTimeout as pause} from "node:timers/promises";
import {mapExport} from "../../frontend/src/worldBuilder/document/mapDocument.ts";
import {lakeMap} from "../../frontend/src/worldBuilder/generation/lakeAster.ts";
import {binary,observedVehicle,spawnGroundedPair,withDrivers} from "./driver-fixture.mjs";

const installed=new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url);

test("two drivers complete a lane-separated overtake across the Downtown viaduct joint",{
  skip:!binary && "Set AVENSKY_TEST_GAME_BIN to the game server",timeout:120000,
},async t=>withDrivers(async connect=>{
  const source=JSON.parse(await readFile(installed,"utf8")).authored_layout;
  const decks=[0,1].map(i=>source.objects.find(o=>o.id==="inner-viaduct-chord-"+i));
  assert.ok(decks.every(o=>o?.terrain?.columns===4),"Both installed sections of the Downtown crossing must exist");
  const rows=decks.flatMap(o=>{
    assert.equal(o.yaw,0);
    // The two interior columns are the road. Outer columns form the barriers.
    return o.terrain.points.filter((_,i)=>i%4===1).map((p,j)=>{
      const q=o.terrain.points[4*j+2];
      return p.map((n,k)=>o.position[k]+(n+q[k])*o.size[k]/2);
    });
  }).sort((a,b)=>a[0]-b[0]);
  const seamX=decks[1].position[0]+decks[1].size[0]*decks[1].terrain.points[1][0];
  const startX=seamX-70, goalX=seamX+90;
  function surface(x) {
    const i=rows.findIndex(p=>p[0]>=x);
    assert.ok(i>0,"BRZ must stay on the measured sections");
    const a=rows[i-1],b=rows[i],fraction=(x-a[0])/(b[0]-a[0]);
    return [a[1]+(b[1]-a[1])*fraction,a[2]+(b[2]-a[2])*fraction];
  }
  const [,centerZ]=surface(startX), lanes=[centerZ+1.95,centerZ+5.85];
  // All nearby installed collision, including the street under the crossing,
  // is replayed in a disposable room. Only the two starting pads are relocated.
  const nearby=source.objects.filter(o=>{
    const r=Math.hypot(o.size[0],o.size[2])/2;
    return o.position[0]+r>=startX-15 && o.position[0]-r<=goalX+80 &&
      o.position[2]+r>=centerZ-15 && o.position[2]-r<=centerZ+20;
  });
  const map="coastal_district",layout={...source,map_id:map,objects:nearby,groups:[],
    spawns:source.spawns.map((pad,i)=>{
      // The normal spawn selector needs six metres between occupied pads.
      const x=startX+8*i;
      return {...pad,position:[x,surface(x)[0],lanes[i]],yaw:90};
    })};
  const document=JSON.parse(mapExport(lakeMap(layout,"Downtown viaduct driving check")));
  const drivers=[await connect("ViaductInside","male"),await connect("ViaductOutside","female")];
  const owner=drivers[0],{world_id}=await owner.ok("world_create",{map,name:"Municipal viaduct",listed:true});
  await owner.ok("mode_join",{mode:"editor",map,hero:"brz"});
  await owner.ok("editor_apply",{world_id,document});
  await owner.ok("mode_leave");
  await spawnGroundedPair(drivers,world_id,map);

  const lane=drivers.map(d=>lanes.reduce((a,b)=>
    Math.abs(d.vehicle().position[2]-a)<Math.abs(d.vehicle().position[2]-b)?a:b));
  assert.notEqual(lane[0],lane[1]);
  const started=drivers.map(d=>d.vehicle().position[0]),peaks=[0,0];
  const rear=started[0]<started[1]?0:1;
  assert.ok(Math.abs(started[rear]-startX)<1 && Math.abs(started[1-rear]-startX-8)<1,
    "Both BRZs must depart their installed deck stations");
  const ticks=new Set(),pastSeam=new Set(),alongside=new Set(),passed=new Set();
  let minSeparation=Infinity,maxSeparation=0;
  const deadline=Date.now()+80000;
  for(let seq=1;Date.now()<deadline;seq++) {
    let finished=true;
    for(const [j,observer] of drivers.entries()) {
      const cars=drivers.map(d=>observedVehicle(observer,d));
      const separation=Math.abs(cars[0].position[2]-cars[1].position[2]);
      minSeparation=Math.min(minSeparation,separation);
      maxSeparation=Math.max(maxSeparation,separation);
      assert.ok(separation>3.1 && separation<4.7,"Cars lost adjacent lane separation: "+separation);
      for(const [i,car] of cars.entries()) {
        const [x,y,z]=car.position, [roadY]=surface(x);
        assert.ok(Math.abs(z-lane[i])<.65,"BRZ left its lane: "+car.position);
        assert.equal(car.wheels.filter(w=>w.grounded).length,4,"BRZ lost tire contact: "+car.position);
        assert.ok(y-roadY>.55 && y-roadY<1.45,"BRZ chassis is off the elevated deck: "+car.position);
        peaks[i]=Math.max(peaks[i],car.speed);
        if(x<goalX)finished=false;
      }
      const lead=cars[rear].position[0]-cars[1-rear].position[0];
      if(Math.abs(lead)<2)alongside.add(j);
      if(lead>2 && alongside.has(j))passed.add(j);
      if(cars.every(c=>c.position[0]>seamX+3))pastSeam.add(j);
    }
    ticks.add(drivers[0].latest.get("snapshot").data.tick);
    if(finished) {
      assert.equal(pastSeam.size,2);
      assert.equal(passed.size,2,"Both drivers must see the overtake");
      assert.ok(peaks.every(v=>v>10) && ticks.size>=30);
      const distances=drivers.map((d,i)=>d.vehicle().position[0]-started[i]);
      assert.ok(Math.min(...distances)>=150);
      const metres=distances.map(m=>m.toFixed(1));
      t.diagnostic(`BRZ distances ${metres.join(" / ")} m, peak speeds ${peaks.map(s=>(3.6*s).toFixed(1)).join(" / ")} km/h; lateral separation ${minSeparation.toFixed(2)}–${maxSeparation.toFixed(2)} m across ${ticks.size} server snapshots.`);
      return;
    }
    for(const [i,d] of drivers.entries()) {
      const v=d.vehicle().speed, target=i===rear?16:12;
      d.send({type:"input",seq,dt:1/30,steer:0,throttle:v<target ? .85 : 0,
        brake:v>target+1 ? .18 : 0,handbrake:0,vehicleMask:1,playerMask:0});
    }
    await pause(33);
  }
  assert.fail("Viaduct two-driver run timed out: "+JSON.stringify(drivers.map(d=>d.vehicle().position)));
}));
