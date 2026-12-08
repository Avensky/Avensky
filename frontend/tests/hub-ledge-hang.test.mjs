import assert from "node:assert/strict";
import test from "node:test";
import { createHubCharacterEmotes, hubMotionWeights } from "../src/game/hub/hubCharacterMotion.ts";
import { createHubMotionPresentation } from "../src/game/hub/hubMotionPresentation.ts";

const climber = {
  speed:0, grounded:false, swimming:false, climbing:true,
  climb_mode:"hanging", climb_shift:0, dead:false,
};

test("a ledge hang uses its own character pose and never runs the airborne animation",()=>{
  const weights=hubMotionWeights(climber).weights;
  assert.equal(weights.hang,1);
  for(const name of ["air","walk","run","climb","shimmy","swim","dead"]){
    assert.equal(weights[name],0,name);
  }
  const sideways=hubMotionWeights({...climber,climb_shift:.75}).weights;
  assert.equal(sideways.shimmy,1);
  assert.equal(sideways.hang,0);
  const upward=hubMotionWeights({...climber,climb_mode:"ascending"}).weights;
  assert.equal(upward.climb,1);
  assert.equal(upward.shimmy,0);
  const released=hubMotionWeights({...climber,climbing:false}).weights;
  assert.equal(released.air,1);
  assert.equal(released.hang,0);
});

test("ledge and shimmy clips loop without root/world translation",()=>{
  const emotes=createHubCharacterEmotes();
  for(const name of ["hang","shimmy"]){
    const emote=emotes.find(entry=>entry.name===name);
    assert.ok(emote,"missing fitted "+name+" motion");
    assert.ok(emote.keys.length>4);
    assert.deepEqual(emote.keys[0][1],emote.keys.at(-1)[1]);
    assert.ok(emote.keys.every(([,pose])=>!Object.hasOwn(pose,"travel") &&
      !Object.hasOwn(pose,"position") &&
      !Object.hasOwn(pose,"translation")));
  }
});

test("public ledge state affects only presentation; server feet stay authoritative",()=>{
  const sampler=createHubMotionPresentation();
  const actor={...climber,
    presentation:{feet:[10,18,5],yaw:0.65}};
  const first=sampler.sample(1/60,actor);
  assert.equal(first.climb_mode,"hanging");
  assert.equal(first.climb_shift,0);
  actor.climb_shift=.5;
  actor.presentation.feet[2]+=.02;
  const side=sampler.sample(1/60,actor);
  assert.equal(side.climb_shift,.5);
  assert.equal(side.feet[1],18);
  actor.climb_mode="ascending";
  const upward=sampler.sample(1/60,actor);
  assert.equal(upward.climb_mode,"ascending");
  actor.climbing=false;
  const fallen=sampler.sample(1/60,actor);
  assert.equal(fallen.climbing,false);
  assert.equal(fallen.grounded,false);
});
