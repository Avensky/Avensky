import assert from "node:assert/strict";
import test from "node:test";
import {createHubMotionPresentation} from "../src/game/hub/hubMotionPresentation.ts";
import {hubMotionWeights,createHubCharacterEmotes} from "../src/game/hub/hubCharacterMotion.ts";

test("concave corner reuses confirmed corner-reach pose without granting client movement",()=>{
  const actor={speed:0,grounded:false,swimming:false,climbing:true,
    climb_mode:"cornering",climb_shift:0.75,dead:false,
    presentation:{feet:[4,12,-3],yaw:0}};
  const timeline=createHubMotionPresentation();
  const before=timeline.sample(1/60,actor);
  assert.equal(before.climb_mode,"cornering");
  assert.equal(hubMotionWeights(actor).weights.corner,1);
  actor.presentation.yaw=Math.PI/8;
  const during=timeline.sample(1/60,actor);
  assert.equal(during.yaw,Math.PI/8);
  assert.equal(during.feet[1],12);
  actor.presentation.yaw=Math.PI/2;
  actor.climb_mode="hanging";
  actor.climb_shift=0;
  const after=timeline.sample(1/60,actor);
  assert.equal(after.climb_mode,"hanging");
  assert.equal(hubMotionWeights(actor).weights.hang,1);
  assert.equal(hubMotionWeights(actor).weights.corner,0);
  assert.deepEqual(after.feet,[4,12,-3]);
});

test("tracing curved walls uses existing grip pose and no extra scene models",()=>{
  const clips=createHubCharacterEmotes();
  for(const name of ["climb","hang","shimmy","corner"]){
    const clip=clips.find(c=>c.name===name);
    assert.ok(clip);
    assert.ok(clip.keys.every(([,pose])=>!Object.hasOwn(pose,"travel") &&
      !Object.hasOwn(pose,"position") && !Object.hasOwn(pose,"translation")));
  }
  const curved={speed:0.65,grounded:false,swimming:false,climbing:true,
    climb_mode:"hanging",climb_shift:0.65,dead:false};
  assert.equal(hubMotionWeights(curved).weights.shimmy,1);
  assert.equal(hubMotionWeights({...curved,climbing:false}).weights.air,1,
    "losing wall contact must return to the fall pose");
});
