import test from "node:test";
import assert from "node:assert/strict";
import { receiveGround, groundAt } from "../src/world/softGround.ts";

const unit = {id:0,pose:[-334,-265,1.57],next:[-330.5,-265,1.57],target:null,stopped:false,since:null,pulling:false};
const cable = {from:[1,1,1],to:[20,1,1],pulling:true};
const frame = {world_id: 2, tracks: [[4,0,6,0.4,2]], time: 4, patrols:[unit], cables:[cable]};

test("tracks and rescues expire and never cross rooms", () => {
  receiveGround(frame, 2);
  assert.equal(groundAt(2,4),frame);
  assert.equal(groundAt(1,4),undefined);
  assert.equal(groundAt(2,6),undefined);
  receiveGround(undefined,null);
  assert.equal(groundAt(2,4),undefined);
});

test("fleet and cable data are bounded and checked before drawing", () => {
  for (const bad of [
    {tracks:Array(97).fill(frame.tracks[0])}, {patrols:Array(6).fill(unit)},
    {patrols:[{...unit, target:[0,Infinity,0]}]}, {patrols:[{...unit,since:NaN}]},
    {cables:Array(9).fill(cable)}, {cables:[{...cable,from:[1,2]}]},
  ]) {
    receiveGround({...frame,...bad},2);
    assert.equal(groundAt(2,4),undefined);
  }
});
