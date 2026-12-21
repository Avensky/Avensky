import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import { createHubPullUp, PULL_UP_SECONDS } from "../src/game/hub/hubPullUp.ts";
import { hubMotionWeights, createHubCharacterEmotes, createHubMotionPresentation } from "./support/hub-motion-modules.mjs";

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

const hang = { ...climber, feet:[11,3,-7], yaw:Math.PI/2, climb_contact:{front:.70,height:1.35} };
const roof = { feet:[12.6,4.375,-7], grounded:true, climbing:false, yaw:hang.yaw };

test("only confirmed roof support lifts the displayed feet, then carries them across the lip",()=>{
  for (const hz of [30,60,120]) {
    const pull = createHubPullUp(), shown = new Vector3(10.95,3.02,-7);
    const before = structuredClone({hang,roof});
    for (let i=0;i<hz;i++) assert.equal(pull.update(1/hz,hang,shown),false);
    assert.deepEqual(shown.toArray(),[10.95,3.02,-7]);
    let frames=0;
    while (pull.update(1/hz,roof,shown)) {
      const {progress,front,height} = pull.frame;
      assert.ok(Math.abs(shown.x+front-11.70)<1e-6);
      assert.ok(Math.abs(shown.y+height-4.35)<1e-6);
      assert.equal(shown.z,-7);
      if (progress<=.5) assert.equal(shown.x,10.95);
      if (front<=0) assert.ok(height<.05,"clear the edge before crossing");
      assert.ok(++frames<=hz,"settle terminates");
    }
    assert.ok(Math.abs(frames/hz-PULL_UP_SECONDS)<=1/hz);
    assert.ok(shown.distanceTo(new Vector3(...roof.feet))<.001);
    assert.equal(pull.active,false);
    assert.deepEqual({hang,roof},before);
  }
});

test("missed or released grips, interruptions and relocations cannot create a pull-up",()=>{
  const dt=1/60;
  for (const other of [
    undefined, {...hang,climbing:false}, {...hang,climb_contact:undefined},
    {...hang,climb_mode:"ascending"}, {...roof,dead:true}, {...roof,swimming:true},
    {...roof,vaulting:true}, {...roof,taxi:{stage:"riding"}}, {...roof,transition:{}},
    {...roof,feet:[11,4.375,-7]}, {...roof,feet:[12.6,3,-7]},
    {...roof,feet:[12.6,4.375,-6]}, {...roof,feet:[18,4.375,-7]}, {...roof,yaw:0},
  ]) {
    const pull=createHubPullUp(), shown=new Vector3(...hang.feet);
    assert.equal(pull.update(dt,roof,shown),false);
    pull.update(dt,hang,shown);
    assert.equal(pull.update(dt,other,shown),false);
    assert.equal(pull.update(dt,roof,shown),false);
    assert.deepEqual(shown.toArray(),hang.feet);
  }
  for (const [delta,other] of [[.3,roof],[dt,{...roof,grounded:false}],[dt,{...roof,feet:[20,4.375,-7]}]]) {
    const pull=createHubPullUp(), shown=new Vector3(...hang.feet);
    pull.update(dt,hang,shown);
    assert.ok(pull.update(dt,roof,shown));
    assert.equal(pull.update(delta,other,shown),false);
    assert.equal(pull.active,false);
    assert.equal(pull.update(dt,roof,shown),false);
  }
});

test("a sprint away from the edge shortens the pull-up without predicting movement",()=>{
  const pull=createHubPullUp(), shown=new Vector3(...hang.feet);
  pull.update(1/60,hang,shown);
  let i=0;
  for (;i<30;i++) {
    const x=roof.feet[0]+Math.floor(i/4)*4*5.15/60;
    if (!pull.update(1/60,{...roof,feet:[x,4.375,-7]},shown)) break;
    assert.ok(shown.x<=x);
  }
  assert.ok(i>0 && i<25);
  assert.ok(shown.x>roof.feet[0] && shown.y===roof.feet[1]);
});

test("the running jump and pull-up articulate the feet without any embedded travel",()=>{
  for (const name of ["runningJump","pullUp"]) {
    const clip=createHubCharacterEmotes().find(entry=>entry.name===name);
    assert.ok(clip.keys.length>=5);
    for (const [,pose] of clip.keys) {
      for (const key of ["position","travel","translation"]) assert.ok(!Object.hasOwn(pose,key));
      assert.ok(pose.feet.l && pose.feet.r && pose.toes);
    }
    assert.ok(clip.keys.some(([,pose])=>pose.feet.l[2]-pose.feet.r[2]>.4));
  }
});
