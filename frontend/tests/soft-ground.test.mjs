import test from "node:test";
import assert from "node:assert/strict";
import { receiveGround, groundAt, towPose } from "../src/world/softGround.ts";

test("tracks expire and never cross rooms", () => {
  const frame = {world_id: 2, tracks: [[4,0,6,0.4,2]], time: 4, patrol: 0, stopped: false};
  receiveGround(frame, 2);
  assert.equal(groundAt(2,4),frame);
  assert.equal(groundAt(1,4),undefined);
  assert.equal(groundAt(2,6),undefined);
  receiveGround(undefined,null);
  receiveGround({...frame,tracks: Array(97).fill(frame.tracks[0])},2);
  assert.equal(groundAt(2,4),undefined);
});

test("truck stays on South Avenue and turns continuously at both ends", () => {
  let last = towPose(0);
  for (let i=1;i<=1200;i++) {
    const p = towPose(i*0.05);
    assert.ok(p[0]>=-339 && p[0]<=-149 && p[1]>=-275 && p[1]<=-265);
    assert.ok(Math.hypot(p[0]-last[0],p[1]-last[1])<=0.351);
    last=p;
  }
});
