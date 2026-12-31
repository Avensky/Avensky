import test from "node:test";
import assert from "node:assert/strict";
import {coronadoExit,exitApproach} from "../src/worldBuilder/roads/exitApproach.ts";
import {buildPalmExit4} from "../src/worldBuilder/roads/palmExit4.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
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
