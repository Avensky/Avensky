import assert from "node:assert/strict";
import test from "node:test";
import { hubMotionWeights, createHubCharacterEmotes } from "../src/game/hub/hubCharacterMotion.ts";
import { createHubMotionPresentation } from "../src/game/hub/hubMotionPresentation.ts";

test("corner transfers use a short distinct cross-reach instead of swimming or falling",()=>{
  const actor={speed:.75,grounded:false,swimming:false,climbing:true,
    climb_mode:"cornering",climb_shift:.75,dead:false};
  const w=hubMotionWeights(actor).weights;
  assert.equal(w.corner,1);
  for(const other of ["air","walk","shimmy","hang","climb","swim","dead"])
    assert.equal(w[other],0,other+" must not play during corner transfer");
  const finished=hubMotionWeights({...actor,climb_mode:"hanging",climb_shift:0}).weights;
  assert.equal(finished.hang,1);
  assert.equal(finished.corner,0);
  const release=hubMotionWeights({...actor,climbing:false}).weights;
  assert.equal(release.air,1);
  assert.equal(release.corner,0);
});

test("the corner-reach animation loops cleanly but never supplies position authority",()=>{
  const clips=createHubCharacterEmotes();
  const clip=clips.find(c=>c.name==="corner");
  assert.ok(clip && clip.duration<1);
  assert.deepEqual(clip.keys[0][1],clip.keys.at(-1)[1]);
  assert.ok(clip.keys.every(([,pose])=>!Object.hasOwn(pose,"travel") &&
    !Object.hasOwn(pose,"position") && !Object.hasOwn(pose,"translation")));
  assert.equal(clips.filter(c=>c.id==="hub-corner").length,1);
});

test("server yaw and corner state pass through presentation without client root movement",()=>{
  const sample=createHubMotionPresentation();
  const actor={speed:.6,grounded:false,swimming:false,climbing:true,
    climb_mode:"cornering",climb_shift:.75,dead:false,
    presentation:{feet:[20,11,-30],yaw:0}};
  const start=sample.sample(1/60,actor);
  assert.equal(start.climb_mode,"cornering");
  actor.presentation.yaw=Math.PI/4;
  actor.presentation.feet[0]+=.01;
  const middle=sample.sample(1/60,actor);
  assert.equal(middle.climb_mode,"cornering");
  assert.equal(middle.yaw,Math.PI/4);
  actor.presentation.yaw=Math.PI/2;
  actor.climb_mode="hanging";
  actor.climb_shift=0;
  const end=sample.sample(1/60,actor);
  assert.equal(end.climb_mode,"hanging");
  assert.equal(end.climb_shift,0);
  assert.equal(end.feet[1],11);
});
