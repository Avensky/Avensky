import assert from "node:assert/strict";
import test from "node:test";
import { hubMotionWeights, createHubCharacterEmotes, createHubMotionPresentation } from "./support/hub-motion-modules.mjs";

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

test("each confirmed parkour phase owns one mirrored clip and clears on interruption",async()=>{
  const { createParkourPlayback }=await import("../src/game/hub/hubParkourMotion.ts");
  const plays=createParkourPlayback();
  const clips=createHubCharacterEmotes();
  const base={grounded:false,speed:4,vertical_speed:1,feet:[0,2,0]};
  for(const [kind,prefix] of [["wall_run","wallRun"],["wall_kick","wallKick"],["ledge_leap","ledgeLeap"]]){
    for(const side of [-1,1]){
      const actor={...base,parkour:{kind,side,progress:.25}};
      const name=prefix+(side===1?"L":"R");
      const {weights}=hubMotionWeights(actor);
      assert.equal(weights[name],1);
      assert.equal(Object.values(weights).reduce((a,b)=>a+b),1);
      assert.equal(clips.filter(c=>c.id==="hub-"+name).length,1);
      assert.equal(plays.sample(actor,1/60,true,true).air,.25);
      for(const state of [{dead:true},{swimming:true},{grounded:true},{vaulting:true},{climbing:true}]){
        assert.equal(hubMotionWeights({...actor,...state}).weights[name],0);
      }
      plays.reset();
    }
  }
  const wall={...base,climbing:true,climb_mode:"ascending",vertical_speed:0};
  const update=(actor,free=false,continuous=true)=>plays.sample(actor,1/60,continuous,free);
  assert.equal(update(wall).hold,true);
  assert.equal(update({...wall,feet:[0,1.98,0]}).descending,true);
  assert.equal(update({...base,vertical_speed:-1},true).drop,0);
  assert.equal(update(base,true,false).drop,Infinity);
});

test("the supporting ankle stays planted on each wall while the capsule advances",async()=>{
  const {readFile}=await import("node:fs/promises");
  const {Group,Vector3}=await import("three");
  const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
  const {withAnimationSourceImports}=await import("../scripts/audit-animation-catalog.mjs");
  const {createHubCharacterMotion}=await withAnimationSourceImports(()=>import("../src/game/hub/hubCharacterMotion.ts"));
  for(const gender of ["female","male"]){
    const fixture=new URL(`fixtures/villager-${gender}-rig.json`,import.meta.url);
    const {scene}=await new GLTFLoader().parseAsync(await readFile(fixture,"utf8"),"");
    scene.userData.animationRigName=gender==="female"?"Vesper":"Rook";
    const parent=new Group();
    parent.add(scene);
    const motion=createHubCharacterMotion(scene);
    try {
      for(const side of [1,-1]) for (const hz of [30,60,120]) for(const distance of [.32,.43,.54]){
        motion.reset();
        const ankle=scene.getObjectByName(side===1?"foot_l":"foot_r");
        const target=new Vector3(11+.30*2.575,4.14,-7-side*(distance-.088));
        const yaw=Math.PI/2;
        parent.rotation.y=yaw;
        let samples=0;
        for(let i=-hz/2;i<hz/2;i++){
          const t=i/hz, progress=t*2;
          const feet=[11+5.15*t,3+(i<0?0:t*(5.15-4.75*(t+1/60))),-7];
          parent.position.fromArray(feet);
          motion.update(1/hz,{speed:5.15,feet,yaw,grounded:i<0,vertical_speed:i<0?0:5.15-9.5*t,
            presentation:{feet,yaw},parkour:i<0?undefined:{kind:"wall_run",side,progress,distance}});
          assert.deepEqual(parent.position.toArray(),feet);
          if(progress>=.21 && progress<=.39){
            const drift=ankle.getWorldPosition(new Vector3()).distanceTo(target);
            assert.ok(drift<.006,`${gender} supporting ankle drifted ${drift} at ${progress}`);
            samples++;
          }
        }
        assert.ok(samples>=2);
      }
    } finally {motion.dispose();}
  }
});
