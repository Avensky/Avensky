import assert from "node:assert/strict";
import test from "node:test";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import ground from "../../avenlab-server/src/world/streetGround.json" with {type:"json"};
import boundary from "../../scripts/gis/ib-perimeter.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {gridCrossings} from "../src/worldBuilder/roads/palmGridLinks.ts";

const avenue=streets.links.find(s=>s.name==="Imperial Beach / Coronado");
const crossings=gridCrossings().filter(c=>c.south && c.name!=="9th");
const saturn=crossings.find(c=>c.name==="Saturn");
const ninth=4546.55;
const close=(a,b)=>Math.abs(a-b)<.0005;

test("The estimated block surface retains every IB coast and channel boundary height",()=>{
  const patch=ground.patches.find(p=>p.step===10);
  const sampled=new Set();
  for(const {x,z,dx,dz,cm} of boundary) {
    cm.forEach((h,k)=>{
      const u=x+dx*k, v=z+dz*k;
      const i=(u-Math.round(patch.x))/patch.step, j=(v-Math.round(patch.z))/patch.step;
      assert.equal(patch.rows[j][i],h,"IB edge at "+u+", "+v);
      sampled.add(u+","+v);
    });
  }
  assert.equal(sampled.size,203);
});

// Each arm terminates on the negative side of the through road. Use local
// station and transverse coordinates so the same check works on Saturn.
function landing(road,arm,station,center) {
  const label=arm.name+" at "+road.name;
  const [end,axis,height,width,fall]=arm.rows.at(-1);
  const half=samplePalm(road.rows,station)[3];
  assert.ok(close(axis,station) && close(end,center-half) && fall===0,label);
  assert.ok(road.openings.some(([s,w,left,right])=>
    close(s,station) && w===width && left && !right),label);
  const pad=road.rows.filter(([s])=>Math.abs(s-station)<=width+.0005);
  assert.ok(pad.length>=2 && close(pad[0][0],station-width) && close(pad.at(-1)[0],station+width),label);
  for(const [,c,h,w,g] of pad) assert.deepEqual([c,h,w,g],[center,height,half,0],label);
}

test("All ten mapped IB approaches and the west arm of Donax share level pavement at the traced crossing",()=>{
  assert.equal(crossings.length,10);
  for(const {name,south:[x,z]} of crossings) {
    const arm=streets.roads.find(r=>r.name===name && close(r.rows.at(-1)[1],x));
    assert.ok(arm,"Missing south approach on "+name);
    landing(avenue,arm,x,z);
    if(name==="Saturn") {
      const [u,v]=saturn.donax;
      landing(arm,streets.links.find(s=>s.name==="Donax"),v,u);
    }
  }
});

test("The 9th tie holds its installed height while the IB profile keeps the dip east of 13th and rise to Saturn",()=>{
  const row=x=>samplePalm(avenue.rows,x);
  assert.deepEqual(row(ninth).slice(1,3),[15462.2,3.09]);
  // Relative LiDAR rise cancels the choice of water datum.
  assert.ok(Math.abs(row(saturn.south[0])[2]-row(ninth)[2]-8.591)<.02);
  const crest=crossings.find(c=>c.name==="13th").south[0];
  assert.ok(row(crest)[2]-row(5535)[2]>3);
});

test("Both IB drive guides stay in their own through lane and follow its crossfall",()=>{
  const east=saturn.south[0];
  const armHalf=avenue.openings.find(([x])=>x===east)[1];
  for(const [key,dir,start,stop] of [["coronadoWest",-1,4521,east-1],["coronadoEast",1,4524,east-armHalf-7.5]]) {
    const route=streets.routes[key];
    assert.ok(route?.length>1,key);
    const ordered=dir===1?route:route.toReversed();
    assert.ok(close(ordered[0][0],start) && close(ordered.at(-1)[0],stop),key);
    for(const [i,[x,y,z]] of ordered.entries()) {
      const [,c,h,half,g]=samplePalm(avenue.rows,x);
      const d=(z-c)*dir;
      assert.ok(close(d,2.1) && d+.83<half && close(y,h-d*g),key+" at "+x);
      if(i) {
        const step=x-ordered[i-1][0];
        assert.ok(step>0 && step<=9.001,key+" station spacing at "+x);
      }
    }
  }
});
