import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { withAnimationSourceImports } from "../scripts/audit-animation-catalog.mjs";
import { createHubPullUp } from "../src/game/hub/hubPullUp.ts";
import { createLedgeTravel } from "../src/game/hub/hubLedgeTravel.ts";
import { hubMotionWeights, createHubCharacterEmotes, createHubMotionPresentation } from "./support/hub-motion-modules.mjs";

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

const hang = { grounded:false, climbing:true, speed:0, climb_mode:"hanging",
  climb_contact:{front:.70,height:1.35}, feet:[11,3,-7], yaw:Math.PI/2 };

test("partial shimmies reverse in place, settle at a block and forget stale grips", () => {
  for (const hz of [30,60,120]) for (const sign of [-1,1]) {
    const travel = createLedgeTravel();
    const step = (distance, shift, continuous=true) => travel.sample({
      ...hang, feet:[11,3,-7-sign*distance], climb_shift:sign*shift,
    },1/hz,continuous);
    step(0,0);
    for (let i=1;i<hz/5;i++) step(.35*i/hz,.35);
    const peak = {...step(.07,.35)};
    assert.ok(sign*peak.lift>.8);
    for (let i=0;i<hz;i++) step(.07,0);
    const blocked = step(.07,0);
    assert.equal(blocked.shimmy,peak.shimmy);
    assert.ok(Math.abs(blocked.lift)<.001);
    assert.equal(blocked.left,peak.left);
    assert.equal(blocked.right,peak.right);
    for (let i=1;i<hz/5;i++) step(.07-.35*i/hz,-.35);
    const back = step(0,-.35);
    assert.ok(Math.abs(back.left)+Math.abs(back.right)<1e-6);
    step(.04,.35);
    assert.equal(step(.09,.35,false).shimmy,0);
    assert.equal(step(2,.35).shimmy,0);
  }
});

test("mirrored inner and outer transfers follow yaw through wrap and require a new grip", () => {
  for (const sign of [-1,1]) for (const turn of [-1,1]) {
    const travel = createLedgeTravel(), pull = createHubPullUp(), dt = 1/60;
    const shown = new Vector3(...hang.feet);
    const start = {...hang, yaw:turn*3.1};
    travel.sample(start,dt,true);
    pull.update(dt,start,shown);
    for (let i=1;i<=12;i++) {
      const a = start.yaw+turn*i*Math.PI/24;
      const pivot = {...start, climb_mode:"cornering", climb_contact:undefined,
        climb_shift:sign*.75, yaw:Math.atan2(Math.sin(a),Math.cos(a))};
      const {corner} = travel.sample(pivot,dt,true);
      assert.ok(Math.abs(corner-sign*i/12)<1e-6);
      assert.equal(travel.sample(pivot,dt,true).corner,corner);
      assert.equal(pull.update(dt,pivot,shown),false);
      if (i===6) {
        const drop = createLedgeTravel();
        drop.sample(start,dt,true);
        drop.sample({...pivot,yaw:start.yaw+.3},dt,true);
        assert.equal(drop.sample({...pivot,climbing:false},dt,true).corner,0);
      }
    }
    const roof={yaw:start.yaw,feet:[11+1.6*Math.sin(start.yaw),4.375,-7+1.6*Math.cos(start.yaw)],
      grounded:true,climbing:false};
    assert.equal(pull.update(dt,roof,shown),false);
    assert.deepEqual(shown.toArray(),hang.feet);
  }
});

