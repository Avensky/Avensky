import assert from "node:assert/strict";
import test from "node:test";
import { approachPlan } from "../src/worldBuilder/roads/approachPlan.ts";
import { saturnApproaches } from "../src/world/palmSaturnSignals.ts";
import { palmWest } from "../src/world/palmWest.ts";
import { avenuePaint, palmLampSites } from "../src/world/palmAvenue.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { signalLenses } from "../src/world/palmSignalCycle.ts";
import { buildBackdrop } from "../src/world/regionalBackdrop.ts";

test("The builder selects split or long arms from local curb sockets and lane centres",()=>{
  const input={heading:"west",street:"CROSS ST",curb:[0,1,0],left:[-13],through:[-9,-5],right:true};
  const plan=(arm,control="signal")=>approachPlan({north:1,south:1,california:[arm]},4,control).masts;
  assert.equal(plan(input,"minor-stop"),undefined);
  const [side]=plan(input)[0].masts;
  assert.equal(side.span,-13);
  assert.deepEqual(side.heads.map(h=>h.r),[-13,-9,-5]);
  const [centre,curb]=plan({...input,median:[0,1,16]})[0].masts;
  assert.deepEqual([centre.span,curb.span],[7,-5]);
  assert.deepEqual([centre.lamp,curb.lamp],[false,true]);
  assert.throws(()=>plan({...input,through:[-5,-9]}),/ordered/);
});

test("Saturn has thirteen heads, four panels and one lamp per right mast",t=>{
  const california=saturnApproaches(6506);
  const plans=approachPlan({north:1,south:1,california},4,"signal").masts;
  assert.deepEqual(plans.map(a=>[a.heading,...a.masts.map(m=>m.heads.map(h=>h.face))]),[
    ["west",["through","left"],["through","right"]],
    ["east",["left","through","through"]],
    ["north",["left","through"],["left"]],
    ["south",["left","through"],["left"]],
  ]);
  for(const {masts} of plans.slice(2)) {
    assert.deepEqual(masts[0].plates.map(p=>p.arrows),[["left","left"],["through","right"]]);
    assert.ok(masts[1].heads[0].low);
  }
  const layers=palmWest();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const lamps=palmLampSites(layers).filter(p=>Math.abs(p.x-6506)<23 && Math.abs(p.z-14660)<34);
  assert.equal(lamps.length,4);
  const signs=roadSigns(layers).filter(s=>s.color==="blue");
  assert.deepEqual(signs.map(s=>s.text).sort(),["PALM AVE","PALM AVE","SATURN BLVD","SATURN BLVD"]);
  for(const {curb:[x,y,z]} of california) {
    assert.ok(lamps.some(p=>p.x===x && p.z===z && p.mastGround===y));
    assert.ok(signs.some(p=>Math.hypot(x-p.position[0],z-p.position[2])<.3));
  }
  // Check the finished, streamed lenses in world coordinates too.
  const faces={west:[],east:[],north:[],south:[]};
  for(const {geometry} of layers)for(const l of signalLenses(geometry)) {
    if(l.x!==6506 || l.k!==2)continue;
    const p=geometry.getAttribute("position"),i=l.start;
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i);
    const dir=l.main?(x<6506?"west":"east"):l.movement;
    const depth=dir==="west"?x-6489.1:dir==="east"?6527.2-x:dir==="north"?z-14628.8:14691.8-z;
    assert.ok(Math.abs(depth-.506)<.002);
    faces[dir].push(y>8?"high":"low");
  }
  assert.deepEqual(Object.values(faces).map(list=>list.sort()),[
    ["high","high","low","low"],["high","high","high"],["high","high","low"],["high","high","low"],
  ]);
});

test("No yellow lines beside raised Palm islands and no water surface at Saturn",t=>{
  const west=palmWest(),east=avenuePaint();
  const terrain=buildBackdrop(6528,14656,[west.map(l=>l.layer===5?{...l,reliefGround:true}:l)],false);
  t.after(()=>[...west,...east,...terrain].forEach(l=>l.geometry.dispose()));
  assert.ok(terrain.length>0 && terrain.every(l=>l.layer!==6));
  for(const {geometry,layer} of east)if(layer===4) {
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++)if(p.getX(i)>6526 && p.getX(i)<6700)
      assert.ok(Math.abs(p.getZ(i)-14665)>10);
  }
  for(const {geometry,layer} of west)if(layer===4) {
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++)if(p.getX(i)>6310 && p.getX(i)<6490)
      assert.ok(Math.abs(p.getZ(i)-14663)>10);
  }
});
