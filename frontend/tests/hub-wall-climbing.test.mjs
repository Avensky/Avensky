import assert from "node:assert/strict";
import test from "node:test";
import { createHubCharacterEmotes, hubMotionWeights } from "../src/game/hub/hubCharacterMotion.ts";
import { createHubMotionPresentation } from "../src/game/hub/hubMotionPresentation.ts";

test("gripping a wall replaces swimming, falling and ground animations",()=>{
  const base={speed:0,grounded:false,swimming:false,climbing:true,dead:false};
  const climbed=hubMotionWeights(base);
  assert.equal(climbed.weights.climb,1);
  for (const kind of ["idle","walk","run","air","tread","swim","dead"]) {
    assert.equal(climbed.weights[kind],0,kind);
  }
  const dead=hubMotionWeights({...base,climbing:false,dead:true,grounded:true});
  assert.equal(dead.weights.dead,1);
  assert.equal(dead.weights.idle,0);
  assert.equal(dead.weights.climb,0);
  const swimming=hubMotionWeights({...base,climbing:false,swimming:true});
  assert.equal(swimming.weights.swim+swimming.weights.tread,1);
  assert.equal(swimming.weights.dead,0);
});

test("wall climbing and fall death pose loops never translate the world actor",()=>{
  const emotes=createHubCharacterEmotes();
  const grip=emotes.find(e=>e.name==="climb");
  const fallen=emotes.find(e=>e.name==="dead");
  assert.ok(grip && fallen);
  for(const clip of [grip,fallen]){
    assert.ok(clip.keys.length>=2);
    assert.deepEqual(clip.keys[0][1],clip.keys.at(-1)[1]);
    assert.ok(clip.keys.every(([,pose])=>!Object.hasOwn(pose,"travel")));
  }
});

test("interpolated climbing, health and fatal fall state remains server owned",()=>{
  const presentation=createHubMotionPresentation();
  const actor={speed:0,grounded:false,swimming:false,climbing:true,dead:false,
    presentation:{feet:[0,4,0],yaw:1}};
  const sampled=presentation.sample(1/60,actor);
  assert.equal(sampled.climbing,true);
  assert.equal(sampled.dead,false);
  actor.climbing=false;actor.dead=true;
  const fallen=presentation.sample(1/60,actor);
  assert.equal(fallen.dead,true);
  assert.equal(fallen.climbing,false);
  assert.equal(fallen.feet[1],4);
});