test("both rigs alternate planted hands on a rotated ledge, turn and pull onto the next roof", async () => {
  const {createHubCharacterMotion} = await withAnimationSourceImports(() =>
    import("../src/game/hub/hubCharacterMotion.ts"));
  for (const gender of ["female","male"]) {
    const file = new URL(`fixtures/villager-${gender}-rig.json`,import.meta.url);
    const {scene} = await new GLTFLoader().parseAsync(await readFile(file,"utf8"),"");
    scene.userData.animationRigName = gender==="female" ? "Vesper" : "Rook";
    const parent = new Group();
    parent.add(scene);
    const motion = createHubCharacterMotion(scene);
    const palm = side => scene.getObjectByName("middle_01_"+side).getWorldPosition(new Vector3());
    try {
      // Eight render frames per server packet. A straight elbow could
      // briefly outrun the joint rotation limit as the palms traded load.
      for (const sign of [-1,1]) for (const front of [.63,.70,.85]) {
        motion.reset();
        const dt=1/120, yaw=sign*2.72;
        const origin=new Vector3(...hang.feet);
        const across=new Vector3(Math.cos(yaw),0,-Math.sin(yaw));
        const lip=origin.clone().add(new Vector3(Math.sin(yaw)*(front+.032),1.382,Math.cos(yaw)*(front+.032)));
        let shown=0;
        for (let i=-120;i<240;i++) {
          const packet=Math.max(0,Math.floor(i/8))*.05;
          shown+=(packet-shown)*(1-Math.exp(-16*dt));
          parent.position.copy(origin).addScaledVector(across,sign*shown);
          parent.rotation.y=yaw;
          motion.update(dt,{...hang,yaw,climb_shift:i<=0?0:sign*.75,climb_contact:{front,height:1.35},
            feet:origin.clone().addScaledVector(across,sign*packet).toArray(),
            presentation:{feet:parent.position.toArray(),yaw}});
          if (i<=0) continue;
          const cycle=Math.floor(shown/.28), first=shown-cycle*.28<.14;
          const side=first===(sign>0)?"r":"l";
          const anchor=lip.clone().addScaledVector(across,sign*(cycle*.28+(first?-.205:.28+.205)));
          assert.ok(palm(side).distanceTo(anchor)<.006,
            `${gender} ${side} palm drifted at ${front} m on interpolated frame ${i}`);
        }
      }
      for (const sign of [-1,1]) for (const hz of [30,60,120]) {
        motion.reset();
        const dt=1/hz, pull=createHubPullUp();
        const sample = actor => {
          parent.position.fromArray(actor.feet);
          parent.rotation.y=actor.yaw;
          const presentation={feet:actor.feet,yaw:actor.yaw};
          motion.update(dt,{...actor,presentation});
          assert.deepEqual(parent.position.toArray(),actor.feet);
          assert.equal(parent.rotation.y,actor.yaw);
        };
        for(let i=0;i<hz;i++) sample(hang);
        const lead=sign>0?"l":"r", trail=sign>0?"r":"l";
        for(let half=0;half<4;half++) {
          const planted=half%2?lead:trail, free=half%2?trail:lead;
          const anchor=palm(planted);
          let peak=0;
          for(let i=1;i<=hz/5;i++) {
            const distance=.14*half+.70*i/hz;
            sample({...hang,feet:[11,3,-7-sign*distance],climb_shift:sign*.70});
            assert.ok(palm(planted).distanceTo(anchor)<.006,`${gender} ${hz} Hz ${planted} hand slid`);
            peak=Math.max(peak,palm(free).y-anchor.y);
          }
          assert.ok(peak>.04);
        }
        const feet=[11,3,-7-sign*.56], yaw=hang.yaw+sign*Math.PI/2;
        for(let i=1;i<=hz/2;i++) sample({...hang,feet,yaw:hang.yaw+sign*i*Math.PI/hz,
          climb_mode:"cornering",climb_shift:sign*.75,climb_contact:undefined});
        const next={...hang,feet,yaw};
        for(let i=0;i<hz/2;i++) sample(next);
        for(const side of [lead,trail]) {
          const hand=parent.worldToLocal(palm(side));
          assert.ok(Math.abs(hand.z-.732)<.005 && Math.abs(hand.y-1.382)<.005);
        }
        pull.update(dt,next,parent.position);
        const roof={yaw,grounded:true,climbing:false,feet:[11,4.375,feet[2]-sign*1.6]};
        let frames=0;
        while(pull.update(dt,roof,parent.position)) {
          const shown=parent.position.toArray();
          motion.update(dt,{...roof,speed:0,presentation:{feet:shown,yaw,pullUp:pull.frame}});
          assert.deepEqual(parent.position.toArray(),shown);
          assert.ok(++frames<hz);
        }
        assert.ok(frames>hz/2);
        assert.ok(parent.position.distanceTo(new Vector3(...roof.feet))<.002);
        // An interrupted turn must not keep a hand on the old face or
        // replay the successful pull-up on a later unmeasured landing.
        motion.reset();
        for(let i=0;i<hz/2;i++) {
          const held={...hang,feet};
          sample(held);
          pull.update(dt,held,parent.position);
        }
        for(let i=1;i<=Math.floor(hz/4);i++) sample({...hang, feet, yaw:hang.yaw+sign*i*Math.PI/hz,
          climb_mode:"cornering",climb_shift:sign*.75,climb_contact:undefined});
        const drop={feet,yaw:hang.yaw+sign*Math.PI/4,grounded:false,climbing:false,vertical_speed:-3,speed:0};
        for(let i=0;i<hz/2;i++) sample(drop);
        for(const side of [lead,trail]) assert.ok(parent.worldToLocal(palm(side)).z<.55);
        assert.equal(pull.update(dt,drop,parent.position),false);
        assert.equal(pull.update(dt,roof,parent.position),false);
      }
    } finally { motion.dispose(); }
  }
});
