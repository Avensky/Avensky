import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {walkFaces} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {mountWalkFaces} from "../src/worldBuilder/roads/signalMast.ts";
import {gridCorners} from "../src/worldBuilder/roads/gridCorners.ts";
import {gridDetails,isGridReturn} from "../src/worldBuilder/scene/gridDetailGeometry.ts";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const grid=doc.authored_layout.objects.filter(o=>o.id.startsWith("bin-horton-"));
const returns=grid.filter(isGridReturn);
const backs=grid.filter(o=>o.id.startsWith("bin-horton-back-"));
const links=grid.filter(o=>o.id.startsWith("bin-horton-bike-"));
const local=(o,u,v)=>partTransform(o,{position:[u/o.size[0],0,v/o.size[2]],size:[1,1,1]}).position;
const near=(a,b,eps=.001)=>assert.ok(Math.abs(a-b)<eps,a+" vs "+b);

test("each T has two returns and a continuous curb opposite the stem in every orientation",()=>{
  const axes=[[1,0],[0,1],[-1,0],[0,-1]];
  for(const [x,z] of axes){
    const arms=axes.filter(([a,b])=>a!==-x||b!==-z);
    const pieces=gridCorners("test",[0,4,0],10,arms);
    const corners=pieces.filter(isGridReturn);
    assert.equal(corners.length,2);
    for(const o of corners)near(o.position[0]*x+o.position[2]*z,6.1);
    const back=pieces.find(o=>o.name.startsWith("Continuous"));
    near(back.position[0]*x+back.position[2]*z,-6.1);
    const bike=pieces.find(o=>o.piece==="lane-paint");
    assert.equal(bike.solid,false);
    for(const part of bike.parts){
      assert.ok(!part.solid);
      near(Math.abs(part.position[2]*10),4.14);
      const [u,,v]=partTransform(bike,part).position;
      near(u*x+v*z,part.position[2]*10);
      assert.ok(part.size[0]>1 && part.size[2]<.2);
    }
  }
  assert.equal(returns.length,10);
  assert.equal(backs.length,3);
  assert.equal(links.length,4);
  const four=links.filter(link=>link.parts.some(p=>p.size[2]>1));
  assert.equal(four.length,1);
  assert.equal(four[0].parts.filter(p=>p.size[0]>p.size[2]).length,four[0].parts.length/2);
});

test("the installed returns support foot traffic inside the curve and tires outside it",async()=>{
  await RAPIER.init();
  const world=makeWorld(doc.authored_layout);
  try{
    function height(o,u,v,clear=false){
      const [x,y,z]=local(o,u,v);
      const hit=world.castRay(new RAPIER.Ray({x,y:y+1,z},{x:0,y:-1,z:0}),2,true,
        undefined,undefined,undefined,undefined,c=>c.parent().userData.id===o.id);
      if(clear){assert.equal(hit,null,o.id+" through lane");return;}
      assert.ok(hit,o.id);
      return 1-hit.toi;
    }
    for(const o of returns){
      for(let j=1;j<60;j++){
        const t=j*Math.PI/120;
        for(const r of [2.04,2.36]){
          const a=1.1-r*Math.cos(t),b=1.1-r*Math.sin(t);
          if(Math.min(a,b)<-1.1)continue;
          near(height(o,a,b),r<2.2?.3:.147,.002);
        }
      }
    }
    for(const o of backs)for(let i=-24;i<=24;i++){
      const u=i*o.size[0]/49;
      if(o.id==="bin-horton-back-cross-0-0-1" && Math.abs(u)<6.4)height(o,u,.85,true);
      else near(height(o,u,.85),.30);
    }
  }finally{world.free();}
});

