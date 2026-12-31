import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {miniSanDiegoRoads} from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";
import {freewaySurfaceParts} from "../src/worldBuilder/generation/freewayPaint.ts";
import {partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {excavationRun} from "../src/worldBuilder/generation/excavationProfile.ts";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";

const layout=JSON.parse(fs.readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url))).authored_layout;
const network=miniSanDiegoRoads();
const {interchange}=network;
const between=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const length=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

test("the two-level diamond connects four one-way slips only to the matching through direction",()=>{
  const map=buildDrivingMap(layout.objects);
  const incoming=id=>map.lanes.filter(l=>l.next.includes(id));
  for(const arm of interchange.ramps) {
    const pieces=arm.points.slice(1).map((_,i)=>arm.id+"-road-"+i);
    const route=pieces.map(id=>map.lanes.findIndex(l=>l.road===id));
    assert.ok(route.every(i=>i>=0),arm.id);
    for(let i=0;i<route.length-1;i++)assert.ok(map.lanes[route[i]].next.includes(route[i+1]),pieces[i]);
    const exit=arm.id.endsWith("-off");
    const upper=exit?incoming(route[0]):map.lanes[route.at(-1)].next.map(i=>map.lanes[i]);
    assert.ok(upper.length>0 && upper.every(l=>l.road.startsWith("sd-coast-link-road-") &&
      (arm.id.includes("-nb-") ? l.end.z<l.start.z:l.end.z>l.start.z)),arm.id);
    const lower=exit?map.lanes[route.at(-1)].next.map(i=>map.lanes[i]):incoming(route[0]);
    assert.ok(lower.some(l=>l.road.startsWith("sd-valley-parkway-road-")),arm.id);
  }
  assert.ok(map.lanes.filter(l=>l.road.startsWith("sd-coast-link-road-")).every(l=>l.next.every(i=>
    !map.lanes[i].road.startsWith("sd-valley-parkway-road-"))),"freeway never turns through its bridge deck");
});

test("paint repeats in local coordinates and concrete dividers retain a real collision on export",()=>{
  const highway=layout.objects.filter(o=>/^sd-(inland|coast-link)-road-\d+$/.test(o.id));
  const divided=highway.filter(o=>o.parts.some(p=>p.solid!==false && p.color==="#a9a69e"));
  assert.ok(divided.length>highway.length*.8);
  assert.ok(divided.some(panel=>freewaySurfaceParts(panel).some(p=>p.color==="#83827b")));
  for(const panel of divided){
    const parts=freewaySurfaceParts(structuredClone(panel));
    assert.ok(parts.filter(p=>p.color==="#e9b949").length===2);
    assert.equal(parts.filter(p=>p.solid!==false).length,2);
    assert.ok(parts.every(p=>p.color!=="#e7e6d5"));
    assert.ok(parts.some(p=>p.color==="#c5c0b5"));
  }
});

test("native collision keeps tires on all four ramps and a 4.3m truck under the viaduct",async()=>{
  await RAPIER.init();
  const world=makeWorld(layout);
  const box=new RAPIER.Cuboid(1.25,2.15,3.5);
  const check=(x,z,y,expected,label)=>{
    const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+.7,z},{x:0,y:-1,z:0}),1.4,true);
    assert.ok(hit && expected(hit.collider.parent().userData),label+" unpaved wheel: "+hit?.collider.parent()?.userData?.id);
    assert.ok(Math.abs(.7-hit.toi)<.16,label+" abrupt surface change "+(.7-hit.toi));
  };
  try{
    for(const ramp of interchange.ramps)for(let i=1;i<ramp.points.length;i++){
      const a=ramp.points[i-1],b=ramp.points[i],d=length(a,b);
      assert.ok(Math.abs(b[1]-a[1])/d <.085, ramp.id+" grade");
      for(let step=0;step<=Math.ceil(d);step++){
        const p=between(a,b,step/Math.ceil(d));
        for(const side of [-.9,.9])check(p[0]+(b[2]-a[2])*side/d,p[2]-(b[0]-a[0])*side/d,p[1],o=>o?.piece==="excavated-road",ramp.id);
      }
    }
    for(const ramp of interchange.ramps){
      const hatches=layout.objects.filter(o=>o.id.startsWith(ramp.id+"-gore-"));
      assert.ok(hatches.length>0,ramp.id+" has painted separation");
      for(const hatch of hatches){
        assert.equal(hatch.solid,false);
        const [x,y,z]=hatch.position, angle=hatch.yaw*Math.PI/180;
        for(const f of [-.47,0,.47])
          check(x+Math.sin(angle)*f*hatch.size[2],z+Math.cos(angle)*f*hatch.size[2],y,
            o=>o?.piece==="excavated-road",hatch.id);
      }
      const middle=layout.objects.find(o=>o.id===ramp.id+"-road-8"), deck=excavationRun(middle);
      const left=partTransform(middle,middle.parts.find(p=>p.color==="#e9b949")).position;
      assert.ok((left[0]-middle.position[0])*(deck.b[2]-deck.a[2])-(left[2]-middle.position[2])*(deck.b[0]-deck.a[0])>0,
        ramp.id+" yellow shoulder must follow the left of travel");
    }
    const [cx,y,cz]=interchange.center, q={x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2};
    for(const side of [-5.1,5.1])for(let offset=-17;offset<=17;offset+=.75){
      check(cx+offset,cz+side,y,o=>o?.id.startsWith("sd-valley-parkway-road-"),"underpass");
      assert.ok(!world.intersectionWithShape({x:cx+offset,y:y+2.20,z:cz+side},q,box),"blocked lower street");
    }
    const through=layout.objects.filter(o=>o.id.startsWith("sd-coast-link-road-")).map(excavationRun).filter(Boolean);
    assert.ok(through.some(run=>Math.abs(run.b[0]-cx)<.02 && run.b[1]-y>7.5));
  }finally{world.free();}
});
