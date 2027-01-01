import assert from "node:assert/strict";
import test from "node:test";
import {exit4Earth,exit4KeyAt,exit4PlantHeight} from "../src/world/palmExit4Surface.ts";
import bank from "../../avenlab-server/tests/fixtures/hollister-bank.json" with {type:"json"};
import {coastHeight} from "../src/world/regionalRelief.ts";

test("The Hollister verge shares the server's three terrain samples beside the new returns",()=>{
  for(const [x,z,height] of bank){
    assert.equal(exit4KeyAt(x,z),null);
    assert.ok(Math.abs(exit4Earth(x,18,z)-height)<.00001,`Hollister bank at ${x},${z}`);
  }
});

test("The east shoulder matches the native blend and stops at 20 m",()=>{
  const z=15475;
  for(const [x,y] of [[7778,9.93],[7783,10.65],[7788,12.226],[7793,13.734],[7798,14.43]]) {
    assert.ok(Math.abs(exit4Earth(x,14.43,z)-y)<.005,`east verge at ${x}`);
    assert.equal(exit4Earth(x,3,z),3);
  }
  assert.ok(exit4KeyAt(7778,z));
  assert.equal(exit4Earth(7798,25,z),25);
});

test("The Outer Road and freeway banks climb back to the original sampled relief",()=>{
  for(const [start,end,z,maxStep] of [[7718,7741,15430,.4],[7426.5,7470.5,15300,.36]]) {
    let previous=exit4Earth(start,coastHeight(start,z),z);
    assert.ok(previous<coastHeight(start,z)-4);
    for(let x=start+1;x<=end;x++) {
      const ground=coastHeight(x,z),y=exit4Earth(x,ground,z);
      assert.ok(previous<=y && y<=ground && y-previous<maxStep,`bank at ${x},${z}`);
      assert.equal(exit4KeyAt(x,z),null);
      assert.equal(exit4PlantHeight(x,z),undefined);
      previous=y;
    }
    assert.equal(previous,coastHeight(end,z));
  }
});
