import test from "node:test";
import assert from "node:assert/strict";
import {coronadoExit,exitApproach} from "../src/worldBuilder/roads/exitApproach.ts";
import {buildPalmExit4} from "../src/worldBuilder/roads/palmExit4.ts";
import {faceElevation,elevation} from "../src/world/palmNorthGarden.ts";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import detail from "../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};

test("Exit 4 preserves the five arrow groups and the driver's left, through and right",()=>{
  assert.deepEqual(buildPalmExit4(crossing,streets),{...plan,...detail});
  const fan=exitApproach(coronadoExit);
  assert.deepEqual(detail.arrowGroups.map(g=>g.centers.length),[1,2,2,3,3]);
  for(const {distance,centers,movements} of detail.arrowGroups){
    assert.equal(fan(distance).count,centers.length);
    if(centers.length===3){
      assert.deepEqual(movements,["left","through","right"]);
      assert.ok(centers[0][0]>centers[1][0] && centers[1][0]>centers[2][0]);
    }
  }
  for(let d=0;d<=200;d++) {
    const step=fan(d).width-fan(d+1).width;
    assert.ok(step>=0 && step<.16);
  }
  assert.throws(()=>exitApproach({...coronadoExit,widen:[{start:72,end:42},{start:68,end:38}]}));
  assert.throws(()=>exitApproach({...coronadoExit,turns:["left","right"]}));
});

test("The outside lane crosses both exact seams, separates below the avenue and retains every stripe",()=>{
  const [z,x,y]=crossing.south.at(-1);
  for(const d of [-8.95,0,8.95])assert.ok(Math.abs(elevation(plan.road,x+d,z)-y)<.001);
  const [lip,mid,h,half]=streets.links.at(-1).rows.at(-1);
  for(const d of [-half,0,half])assert.ok(Math.abs(elevation(plan.road,lip,mid+d)-h)<.001);
  assert.ok(h-elevation(plan.road,7520.19,mid)>6);
  assert.ok(!Number.isFinite(elevation(plan.road,7420,mid)));
  assert.ok(!Number.isFinite(elevation(plan.road,7393,15465)));
  for(const [,a,b,c] of detail.paint)for(const [x,y,z] of [a,b,c]) {
    const gap=y-elevation(plan.road,x,z);
    assert.ok(gap>.02 && gap<.055);
  }
  for(const [x,y,z] of detail.lamps) {
    const depth=elevation(plan.soil,x,z)-y;
    assert.ok(depth>0 && depth<.25);
  }
});

test("The outside bank meets the split continuously and carries past the terminal",()=>{
  const ground=(x,z)=>elevation(plan.soil,x,z);
  for(const x of [7200.9,7202,7204.5]) {
    const before=ground(x,15154.11),after=ground(x,15154.13);
    assert.ok(Math.abs(before-after)<.02);
  }
  assert.ok(Number.isFinite(ground(7542,15518)));
  assert.ok(!Number.isFinite(elevation(plan.road,7542,15518)));
});


test("Hollister has a backed five-lane east approach and a narrower two-in, one-out south arm",()=>{
  const [,mid,h]=streets.links.at(-1).rows.at(-1);
  const x=7379.97;
  const paint=(layer,u,v)=>detail.paint.some(([k,...face])=>k===layer && faceElevation(face,x+u,mid+v)!==undefined);
  // Count both through dividers, left pocket, outer bike stripes and separator.
  for(const v of [-2.5,-1.5,-.5,1.5,2.5])assert.ok(paint(3,13,v*3.35));
  for(const v of [-.34,.34])assert.ok(paint(4,13,3.35/2+v));
  assert.ok(paint(3,20,0) && paint(3,18.66,1.4)); // WB left points south
  assert.ok(paint(18,-9,-9.5));
  assert.ok(paint(3,2.2,22) && paint(3,.8,20.66)); // NB left points west
  assert.ok(paint(3,3.9,24) && paint(3,7.3,24));
  assert.ok(paint(3,9,19.55) && !paint(3,9,22)); // parking ticks
  assert.ok(!paint(3,-3,24));
  for(const [u,v] of [[0,0],[12,-9.7],[37,9.5],[32,-3],[-5,39],[6,38],[9,35]]) {
    assert.equal(elevation(plan.road,x+u,mid+v),h);
    assert.ok(Math.abs(elevation(plan.soil,x+u,mid+v)-(h-.42))<.001);
  }
  assert.ok(!Number.isFinite(elevation(plan.road,x,mid+46)));
});