test("all thirteen crosswalks align with paired level ramps, clear of the stop bars",()=>{
  const landings=[],stripes=[],bars=[];
  for(const o of grid)for(const part of o.parts){
    const {position:p,size:[length,,width]}=partTransform(o,part);
    if(o.id.includes("-walk-") && part.solid && !part.rise && Math.abs(length-2)<.001)
      landings.push(p);
    if((part.color??o.color)==="#f3f1db"){
      if(Math.abs(length-2)<.001)stripes.push(p);
      if(Math.abs(length-.36)<.001)bars.push(p);
    }
  }
  assert.equal(landings.length,26);
  const displays=mountWalkFaces(grid.flatMap(walkFaces),grid);
  assert.equal(displays.length,8);
  for(const face of displays){
    assert.ok(face.arm,face.id+" needs a separate post in the ramp");
    for(const p of landings)assert.ok(Math.hypot(p[0]-face.position[0],p[2]-face.position[2])>1.5);
  }
  assert.equal(stripes.length,13*9);
  assert.equal(bars.length,13);
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  for(const a of landings){
    const b=landings.find(p=>Math.abs(dist(a,p)-12.4304)<.001 && Math.abs(p[1]-a[1])<.001);
    assert.ok(b,String(a));
    const line=stripes.filter(p=>Math.abs(dist(a,p)+dist(p,b)-dist(a,b))<.00001);
    assert.equal(line.length,9);
    const mid=a.map((v,i)=>(v+b[i])/2);
    const bar=bars.find(p=>dist(p,mid)<4);
    assert.ok(bar);
    near(Math.abs((a[0]-b[0])*(bar[2]-mid[2])-(a[2]-b[2])*(bar[0]-mid[0]))/dist(a,b),2);
  }
});

test("corner meshes, tactile strips and two-way bike symbols follow visible objects at both detail levels",()=>{
  const detailed=gridDetails(grid),low=gridDetails(grid,true);
  assert.ok(low.positions.length<detailed.positions.length);
  for(const {positions,colors,owners} of [detailed,low]){
    assert.equal(positions.length,colors.length);
    assert.ok(positions.every(Number.isFinite));
    assert.equal(positions.length,owners.length*9);
    for(const o of grid.filter(o=>isGridReturn(o)||o.piece==="excavated-road"||o.id.includes("-walk-")&&o.parts.some(p=>p.solid&&Math.abs(p.size[0]*o.size[0]-2)<.001)))
      assert.ok(owners.includes(o.id),o.id);
  }
  assert.deepEqual(gridDetails([]).owners,[]);
  const edges=gridDetails(backs).owners;
  for(const walk of backs)assert.equal(edges.filter(id=>id===walk.id).length,
    walk.id==="bin-horton-back-cross-0-0-1"?4:2);
});

test("only the two remaining terminating approaches show split arrows, even in a single streamed road batch",()=>{
  const splits=[];
  for(const road of grid.filter(o=>o.piece==="excavated-road")){
    const isolated=gridDetails([road],true,grid);
    const through=gridDetails([road],true,[]);
    if(isolated.owners.length!==through.owners.length)splits.push(road.id);
    const angle=road.yaw*Math.PI/180;
    for(let j=0;j<isolated.positions.length;j+=3){
      const [x,y,z]=isolated.positions.slice(j,j+3);
      const u=(x-road.position[0])*Math.cos(angle)-(z-road.position[2])*Math.sin(angle);
      const v=(x-road.position[0])*Math.sin(angle)+(z-road.position[2])*Math.cos(angle);
      const stripe=road.parts.find(p=>p.color==="#3a8976" && Math.abs(p.position[2]*road.size[2]-v)<.66);
      assert.ok(stripe,road.id);
      const t=(u-stripe.position[0]*road.size[0])/(stripe.size[0]*road.size[0]);
      assert.ok(t*Math.sign(v)>0 && Math.abs(t)<.5);
      near(y-road.position[1],(stripe.position[1]+stripe.size[1]/2+stripe.rise*t)*road.size[1]+.009);
    }
  }
  assert.deepEqual(splits.sort(),["bin-horton-avenue-1-1-0","bin-horton-cross-1-0-0"]);
});
