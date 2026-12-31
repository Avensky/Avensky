import assert from "node:assert/strict";
import test from "node:test";
import seats from "../../avenlab-server/src/world/palmSeats.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import {buildPalmSeats,fitBridgeSeat} from "../src/worldBuilder/roads/bridgeSeat.ts";
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import {palmEarth} from "../src/world/palmSurface.ts";

test("Skewed bridge fills regenerate, stay upright on either axis and reject folded sections",()=>{
  assert.deepEqual(buildPalmSeats(plan),seats);
  const strip=[[[4,5,0],[3,5,0],[1,2,0]],[[4,5,1],[3,5,1],[0,2,1]]];
  for(const mesh of [seats.soil,fitBridgeSeat(strip,"z"),fitBridgeSeat(strip)]) {
    for(const [[x,,z],[u,,v],[a,,b]] of mesh)
      assert.ok((v-z)*(a-x)-(b-z)*(u-x)>0);
  }
  assert.throws(()=>fitBridgeSeat([strip[0],strip[0]]));
  assert.throws(()=>fitBridgeSeat([strip[0],[...strip[1].slice(0,2),[5,0,1]]]));
});

test("Both hillside bearings meet the full underside up to the bicycle path and spare all I-5 shoulders",()=>{
  for(const [rear,heel,road] of [[7015.635,7034,plan.south],[7128,7112,plan.north]]) {
    for(let i=0;i<=56;i++) {
      const z=14647.5+27.8*i/56;
      const [,center]=samplePalm(road,z);
      const laneEdge=center+(road===plan.south?-15.45:8.95);
      assert.ok(!Number.isFinite(elevation(seats.soil,laneEdge,z)));
      for(let k=0;k<=20;k++) {
        const x=rear+(heel-rear)*k/20;
        const soffit=samplePalm(plan.palm,x)[1]-1.2-.18+.01*i/56;
        assert.ok(Math.abs(elevation(seats.soil,x,z)-soffit)<.00001,`seat ${x} ${z}`);
      }
    }
  }
  assert.equal(palmEarth(7035,8,14666),1.9);
  assert.equal(palmEarth(7106,8,14666),1.9);
  assert.equal(palmEarth(7066,8,14666),8);
  assert.equal(palmEarth(7106,1,14666),1);
});
