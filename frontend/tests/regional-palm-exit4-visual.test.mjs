import palmFreewayPavement from "../../avenlab-server/src/world/palmFreewayPavement.json" with {type:"json"};
import assert from "node:assert/strict";
import test from "node:test";
import details from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {elevation} from "../src/world/palmNorthGarden.ts";
import {exit4Blocks} from "../src/world/palmExit4.ts";
import {exit4Center,exit4Earth,exit4KeyAt} from "../src/world/palmExit4Surface.ts";
import {signalLayers} from "../src/world/bayColors.ts";
import {palmLampSites} from "../src/world/palmAvenue.ts";
import {roadSigns} from "../src/world/roadSigns.ts";
import {roadProcessor} from "../src/world/regionalRoadProcessor.ts";

test("Both Exit 4 detail levels use the native lane and bank triangles exactly once",t=>{
  const pages=exit4Blocks();
  assert.ok(pages.size>1);
  const owners=new Set([...pages.values()].map(p=>p.key));
  const key=points=>points.map(Math.fround).join(",");
  for(const source of [plan.road,plan.soil])for(const face of source) {
    const [x,z]=exit4Center(face);
    if(source===plan.road)assert.ok(owners.has(exit4KeyAt(x,z)));
    assert.ok(exit4Earth(x,50,z)<=face.reduce((s,p)=>s+p[1]/3,0)-.395);
  }
  for(const full of [false,true]) {
    const layers=[...pages.values()].flatMap(p=>p.build(full,true));
    t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
    const concrete=(_,i)=>palmFreewayPavement.some(([start,end])=>i>=start && i<end);
    for(const [id,source] of [[2,plan.road.filter((f,i)=>!concrete(f,i))],[7,plan.road.filter(concrete)],[5,plan.soil]]) {
      const actual=[];
      for(const {geometry,layer} of layers)if(layer===id && (id!==7 || geometry.name==="I-5 pavement")) {
        const {array}=geometry.attributes.position;
        for(let i=0;i<array.length;i+=9)actual.push(key([...array.subarray(i,i+9)]));
      }
      assert.deepEqual(actual.sort(),source.map(face=>key(face.flat())).sort());
    }
    // At the crest the north parapet sits immediately beside the bike
    // lane. Both detail levels must follow the narrowed native edge.
    const rim=[];
    for(const {layer,geometry} of layers)if(layer===7){
      const p=geometry.attributes.position;
      for(let i=0;i<p.count;i++)if(p.getX(i)===7540 && p.getY(i)>13)rim.push(p.getZ(i));
    }
    assert.ok(Math.abs(Math.min(...rim)-(15475.615-9.55-.4))<.002);
    assert.ok(Math.abs(Math.max(...rim)-(15475.615+9.55+2.1))<.002);
    if(!full) {
      assert.ok(layers.every(l=>[2,5,7,8].includes(l.layer)));
      continue;
    }
    const lamps=palmLampSites(layers),signs=roadSigns(layers);
    assert.equal(lamps.filter(l=>l.mastGround===undefined).length,details.lamps.length);
    const masts=lamps.filter(l=>l.mastGround!==undefined);
    assert.equal(masts.filter(l=>l.x<7500).length,4);
    assert.equal(masts.filter(l=>l.x>=7500).length,3);
    for(const l of lamps) {
      if(exit4KeyAt(l.x,l.z)) {
        // One Coronado bridge lamp now projects over the paved median.
        // Its base must still be above the freeway, on the upper deck.
        assert.equal(l.mastGround,undefined);
        assert.deepEqual([l.x,l.z],[7550,15486.465]);
        assert.ok(l.y-elevation(plan.road,l.x,l.z)>7);
      }
      if(l.mastGround!==undefined) {
        // The entire concrete base, including its inside corner, clears
        // the northbound curb return and edge parking on Hollister.
        for(const dx of [-.29,.29])for(const dz of [-.29,.29]){
          assert.equal(exit4KeyAt(l.x+dx,l.z+dz),null);
          assert.ok(Number.isFinite(elevation(plan.soil,l.x+dx,l.z+dz)));
        }
        const fill=elevation(plan.soil,l.x,l.z);
        assert.ok(fill>=l.mastGround && fill<l.mastGround+.42);
      }
    }
    for(const text of ["OUTER RD","HOLLISTER ST","I-5 NORTH","I-5 SOUTH"])
      assert.ok(signs.some(s=>s.text===text),text);
    const exit=signs.find(s=>s.kind==="exit" && s.number==="4");
    assert.ok(exit && exit.text==="Coronado Ave" && Math.cos(exit.yaw)<0);
    // The down arrow must point at the separate ramp, clear of all four through lanes.
    const [sx,,sz]=exit.position;
    assert.ok(Math.abs(sz-15095)<.2 && Math.abs(sx-7199.81)<.2);
    const foot=[sx+6.5*Math.cos(exit.yaw),sz-6.5*Math.sin(exit.yaw)];
    assert.equal(exit4KeyAt(...foot),null);
    assert.ok(Number.isFinite(elevation(plan.soil,...foot)));
    assert.ok(signs.some(s=>s.kind==="street" && s.text==="CORONADO AVE" && Math.cos(s.yaw)<0));
    for(const [id,centers] of [[signalLayers.green,[7376.37]],[signalLayers.red,[7379.97,7383.57]]]) {
      const points=layers.filter(l=>l.layer===id).map(l=>l.geometry.attributes.position);
      for(const x of centers)assert.ok(points.some(p=>p.array.some((v,i)=>i%3===0 && Math.abs(v-x)<.2)));
    }
  }
});

test("An admitted Exit 4 lowers only the original earth directly under the ramp",async t=>{
  // Signed-sector format with a high terrain face and an independent road.
  const bytes=new ArrayBuffer(8+2*(8+36+12));
  new Uint8Array(bytes,0,8).set(new TextEncoder().encode("AVSURF01"));
  for(const offset of [8,64]) {
    const h=offset===8 ? 25 : 31;
    new Uint32Array(bytes,offset,2).set([3,1]);
    new Float32Array(bytes,offset+8,9).set([7380,h,15458,7380,h,15459,7800,h,15459]);
    new Uint32Array(bytes,offset+44,3).set([0,1,2]);
  }
  const controller=new AbortController();
  t.after(()=>controller.abort());
  const draw=roadProcessor(controller.signal,()=>{throw Error("use synchronous worker fallback");});
  for(const exit of [false,true]) {
    const layers=await draw(bytes,undefined,true,true,true,true,false,false,exit);
    t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
    const earth=layers.find(l=>l.layer===1).geometry.attributes.position;
    const deck=layers.find(l=>l.layer===2).geometry.attributes.position;
    assert.equal(deck.getY(0),31);
    assert.equal(earth.getY(2),25);
    assert.equal(earth.getY(0),exit ? Math.fround(exit4Earth(7380,25,15458)) : 25);
    if(exit)assert.ok(earth.getY(0)<12);
  }
  assert.equal(exit4Earth(7380,-1,15458),-1);
});
