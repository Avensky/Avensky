import assert from "node:assert/strict";
import test from "node:test";
import {
  HUB_GAITS,gaitCycleDistance,sampleGaitFoot,sampleHubGait,
  hubMotionWeights,createHubCharacterEmotes,applyReverseGait,
  createHubMotionPresentation,
} from "./support/hub-motion-modules.mjs";

const grounded = (speed) => ({
  speed,grounded:true,swimming:false,climbing:false,
  climb_mode:undefined,climb_shift:0,vaulting:false,
  vault_progress:0,dead:false,
});

test("slow backing uses its own short forward-facing foot and arm sequence",()=>{
  const back=HUB_GAITS.backWalk;
  assert.ok(back.stroke<HUB_GAITS.walk.stroke);
  assert.ok(back.arm<HUB_GAITS.walk.arm);
  assert.ok(back.lift>0.05);
  const slow=hubMotionWeights(grounded(1.25)).weights;
  applyReverseGait(slow,true,1.25);
  assert.ok(slow.backWalk>0.85);
  assert.equal(slow.walk,0);
  assert.equal(slow.run,0);
  const sprint=hubMotionWeights(grounded(4.3)).weights;
  applyReverseGait(sprint,true,4.3);
  assert.ok(sprint.backRun>sprint.backWalk);
  const walkingFast=hubMotionWeights(grounded(2.8)).weights;
  applyReverseGait(walkingFast,true,2.8);
  assert.ok(walkingFast.backRun>0.99,
    "the slower backwards run must start before forward sprint speed");
  const forward=hubMotionWeights(grounded(1.25)).weights;
  applyReverseGait(forward,false,1.25);
  assert.equal(forward.backWalk,0);
  assert.ok(forward.walk>0);
  const backPose=sampleHubGait(.18,"backWalk");
  const walkPose=sampleHubGait(.18,"walk");
  assert.ok(backPose.torso[0]<0,"weight stays centered while stepping backward");
  assert.ok(backPose.head[0]>0,"head stays upright and eyes forward");
  assert.ok(Math.abs(backPose.left[0][2])<Math.abs(walkPose.left[0][2]));
});

test("reversed stance direction cancels actual backward world travel",()=>{
  const gait=HUB_GAITS.backWalk;
  const speed=1.5;
  const cadence=speed/gaitCycleDistance("backWalk");
  let range=[Infinity,-Infinity];
  for(let i=0;i<=24;i++){
    const t=i/24;
    const phase=gait.contact*(1-t);
    const foot=sampleGaitFoot(phase,"backWalk").forward;
    const world=-speed*t*gait.contact/cadence;
    const contact=foot+world;
    range=[Math.min(range[0],contact),Math.max(range[1],contact)];
  }
  assert.ok(range[1]-range[0]<1e-10,
    "a planted foot should not moonwalk as the body backpedals");
});

test("walk/run retain smooth planted steps and compatible rig detail",()=>{
  for(const kind of ["walk","brisk","run"]){
    const gait=HUB_GAITS[kind];
    const speed=kind==="run"?5.15:kind==="brisk"?2.45:1.2;
    const cadence=speed/gaitCycleDistance(kind);
    const contacts=[];
    for(let i=0;i<20;i++){
      const phase=gait.contact*(.18+.60*i/19);
      contacts.push(sampleGaitFoot(phase,kind).forward+speed*phase/cadence);
    }
    assert.ok(Math.max(...contacts)-Math.min(...contacts)<1e-9,
      kind+" stance must stay rooted");
    const pose=sampleHubGait(.3,kind);
    assert.ok(pose.pelvis && pose.torso && pose.head && pose.knees &&
      pose.feet && pose.toes,"keep fitted pelvis, torso, knee and toe channels");
    assert.ok(Math.abs(pose.torso[0])<.15);
    assert.ok(!Object.hasOwn(pose,"position"));
    assert.ok(!Object.hasOwn(pose,"travel"));
  }
});

test("the vault clip moves arms and legs but never invents world movement",()=>{
  const clips=createHubCharacterEmotes();
  const vault=clips.find(c=>c.name==="vault");
  const back=clips.find(c=>c.name==="backWalk");
  assert.ok(vault && back);
  assert.equal(clips.filter(c=>c.name==="vault").length,1);
  assert.ok(vault.duration>1 && vault.duration<1.4);
  assert.equal(vault.keys[0][0],0);
  assert.equal(vault.keys.at(-1)[0],1);
  assert.ok(vault.keys.some(([,pose])=>pose.feet?.l?.[1]>.25));
  assert.ok(vault.keys.some(([,pose])=>pose.left?.[0]?.[1]>0));
  assert.ok(vault.keys.every(([,pose])=>!Object.hasOwn(pose,"position") &&
    !Object.hasOwn(pose,"travel") && !Object.hasOwn(pose,"translation")));
  assert.ok(back.keys.length>60);
  assert.deepEqual(back.keys[0][1],back.keys.at(-1)[1],
    "back walk remains a seamless low-cost looping clip");
});

test("a server-authorized vault takes precedence over running and jumping",()=>{
  const state={...grounded(5.15),grounded:false,vaulting:true,vault_progress:.45};
  const weights=hubMotionWeights(state).weights;
  assert.equal(weights.vault,1);
  for(const kind of ["walk","brisk","run","backWalk","backRun","air","climb","shimmy"])
    assert.equal(weights[kind],0,"no "+kind+" while vaulting");
  const dead=hubMotionWeights({...state,dead:true}).weights;
  assert.equal(dead.vault,0);
  assert.equal(dead.dead,1);
  const sampler=createHubMotionPresentation();
  const actor={...state,presentation:{feet:[0,0,0],yaw:.3}};
  const start=sampler.sample(1/60,actor);
  assert.equal(start.vaulting,true);
  assert.equal(start.vault_progress,.45);
  actor.presentation.feet=[0,1,0.9];
  actor.vault_progress=.75;
  const next=sampler.sample(1/60,actor);
  assert.equal(next.vault_progress,.75);
  assert.equal(next.yaw,.3);
  assert.deepEqual(next.feet,[0,1,.9]);
  actor.vaulting=false;actor.vault_progress=0;actor.grounded=true;
  const landed=sampler.sample(1/60,actor);
  assert.equal(landed.vaulting,false);
  assert.equal(landed.vault_progress,0);
});
