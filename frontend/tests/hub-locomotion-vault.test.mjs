import assert from "node:assert/strict";
import test from "node:test";
import {
  HUB_GAITS,gaitCycleDistance,sampleGaitFoot,sampleHubGait,
  hubMotionWeights,createHubCharacterEmotes,applyReverseGait,
  createHubMotionPresentation,createHubVaultEmotes,vaultBlend,VAULT_MOTIONS,
  VAULT_ASCEND_END,VAULT_CROSS_END,DEFAULT_VAULT_RIG,
  createHubJumpEmotes,detailJumpPose,detailVaultPose,
  sampleJumpAirWeights,sampleJumpTransitionWeights,
  HUB_JUMP_MOTIONS,JUMP_LAUNCH_SECONDS,JUMP_LAND_SECONDS,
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

test("rail contact follows real obstacle height and near/far collider distance",()=>{
  const variants=createHubVaultEmotes();
  assert.deepEqual(variants.map(v=>v.name),VAULT_MOTIONS);
  const [lowNear,lowFar,highNear,highFar]=variants;
  const key=(v,p)=>v.keys.find(([at])=>at===p)?.[1];
  assert.ok(variants.every(v=>v.duration>1.15&&v.duration<1.19));
  assert.ok(variants.every(v=>key(v,VAULT_ASCEND_END)&&key(v,VAULT_CROSS_END)),
    "contact, crossing and descent share the authoritative physics timing");
  assert.ok(key(highNear,.075).leftHand[1]>key(lowNear,.075).leftHand[1],
    "tall rail requires higher hand contact");
  assert.ok(key(lowFar,.075).leftHand[2]>key(lowNear,.075).leftHand[2],
    "far rail requires greater forward reach");
  assert.ok(key(highFar,.075).leftHand[2]>key(highNear,.075).leftHand[2]);
  assert.ok(key(highNear,VAULT_ASCEND_END).feet.l[1]>
    key(lowNear,VAULT_ASCEND_END).feet.l[1],"taller rails tuck the leading leg higher");
  assert.ok(key(highNear,.49).feet.r[1]>key(lowNear,.49).feet.r[1],
    "trailing leg must clear the bar before landing");
  for(const variant of variants)for(const [,pose]of variant.keys){
    for(const field of ["position","travel","translation","rise"])
      assert.ok(!Object.hasOwn(pose,field),"animation cannot alter server physics position");
    for(const hand of [pose.leftHand,pose.rightHand])if(hand){
      assert.ok(hand.every(Number.isFinite));
      assert.ok(Math.hypot(hand[1],hand[2])<=1.041,
        "no impossible wrist extension beyond the measured arm reach");
    }
  }
  assert.ok(DEFAULT_VAULT_RIG.armReach>.4);
});

test("bounded vault pose blending has no jumps or nonfinite weights",()=>{
  const corners=[
    [.48,.34,"vault"],[.48,.83,"vaultLowFar"],
    [1.18,.34,"vaultHighNear"],[1.18,.83,"vaultHighFar"],
  ];
  for(const [height,front,name] of corners){
    const weights=vaultBlend(height,front);
    assert.ok(Math.abs(weights[name]-1)<1e-12);
    assert.ok(Math.abs(Object.values(weights).reduce((a,b)=>a+b,0)-1)<1e-12);
  }
  for(const [height,front] of [[.86,.56],[NaN,Infinity],[-Infinity,-Infinity],[0,9]]){
    const weights=Object.values(vaultBlend(height,front));
    assert.ok(weights.every(w=>Number.isFinite(w)&&w>=0&&w<=1));
    assert.ok(Math.abs(weights.reduce((a,b)=>a+b,0)-1)<1e-12);
  }
  const clips=createHubCharacterEmotes();
  assert.equal(clips.filter(c=>VAULT_MOTIONS.includes(c.name)).length,4,
    "only four precompiled clips, no per-frame mesh generation");
});

test("presentation retains server rail geometry and clears it after landing",()=>{
  const sampler=createHubMotionPresentation();
  const actor={...grounded(2),grounded:false,vaulting:true,vault_progress:.18,
    vault_height:1.12,vault_front:.77,presentation:{feet:[0,.2,0],yaw:0}};
  let shown=sampler.sample(1/60,actor);
  assert.equal(shown.vault_height,1.12);
  assert.equal(shown.vault_front,.77);
  actor.presentation.feet=[0,.6,.4];
  actor.vault_progress=.55;
  shown=sampler.sample(1/60,actor);
  assert.equal(shown.vault_progress,.55);
  assert.equal(shown.vault_height,1.12);
  actor.vaulting=false;actor.vault_progress=0;actor.vault_height=0;
  actor.vault_front=0;actor.grounded=true;
  shown=sampler.sample(1/60,actor);
  assert.equal(shown.vault_height,0);
  assert.equal(shown.vault_front,0);
});

test("jump stages vary with the server's actual signed upward and downward velocity",()=>{
  const up=sampleJumpAirWeights(4.9);
  assert.ok(up.rise>.99 && up.apex<.01 && up.fall===0);
  const nearPeak=sampleJumpAirWeights(0);
  assert.ok(nearPeak.apex>.9 && nearPeak.rise<.1);
  const down=sampleJumpAirWeights(-5.1);
  assert.equal(down.fall,1);
  assert.equal(down.rise,0);
  for(const speed of [-24,-12,-2,-1,-.5,0,1,3,5.15,Infinity,NaN,undefined]){
    const weights=sampleJumpAirWeights(speed);
    const values=Object.values(weights);
    assert.ok(values.every(value=>Number.isFinite(value)&&value>=0&&value<=1));
    assert.ok(Math.abs(values.reduce((a,b)=>a+b,0)-1)<1e-12,
      "rise/apex/fall/legacy clips have normalized total weight");
  }
  assert.equal(sampleJumpAirWeights(undefined).legacy,1,
    "older servers preserve the original air pose instead of misclassifying a fall");
  const airborne={...grounded(1.4),grounded:false,vertical_speed:4.9};
  const ascent=hubMotionWeights(airborne).weights;
  assert.ok(ascent.jumpRise>.99);
  assert.equal(ascent.air,0);
  const descent=hubMotionWeights({...airborne,vertical_speed:-6}).weights;
  assert.equal(descent.jumpFall,1);
  assert.equal(descent.jumpRise,0);
  for(const alternative of [
    {...airborne,grounded:true,vertical_speed:0},
    {...airborne,swimming:true,vertical_speed:0},
    {...airborne,climbing:true,vertical_speed:0},
    {...airborne,vaulting:true,vertical_speed:0},
    {...airborne,dead:true,vertical_speed:0},
  ]) {
    const weights=hubMotionWeights(alternative).weights;
    assert.equal(weights.jumpRise+weights.jumpApex+weights.jumpFall,0,
      "jump animation must yield to grounded, swimming, climbing, vault or death");
  }
});

test("takeoff and landing have staggered knee/arm poses but never move the physics actor",()=>{
  const clips=createHubJumpEmotes();
  assert.deepEqual(clips.map(clip=>clip.name),HUB_JUMP_MOTIONS);
  assert.deepEqual(createHubCharacterEmotes().filter(c=>HUB_JUMP_MOTIONS.includes(c.name))
    .map(c=>c.name),HUB_JUMP_MOTIONS);
  assert.equal(clips[0].duration,JUMP_LAUNCH_SECONDS);
  assert.equal(clips.at(-1).duration,JUMP_LAND_SECONDS);
  for(const clip of clips) {
    const times=clip.keys.map(([p])=>p);
    assert.equal(times[0],0);
    assert.equal(times.at(-1),1);
    assert.ok(times.every((t,i)=>i===0||t>times[i-1]));
    assert.ok(clip.keys.every(([,pose])=>!["position","rise","travel","translation"]
      .some(prop=>Object.hasOwn(pose,prop))),"visual-only clips never translate the actor");
    assert.ok(clip.keys.some(([,pose])=>Boolean(pose.feet?.l&&pose.feet.r)),
      "every jump stage has a grounded-foot/knee target");
  }
  const launch=clips[0].keys;
  assert.ok(launch[0][1].torso[0]>launch.at(-1)[1].torso[0],
    "takeoff starts with weight loaded over the knees");
  assert.ok(clips[2].keys[0][1].feet.l[1]>clips[3].keys[0][1].feet.l[1],
    "apex tuck differs from extended landing-ready feet");
  assert.ok(clips[4].keys.some(([p,pose])=>p>.1&&p<.5&&pose.torso[0]>.25),
    "landing cushions impact before recovering");
  const immediate=sampleJumpTransitionWeights(0,Infinity,0);
  assert.equal(immediate.launch,1);assert.equal(immediate.land,0);
  const started=sampleJumpTransitionWeights(JUMP_LAUNCH_SECONDS,0,7);
  assert.equal(started.launch,0);assert.equal(started.land,1);
  assert.equal(sampleJumpTransitionWeights(Infinity,JUMP_LAND_SECONDS,7).land,0);
  assert.equal(sampleJumpTransitionWeights(Infinity,0,2.1).land,.3,
    "low impacts produce softer recoveries");
});

test("signed vertical velocity survives presentation sampling without moving world feet",()=>{
  const presentation=createHubMotionPresentation();
  const actor={...grounded(1),grounded:false,vertical_speed:3.8,
    presentation:{feet:[.2,.15,.1],yaw:.4}};
  const first=presentation.sample(1/60,actor);
  assert.equal(first.vertical_speed,3.8);
  actor.vertical_speed=-2.7;
  actor.presentation.feet=[.2,.24,.1];
  const later=presentation.sample(1/60,actor);
  assert.equal(later.vertical_speed,-2.7);
  assert.deepEqual(later.feet,[.2,.24,.1]);
  actor.grounded=true;actor.vertical_speed=0;
  assert.equal(presentation.sample(1/60,actor).vertical_speed,0);
});

test("measured leg length scales airborne feet without scaling ankle angles",()=>{
  const compact=createHubJumpEmotes(.85),tall=createHubJumpEmotes(1.20);
  const foot=(clips,name,time)=>clips.find(c=>c.name===name).keys.find(([p])=>p===time)[1].feet.l;
  const compactRise=foot(compact,"jumpRise",0),tallRise=foot(tall,"jumpRise",0);
  assert.ok(tallRise[1]>compactRise[1]+.075,"taller rig uses a larger fitted knee lift");
  assert.ok(tallRise[2]>compactRise[2],"forward foot reach follows actual leg length");
  assert.equal(tallRise[4],compactRise[4],"ankle pitch remains an anatomical angle");

  const shortVault=createHubVaultEmotes(DEFAULT_VAULT_RIG,.85);
  const tallVault=createHubVaultEmotes(DEFAULT_VAULT_RIG,1.20);
  const crossing=VAULT_ASCEND_END;
  const shortTuck=shortVault[2].keys.find(([p])=>p===crossing)[1].feet.l;
  const tallTuck=tallVault[2].keys.find(([p])=>p===crossing)[1].feet.l;
  assert.ok(tallTuck[1]>shortTuck[1]+.10,
    "vault knee clearance uses the character's leg length rather than the hand reach");
  assert.equal(tallTuck[4],shortTuck[4],"toe/ankle angle never scales with body size");
});

test("jump and vault ankle/forefoot contacts return to level without root displacement",()=>{
  const jump=createHubJumpEmotes();
  const takeoff=jump.find(c=>c.name==="jumpTakeoff").keys[0][1];
  const landing=jump.find(c=>c.name==="jumpLand").keys.at(-1)[1];
  for(const pose of [takeoff,landing]){
    for(const side of ["l","r"]){
      assert.ok(Math.abs(pose.feet[side][4])<1e-8,"neutral ankle at dry-ground contact");
      assert.ok(Math.abs(pose.toes[side])<1e-8,"neutral forefoot at dry-ground contact");
    }
  }
  const rails=createHubVaultEmotes();
  for(const rail of rails){
    for(const pose of [rail.keys[0][1],rail.keys.at(-1)[1]]){
      for(const side of ["l","r"]){
        assert.ok(Math.abs(pose.footFacing[side][0])<1e-8,
          "rail vault begins and finishes with a level ankle");
        assert.ok(Math.abs(pose.footFacing[side][2])<1e-8,
          "no lateral ankle roll remains on the landing foot");
        assert.ok(Math.abs(pose.toes[side])<1e-8,
          "forefoot bends during the vault but relaxes on ground");
      }
    }
    assert.ok(rail.keys.every(([,pose])=>!["rise","travel","translation","position"]
      .some(x=>Object.hasOwn(pose,x))),"rail limb animation never changes server position");
  }
  assert.ok(detailVaultPose(.10,{}).fingerCurls.l[1]>.8,
    "real rail brace curls index finger around the bar");
  assert.ok(detailJumpPose("jumpTakeoff",.38,{}).toes.l<-.2,
    "toe joint visibly pushes away during launch");
});
