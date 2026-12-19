import assert from "node:assert/strict";
import test from "node:test";
import { hubMotionWeights, createHubCharacterEmotes } from "../src/game/hub/hubCharacterMotion.ts";
import { createHubMotionPresentation } from "../src/game/hub/hubMotionPresentation.ts";

test("treading and swimming take priority over airborne and walking animations",()=>{
  const tread=hubMotionWeights({speed:0,grounded:false,swimming:true});
  assert.equal(tread.weights.tread,1);
  assert.equal(tread.weights.swim,0);
  assert.equal(tread.weights.air,0);
  assert.equal(tread.weights.walk,0);
  const swim=hubMotionWeights({speed:1.7,grounded:false,swimming:true});
  assert.ok(swim.weights.swim>.99);
  assert.equal(swim.weights.tread,0);
  assert.equal(swim.weights.air,0);
  const airborne=hubMotionWeights({speed:1.7,grounded:false,swimming:false});
  assert.equal(airborne.weights.air,1);
  assert.equal(airborne.weights.swim,0);
  assert.equal(airborne.weights.tread,0);
  const dry=hubMotionWeights({speed:2.45,grounded:true,swimming:false});
  assert.ok(dry.weights.brisk>0);
  assert.equal(dry.weights.swim,0);
});

test("swim clips are bounded, looping, unique and do not animate world position",()=>{
  const clips=createHubCharacterEmotes();
  const swim=clips.find(c=>c.name==="swim");
  const tread=clips.find(c=>c.name==="tread");
  assert.ok(swim && tread);
  for(const clip of [swim,tread]){
    assert.ok(clip.duration>.5 && clip.duration<3);
    assert.deepEqual(clip.keys[0][1],clip.keys.at(-1)[1],
      "loop starts and ends in the identical fitted limb pose");
    assert.ok(clip.keys.every(([time,pose])=>time>=0 && time<=1 &&
      !Object.hasOwn(pose,"position") && !Object.hasOwn(pose,"translation")));
  }
});

test("a swimming frame preserves the water state without synthesizing a running gait",()=>{
  const track=createHubMotionPresentation();
  const actor={speed:0,grounded:false,swimming:true,
    presentation:{feet:[10,-.8,15],yaw:.4}};
  const first=track.sample(1/60,actor);
  assert.equal(first.swimming,true);
  assert.equal(first.grounded,false);
  assert.equal(first.speed,0);
  actor.presentation.feet[0]+=.03;
  const frame=track.sample(1/60,actor);
  assert.equal(frame.swimming,true);
  assert.ok(frame.speed>0);
  actor.swimming=false;
  actor.grounded=true;
  const landed=track.sample(1/60,actor);
  assert.equal(landed.swimming,false);
  assert.equal(landed.grounded,true);
});
