import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./fixtures/threeCityCollisionWorld.mjs";
import {districtRoads} from "../src/worldBuilder/generation/binationalDistricts.ts";
import {partTransform} from "../src/worldBuilder/document/layoutDocument.ts";
import {regionalHead, regionalIndication, readRegionalSignals, signalPlans} from "../src/worldBuilder/roads/regionalSignals.ts";
import {streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const {objects}=doc.authored_layout, roads=districtRoads();
const object=id=>{const o=objects.find(o=>o.id===id);assert.ok(o,id);return o;};
const rad=Math.PI/180;
const near=(a,b,tolerance=.0002)=>assert.ok(Math.abs(a-b)<tolerance,a+" vs "+b);
const dot=(x,z,a,b)=>x*a+z*b;
const colors={horton:["red","green"],east:["green","red"],park:["amber","red"],barrio:["red","red","green"]};

test("shared signals reject stale rooms, lost heartbeats and conflicting aspects",()=>{
  const map={map_id:doc.map_id,combat_world_id:41,map_revision:"A"};
  const packet={world_id:41,map_revision:"A",junctions:colors};
  const read=(fields={})=>readRegionalSignals({...packet,...fields},41,map,1000);
  const state=read();
  const angled=regionalHead("bin-barrio-signal-head-2");
  assert.equal(regionalIndication(angled,state,1400,true),"green");
  assert.equal(regionalIndication(angled,null,1400,true),"red");
  assert.equal(regionalIndication(angled,state,4600,true),"red");
  for(const fields of [{world_id:42},{map_revision:"B"},{junctions:null},
    {junctions:{...colors,park:["green","amber"]}},{junctions:{...colors,barrio:["red","green"]}},
    {junctions:{...colors,horton:["red","blue"]}}])assert.equal(read(fields),null);
  for(const plan of signalPlans){
    const heads=plan.groups.map((group,i)=>regionalHead("bin-"+plan.id+"-signal-head-"+i));
    assert.deepEqual(heads.map(h=>regionalIndication(h,state,1800,true)),plan.groups.map(g=>colors[plan.id][g]));
    for(let ms=0;ms<84000;ms+=250) {
      const open=heads.filter(h=>regionalIndication(h,null,ms,false)!=="red");
      assert.ok(new Set(open.map(h=>h.group)).size<=1);
    }
  }
});

test("all 14 heads face their actual lanes, sit on brackets and clear the pavement",()=>{
  const signals=objects.filter(o=>o.piece==="downtown-signal-head");
  assert.equal(signals.length,14);
  for(const plan of signalPlans){
    const paths=plan.paths.map(id=>roads.find(r=>r.id==="bin-"+id));
    const center=[paths[0].points[0],paths[0].points.at(-1)].find(p=>
      paths.every(r=>[r.points[0],r.points.at(-1)].some(v=>v.toString()===p.toString())));
    assert.ok(center);
    const arms=paths.map(path=>{
      const start=path.points[0].toString()===center.toString(), b=path.points.at(start?1:-2);
      const x=b[0]-center[0], z=b[2]-center[2], length=Math.hypot(x,z);
      return {x:x/length,z:z/length,path,start};
    });
    for(const [i,{x,z,path,start}] of arms.entries()){
      const prefix="bin-"+plan.id+"-signal-", group=plan.groups[i];
      const bar=object(prefix+"line-"+i+"-"+group), head=object(prefix+"head-"+i), pole=object(prefix+"post-"+i);
      near(Math.cos(bar.yaw*rad),x);near(-Math.sin(bar.yaw*rad),z);
      near(-Math.cos(head.yaw*rad),x);near(Math.sin(head.yaw*rad),z);
      const base=partTransform(pole,pole.parts[0]).position;
      assert.ok(dot(base[0]-center[0],base[2]-center[2],x,z)<-5);
      for(const a of arms){
        const offset=[base[0]-center[0],base[2]-center[2]];
        if(dot(...offset,a.x,a.z)>-1) assert.ok(Math.abs(dot(...offset,a.z,-a.x))>a.path.width/2+.5);
      }
      assert.equal(pole.parts.length,3);
      for(const [j,brace] of pole.parts.slice(1).entries()){
        const {position:[u,y,v],size}=partTransform(pole,brace);
        near(y,head.position[1]+head.size[1]*(j===0?.02:.98));
        near(dot(u-head.position[0],v-head.position[2],z,-x)-size[0]/2,head.size[2]*.44);
        assert.equal(brace.solid,false);
      }
      // The two yellow lines and all edge/bike stripes stop before the bar.
      const deck=object(path.id+"-"+(start?0:path.points.length-2));
      for(const stripe of deck.parts.slice(1).filter(p=>p.solid===false && p.color!=="#f3f1db")){
        const {position:[u,,v],size}=partTransform(deck,stripe);
        near(dot(u-bar.position[0],v-bar.position[2],x,z)-Math.max(size[0],size[2])/2,.48);
      }
    }
  }
});

test("level crosswalks and bars stay on the road, with no controls on bends",async t=>{
  await RAPIER.init();
  const world=makeWorld(doc.authored_layout);
  let bars=0, samples=0;
  try{
    for(const o of objects.filter(o=>o.id.startsWith("bin-"))){
      for(const p of o.parts.filter(p=>(p.color??o.color)==="#f3f1db"&&!p.solid)){
        const {position:[x,y,z],size:[width,,depth],yaw}=partTransform(o,p);
        if(Math.abs(Math.min(width,depth)-.36)<.001)bars++;
        for(const f of [-.48,.48])for(const g of [-.48,.48]){
          const u=x+f*width*Math.cos(yaw)+g*depth*Math.sin(yaw);
          const v=z-f*width*Math.sin(yaw)+g*depth*Math.cos(yaw);
          const height=y+f*(p.rise??0)*o.size[1];
          const hit=world.castRay(new RAPIER.Ray({x:u,y:height+.25,z:v},{x:0,y:-1,z:0}),.5,true);
          assert.equal(hit?.collider.parent().userData.piece,"excavated-road",o.id);
          near(hit.toi,.275,.003);
          samples++;
        }
      }
    }
    assert.equal(bars,23);
    for(const sign of objects.filter(o=>o.piece==="regional-stop")){
      const [,name,end]=sign.id.match(/^(.+)-([01])-stop$/);
      const path=roads.find(r=>r.id===name), point=path.points.at(end==="0"?0:-1);
      assert.equal(roads.filter(r=>[r.points[0],r.points.at(-1)].some(p=>p.toString()===point.toString())).length,3);
      const {stopLine}=streetControls(sign)[0];
      const bars=object(name+"-0").parts.filter(p=>p.color==="#f3f1db").map(p=>partTransform(object(name+"-0"),p));
      assert.ok(bars.some(b=>Math.hypot(b.position[0]-stopLine[0],b.position[2]-stopLine[2])<.01));
    }
    t.diagnostic(samples+" paint corner checks");
  } finally {world.free();}
});
