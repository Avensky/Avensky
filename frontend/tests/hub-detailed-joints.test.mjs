import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AnimationMixer, Box3, Group, LoopOnce, Vector3 } from "three";
import { hubAuditRigs, selectAuditRigs } from "../scripts/hub-audit-rigs.ts";
import { dressedRig } from "./support/hub-dressed-rig.mjs";
import { createHubPullUp } from "../src/game/hub/hubPullUp.ts";
import { createServer } from "vite";

const named = (root, name) => {
  const joint=root.getObjectByName(name);
  assert.ok(joint, `real hero joint ${name} is present`);
  return joint;
};
const moved = track => {
  const values=track.values;
  for(let n=4;n<values.length;n+=4)
    for(let k=0;k<4;k++)
      if (Math.abs(values[n+k]-values[k])>.00001) return true;
  return false;
};

test("the playable male audit cannot silently select the village fallback", () => {
  assert.deepEqual(selectAuditRigs().map(rig => rig.name), ["Dorian"]);
  assert.equal(selectAuditRigs("Rook")[0].url.endsWith("/villager-male.glb"), true);
  assert.notEqual(selectAuditRigs("Rook")[0].url, selectAuditRigs("Dorian")[0].url);
  assert.throws(() => selectAuditRigs("male"));
});

test("the public Vesper and Rook skeletons animate each finger, wrist, ankle and toe joint in human motion", async t=>{
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {buildEmoteClips}=await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const {createHubCharacterEmotes,measureHubGait,measureHubVaultRig}=
      await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    for(const gender of ["female","male"]) await t.test(gender==="male" ? "Rook" : "Vesper",async()=>{
      const path=new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
      const {scene}=await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"");
      const gaitRig=measureHubGait(scene), vaultRig=measureHubVaultRig(scene);
      assert.ok(Number.isFinite(gaitRig.scale) && gaitRig.scale>.6 && gaitRig.scale<1.5,
        `${gender} gait must use actual leg/ankle proportions`);
      assert.ok(vaultRig.armReach>.28 && vaultRig.armReach<1.3,
        `${gender} railing contact uses actual shoulder/elbow/hand length`);
      const emotes=createHubCharacterEmotes(gaitRig,vaultRig);
      const clips=buildEmoteClips(scene,emotes);
      const targets=["walk","brisk","run","backWalk","jumpTakeoff","jumpRise",
        "jumpApex","jumpFall","jumpLand","vault","shimmy","corner",
        "wallRunL","wallRunR","wallKickL","wallKickR","ledgeLeapL","ledgeLeapR",
        "downClimb","wallHold","releaseGrip","heavyLand"];
      const fingerNames=["thumb","index","middle","ring","pinky"];
      for(const motion of targets){
        const clip=clips.find(c=>c.name===`hub-${motion} ${motion}`);
        assert.ok(clip,`motion ${motion} is playable on the ${gender} rig`);
        const trackNames=new Set(clip.tracks.map(t=>t.name));
        for(const side of ["l","r"]){
          for(const name of ["hand","foot","ball"])
            assert.ok(trackNames.has(named(scene,`${name}_${side}`).uuid+".quaternion"),
              `${motion}: real ${name}_${side} quaternion is animated`);
          for(const digit of fingerNames) for(let part=1;part<=3;part++){
            const joint=named(scene,`${digit}_0${part}_${side}`);
            assert.ok(trackNames.has(joint.uuid+".quaternion"),
              `${motion} moves the existing ${digit}_0${part}_${side} joint`);
          }
        }
      }
      const checkMoved=(motion,bone)=>{
        const clip=clips.find(c=>c.name===`hub-${motion} ${motion}`);
        const track=clip.tracks.find(t=>t.name===named(scene,bone).uuid+".quaternion");
        assert.ok(moved(track),`${motion} visibly articulates ${bone}`);
      };
      checkMoved("jumpTakeoff","hand_l");
      checkMoved("jumpTakeoff","foot_l");
      checkMoved("jumpTakeoff","ball_l");
      checkMoved("jumpTakeoff","index_01_l");
      checkMoved("jumpLand","thumb_01_r");
      checkMoved("vault","middle_02_l");
      checkMoved("vault","foot_r");
      checkMoved("walk","hand_l");
      checkMoved("run","hand_r");
      for (const name of ["shimmy","corner"]) {
        for (const side of ["l","r"]) for (const joint of ["hand","index_01","foot","ball"])
          checkMoved(name, joint+"_"+side);
      }
      // Exercise evaluated avatar bones: authored tracks existing is not
      // proof that a real rig bends correctly, or that a pose has no root
      // translation. Sample all critical limb joints throughout each motion.
      const mixer=new AnimationMixer(scene);
      const origin=scene.position.clone();
      const names=["hand_l","hand_r","foot_l","foot_r","ball_l","ball_r",
        ...["l","r"].flatMap(side=>fingerNames.flatMap(digit=>
          [1,2,3].map(part=>`${digit}_0${part}_${side}`)))];
      const sampledJoints=names.map(name=>named(scene,name));
      try{
        for(const motion of targets){
          const clip=clips.find(c=>c.name===`hub-${motion} ${motion}`);
          const action=mixer.clipAction(clip);
          action.play();action.paused=true;
          const preceding=new Map();
          for(let frame=0;frame<24;frame++){
            action.time=clip.duration*frame/24;
            mixer.update(0);scene.updateMatrixWorld(true);
            assert.ok(Math.abs(scene.position.x-origin.x)<.00001 &&
              Math.abs(scene.position.z-origin.z)<.00001,
              `${gender} ${motion} must never author world X/Z`);
            if(["jumpTakeoff","jumpRise","jumpApex","jumpFall","jumpLand","vault","shimmy","corner"].includes(motion))
              assert.ok(Math.abs(scene.position.y-origin.y)<.00001,
                `${gender} ${motion} must not lift the physics actor`);
            for(const joint of sampledJoints){
              const q=joint.quaternion;
              assert.ok(Number.isFinite(q.lengthSq()) && Math.abs(q.lengthSq()-1)<.015,
                `${gender} ${motion} ${joint.name}: invalid rotation`);
              const prev=preceding.get(joint.name);
              if(prev)assert.ok(prev.angleTo(q)<1.9,
                `${gender} ${motion} ${joint.name}: abrupt frame-to-frame snap`);
              preceding.set(joint.name,q.clone());
            }
          }
          action.stop();mixer.update(0);
        }
      } finally {mixer.stopAllAction();mixer.uncacheRoot(scene);}
      for(const name of targets){
        const emote=emotes.find(e=>e.name===name);
        // Grounded gait has an intentional bounded visual pelvis bob ('rise'),
        // but never supplies horizontal/world travel. Jump/vault clips have no
        // root displacement channels at all.
        const forbidden=["travel","translation","position",
          ...(["walk","brisk","run","backWalk"].includes(name) ? [] : ["rise"])];
        assert.ok(emote.keys.every(([,pose])=>!forbidden
          .some(key=>Object.hasOwn(pose,key))),
          `${name} detailed bone motion never shifts the actor's server position`);
      }
    });
  } finally {await vite.close();}
});

test("independent finger curls stay bounded and preserve existing hand-shape presets",async()=>{
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {createHubCharacterEmotes}=await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const clips=createHubCharacterEmotes();
    for(const kind of ["walk","run","backWalk","jumpTakeoff","jumpLand","vault","shimmy","corner"]){
      const clip=clips.find(c=>c.name===kind);
      assert.ok(clip);
      for(const [,pose] of clip.keys) {
        assert.ok(pose.wrists?.l?.length===3 && pose.wrists?.r?.length===3,
          `${kind} rotates both three-axis wrists`);
        for(const side of ["l","r"]){
          const values=pose.fingerCurls?.[side];
          assert.equal(values?.length,5,`${kind} drives the five separate fingers`);
          assert.ok(values.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
          assert.ok(Number.isFinite(pose.toes?.[side]),`${kind} flexes the forefoot`);
        }
      }
    }
  } finally {await vite.close();}
});

test("hard impacts bend both rigs and pickup cues run once without moving the actor", async () => {
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {createHubCharacterMotion}=await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    for (const gender of ["male", "female"]) {
      const path = new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
      const {scene} = await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"");
      const parent = new Group();
      parent.add(scene);
      scene.userData.animationRigName = gender === "male" ? "Rook" : "Vesper";
      const motion = createHubCharacterMotion(scene);
      const point = name => named(scene, name).getWorldPosition(new Vector3());
      const frame = { feet:[0,0,0], yaw:0, speed:0, grounded:true, vertical_speed:0 };
      const step = (n, extra = {}) => {
        for (let i = 0; i < n; i++) motion.update(1/60, { ...frame, ...extra });
      };
      step(30);
      const hips = point("pelvis").y, ankle = point("foot_r").y;
      step(18, { grounded:false, vertical_speed:-10.4 });
      step(7);
      assert.ok(hips - point("pelvis").y > .075, gender + " flexes after a hard landing");
      assert.ok(Math.abs(point("foot_r").y - ankle) < .04, gender + " keeps foot near the floor");
      step(55);
      assert.ok(Math.abs(hips - point("pelvis").y) < .025);
      const waiting = { taxi:{stage:"waiting", cab:[3,0,1], yaw:0} };
      step(60, waiting);
      assert.ok(point("hand_r").y > point("head").y, "hails the taxi");
      step(160, waiting);
      assert.ok(point("hand_r").y < hips + .12, "does not loop while waiting");
      step(42, { taxi:{...waiting.taxi, stage:"ready"} });
      assert.ok(point("hand_r").y > hips + .28, "acknowledges pickup");
      step(32, { taxi:{...waiting.taxi, stage:"riding"} });
      assert.ok(point("hand_r").y < hips + .12);
      step(22, waiting);
      step(12, {...waiting, speed:2});
      step(48, waiting);
      assert.ok(point("hand_r").y < hips + .12, "does not restart after walking");
      assert.deepEqual(parent.position.toArray(), [0,0,0]);
      motion.dispose();
    }
  } finally {await vite.close();}
});

test("greeting clocks bridge late packets, cap stale predictions and reset on cancellation", async () => {
  const { createGreetingClock } = await import("../src/game/hub/hubGreetingMotion.ts");
  for (const [kind, seconds] of [["handshake",2.1],["high_five",1.5],["fist_bump",1.6]]) {
    const sample = createGreetingClock();
    const packet = { kind, progress:.25, other:[0,0,.82] };
    const dt = 1/60;
    assert.equal(sample(packet,dt),.25);
    for (let i=0;i<30;i++) sample(packet,dt);
    const stalled = sample(packet,dt);
    assert.ok(Math.abs(stalled - .25 - .06/seconds) < 1e-6);
    const recovery = sample({...packet,progress:.46},dt);
    assert.ok(recovery > stalled && recovery - stalled <= 1.51 * dt / seconds);
    assert.equal(sample(undefined,dt),0);
    assert.equal(sample({...packet,progress:0},dt),0);
  }
});

test("paired greetings align palms or curled knuckles across body sizes and fade after interruption", async () => {
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const { createHubCharacterMotion } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const { driverHand } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const actors = [];
    for (const gender of ["female","male"]) {
      const path = new URL(`./fixtures/villager-${gender}-rig.json`, import.meta.url);
      const { scene } = await new GLTFLoader().parseAsync(await readFile(path, "utf8"), "");
      const parent = new Group();
      parent.add(scene);
      scene.userData.animationRigName = gender === "female" ? "Vesper" : "Rook";
      const hand = driverHand(scene, "r");
      const center = () => hand.hand.getWorldPosition(new Vector3()).lerp(hand.middle.getWorldPosition(new Vector3()), .5);
      const normal = () => hand.palm.clone().transformDirection(hand.hand.matrixWorld);
      const knuckle = () => named(scene,"middle_02_r").getWorldPosition(new Vector3());
      actors.push({parent, center, normal, knuckle, motion:createHubCharacterMotion(scene)});
    }
    const [a,b] = actors;
    for (const kind of ["handshake","high_five","fist_bump"]) for (const hz of [30,60,120]) {
      for (const [distance,slope,angle] of [[.7,-.08,-.33],[.8,0,0],[.9,.08,.33],[.9,-.08,-.33]]) {
        const yaw = .76;
        a.parent.position.set(7,2,-4);
        b.parent.position.copy(a.parent.position).add(new Vector3(Math.sin(yaw)*distance, slope, Math.cos(yaw)*distance));
        a.parent.rotation.y = yaw + angle;
        b.parent.rotation.y = yaw + Math.PI - angle;
        for (const r of actors) { r.motion.reset(); r.feet = r.parent.position.toArray(); }
        const duration = kind === "handshake" ? 2.1 : kind === "fist_bump" ? 1.6 : 1.5;
        const advance = (r, other, phase) => {
          const { feet, parent } = r, yaw = parent.rotation.y;
          const partner = phase === undefined ? undefined : {kind, progress:phase, other:other.feet};
          r.motion.update(1/hz,{feet,yaw,grounded:true,speed:0,presentation:{feet,yaw},partner});
          parent.updateMatrixWorld(true);
          assert.deepEqual(parent.position.toArray(),feet);
        };
        let contacts = 0, last;
        const bump = kind === "fist_bump";
        const cancelEarly = bump && angle === 0;
        for (let i=0;i<hz*duration*(cancelEarly ? .51 : bump ? 1 : .70);i++) {
          const phase = Math.floor(i*20/hz)/(20*duration);
          advance(a,b,phase); advance(b,a,phase);
          if (bump) {
            const now = actors.map(r=>r.knuckle());
            if (last) for (const [j,point] of now.entries())
              assert.ok(point.distanceTo(last[j])*hz < 3.6, "no snap during approach or recoil");
            last = now;
            const gap = now[0].distanceTo(now[1]);
            assert.ok(gap > .016, "curled knuckles stay on opposite sides");
            if (phase>=.46 && phase<=.50) {
              assert.ok(Math.abs(gap-.018)<.004, `knuckle separation ${gap}`);
              assert.ok(a.normal().y < -.98 && b.normal().y < -.98);
              contacts++;
            }
          } else if (kind==="handshake" ? phase>=.36 && phase<.64 : phase>=.46 && phase<=.50) {
            const separation = a.center().distanceTo(b.center());
            assert.ok(Math.abs(separation-.042)<.004, `${kind} at ${hz} Hz, palm separation ${separation}`);
            assert.ok(a.normal().dot(b.normal()) < -.98);
            assert.ok(Math.abs(a.center().y-b.center().y) < .004);
            contacts++;
          }
        }
        assert.ok(contacts > 0);
        for (let n=0;n<hz*.55;n++) {
          advance(a,b);advance(b,a);
          if (last && n===0) for (const [j,r] of actors.entries())
            assert.ok(r.knuckle().distanceTo(last[j])*hz < 3.6, "first unpaired frame eases out");
        }
        assert.ok(a.center().distanceTo(b.center()) > .45, "cancelled pair releases both hands");
      }
    }
    for (const r of actors) r.motion.dispose();
  } finally {await vite.close();}
});

test("Fingertip fidget and plea tap twice with inward palms, raised thumbs and separated pads", async () => {
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {buildEmoteClips,driverHand,findGaragePreviewEmote}=await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    for (const gender of ["female","male"]) {
      const path=new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
      const {scene}=await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"");
      const parent=new Group(), mixer=new AnimationMixer(scene);
      parent.add(scene);
      parent.rotation.y=gender==="male" ? .69 : 0;
      parent.updateMatrixWorld(true);
      const hands=["l","r"].map(side=>driverHand(scene,side));
      const point=bone=>parent.worldToLocal(bone.getWorldPosition(new Vector3()));
      for (const id of ["031","051"]) {
        const [clip]=buildEmoteClips(scene,[findGaragePreviewEmote(id,false)]);
        const action=mixer.clipAction(clip);
        action.play(); action.paused=true;
        let taps=0, touching=false;
        for (let i=0;i<200;i++) {
          action.time=clip.duration*i/200;
          mixer.update(0); parent.updateMatrixWorld(true);
          const tips=hands.map((hand,k)=>{
            const pad=point(hand.index[2]).lerp(point(hand.index[1]),-.60);
            if (i>=66 && i<=138) {
              const normal=hand.palm.clone().transformDirection(hand.hand.matrixWorld);
              const forward=new Vector3(0,0,1).applyQuaternion(parent.quaternion);
              assert.ok(normal.dot(forward)<-.85,"palm toward torso");
              assert.ok(point(hand.thumb[0]).y > point(named(scene,k?"pinky_01_r":"pinky_01_l")).y+.03);
              assert.ok(pad.clone().sub(point(hand.index[0])).normalize().x*(k?1:-1)>.93);
            }
            return pad;
          });
          assert.ok(tips[0].x-tips[1].x>.014,`${gender} ${id} crossed fingers at ${i}`);
          const close=tips[0].distanceTo(tips[1])<.019;
          if (close && !touching) taps++;
          touching=close;
        }
        assert.equal(taps,2,`${gender} ${id}`);
        mixer.stopAllAction(); mixer.uncacheClip(clip);
      }
    }
  } finally {await vite.close();}
});

test("Roadside carrying variants keep the fitted fallback bag on the left knuckle and clear of both legs", async () => {
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {buildEmoteClips,emoteCollection,findGaragePreviewEmote}=await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const {createHeldBagFit}=await vite.ssrLoadModule("/src/game/characters/heldBagFit.ts");
    const {EVERYDAY_WITH_BAG}=await vite.ssrLoadModule("/src/game/characters/everydayEmotes.ts");
    for (const gender of ["female","male"]) {
      const path=new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
      const {scene}=await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"");
      const holder=new Group(), mixer=new AnimationMixer(scene), fit=createHeldBagFit(scene);
      scene.add(holder);
      const point=name=>named(scene,name).getWorldPosition(new Vector3());
      // DriverBag fallback box in the hanging handle's local frame.
      const bounds=new Box3(new Vector3(-.145,-.26,-.06),new Vector3(.145,-.07,.06));
      for(const e of EVERYDAY_WITH_BAG) {
        assert.ok(emoteCollection("Roadside",true).includes(e));
        assert.equal(findGaragePreviewEmote(e.id,true),e);
        assert.notEqual(findGaragePreviewEmote(e.id,false),e);
        const [clip]=buildEmoteClips(scene,[e]);
        const action=mixer.clipAction(clip);
        action.play();action.paused=true;
        const restGrip=point("middle_01_l");
        for(let i=0;i<=60;i++) {
          action.time=clip.duration*i/60;
          mixer.update(0);scene.updateMatrixWorld(true);fit(holder);holder.updateWorldMatrix(true,true);
          const grip=holder.getWorldPosition(new Vector3());
          assert.ok(grip.distanceTo(point("middle_01_l"))<.001,e.id+" grip");
          assert.ok(Math.abs(grip.y-restGrip.y)<.15,e.id+" keeps bag below the waist");
          for(const side of ["l","r"]) {
            const hip=holder.worldToLocal(point("thigh_"+side));
            const knee=holder.worldToLocal(point("calf_"+side));
            for(let k=0;k<=10;k++)
              assert.ok(bounds.distanceToPoint(hip.clone().lerp(knee,k/10))>.085,e.id+" clears the thigh proxy");
          }
        }
        mixer.stopAllAction();mixer.uncacheClip(clip);
      }
    }
  } finally {await vite.close();}
});

test("hand contacts follow the measured surface through display smoothing and release", async t => {
  const vite = await createServer({server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]}});
  try {
    const {createHubCharacterMotion} = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const {prepareVillager} = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
    const {isCompleteRookDorian} = await vite.ssrLoadModule("/src/game/characters/rookDorian.ts");
    for (const asset of hubAuditRigs) await t.test(asset.name, async t => {
      const female = asset.name === "Vesper";
      const path = new URL(`./fixtures/villager-${female ? "female" : "male"}-rig.json`,import.meta.url);
      const scene = asset.name === "Dorian" ? await dressedRig(t, asset)
        : (await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"")).scene;
      if (!scene) return;
      assert.equal(isCompleteRookDorian(scene), asset.name === "Dorian");
      const model = prepareVillager(scene, {female, fitted:!female});
      assert.equal(model.root.userData.animationRigName, asset.name);
      const parent = new Group(), root = model.root;
      parent.add(root);
      parent.rotation.y = Math.PI/2;
      parent.position.set(11,3,-7);
      const motion = createHubCharacterMotion(root);
      const point = name => parent.worldToLocal(named(root,name).getWorldPosition(new Vector3()));
      const idle = point("hand_l"), hip = named(root,"pelvis").position.clone();
      const base = {grounded:false, speed:0, feet:[11,3,-7], yaw:Math.PI/2,
        presentation:{feet:[11,3,-7],yaw:Math.PI/2}};
      const held = {...base, climbing:true, climb_mode:"hanging", climb_contact:{front:.70,height:1.35}};
      const atop = (front,height) => {
        for (const side of ["l","r"]) {
          const palm = point("middle_01_"+side);
          assert.ok(palm.z > front && palm.z < front+.055, "palm crosses the front edge");
          assert.ok(palm.y > height && palm.y < height+.045, "palm rests above the top");
          for (const digit of ["index","middle","ring","pinky","thumb"]) {
            const tip = point(digit+"_03_"+side);
            assert.ok(tip.y >= height-.003 && tip.y < height+.045, digit+" stays near the surface");
          }
        }
      };
      try {
        for (let i=0;i<45;i++) motion.update(1/60,held);
        atop(.70,1.35);
        const wrist = named(root,"hand_l").quaternion.clone();
        motion.update(1/60,base);
        assert.ok(wrist.angleTo(named(root,"hand_l").quaternion)<.5,"no release snap");
        for (let i=0;i<60;i++) motion.update(1/60,base);
        assert.ok(point("middle_01_l").z < .6, "release clears the handhold");
        motion.reset();
        for (let i=0;i<95;i++) {
          motion.update(1/60,{...base,climbing:true,climb_mode:"ascending",climb_contact:{front:.55}});
          if (i<12) continue;
          const z = ["l","r"].flatMap(side => ["index_03","middle_03","thumb_03"]
            .map(name => point(name+"_"+side).z));
          assert.ok(Math.max(...z) > .52 && Math.max(...z) <= .551, "one hand stays at the wall");
        }
        motion.reset();
        if (asset.name !== "Rook") {
          // A forward takeoff carries the lead knee toward the next grip.
          // Scrubbing to an airborne snapshot alone must not assume a run.
          const leap = (speed) => {
            motion.reset();
            for (let i=-35;i<=21;i++) {
              const feet=[11+speed*i/60,3,-7];
              motion.update(1/60,{...base,feet,speed,grounded:i<0,
                vertical_speed:i<0?0:5.15-14.5*i/60,presentation:{feet,yaw:base.yaw}});
            }
            return point("foot_l").z-point("foot_r").z;
          };
          const stationary=leap(0), sprint=leap(5.15);
          assert.ok(sprint>.32 && sprint>stationary+.15,"only a running takeoff leads with a long stride");
          motion.reset();
        }
        const pull = createHubPullUp();
        const support = {...base, grounded:true, feet:[12.6,4.375,-7]};
        let dip, settled;
        for (let i=0;i<60;i++) {
          pull.update(1/60,held,parent.position);
          motion.update(1/60,held);
          if (i===9) dip=point("pelvis").y;
          if (i===40) settled=point("pelvis").y;
          if (i>=6) atop(.70,1.35);
        }
        assert.ok(settled-dip>.035,"the hips absorb the grip while both hands stay put");
        for (let i=0;i<45;i++) {
          const lifting=pull.update(1/60,support,parent.position);
          const feet=parent.position.toArray();
          motion.update(1/60,{...support,presentation:{feet,yaw:base.yaw,pullUp:lifting?pull.frame:undefined}});
          if (i<12) atop(11.70-feet[0],4.35-feet[1]);
          for (const side of ["l","r"]) {
            const ankle=point("foot_"+side);
            if (feet[0]+ankle.z>=11.70) assert.ok(feet[1]+ankle.y>4.35,"foot clears lip");
          }
          assert.deepEqual(parent.position.toArray(),feet);
        }
        assert.equal(pull.active,false);
        assert.deepEqual(parent.position.toArray(),support.feet);
        parent.position.fromArray(base.feet);
        // Include the four extreme height/distance pairs accepted by the server.
        for (const [height,front,interval] of [[.835,.56,1],[.89,.59,4],
          [.48,.34,4],[.48,.83,4],[1.18,.34,4],[1.18,.83,4]]) {
          motion.reset();
          let y=0;
          for (let tick=0;tick<=11;tick++) {
            const snapshot=tick-tick%interval;
            const rise=(height+.17)*snapshot/22;
            y+=(rise-y)*(1-Math.exp(-16/60));
            parent.position.y=3+y;
            motion.update(1/60,{...base,feet:[11,3+rise,-7],presentation:{feet:[11,3+y,-7],yaw:Math.PI/2},
              vaulting:true,vault_progress:snapshot/70,vault_height:height,vault_front:front});
            if (tick===9 || tick===10) atop(front,height-y);
            assert.deepEqual(parent.position.toArray(),[11,3+y,-7]);
          }
          motion.reset();
          assert.ok(point("hand_l").distanceTo(idle)<.0001);
          assert.ok(named(root,"pelvis").position.distanceTo(hip)<.0001);
        }
      } finally {motion.dispose(); model.dispose();}
    });
  } finally {await vite.close();}
});

test("dining chair measures ankle, heel, ball and sole on both starter rigs at 60 Hz", async t => {
  const vite = await createServer({
    mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const { chairSitClip, CHAIR_SEAT, SEAT_HEIGHT, SIT_IN_CHAIR } =
    await vite.ssrLoadModule("/src/game/characters/garageInteractions.ts");
  const { buildEmoteClips } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
  for (const [gender, name] of [["male", "Rook"], ["female", "Vesper"]]) {
    const fixture = new URL("./fixtures/villager-" + gender + "-rig.json", import.meta.url);
    const { scene: root } = await new GLTFLoader().parseAsync(await readFile(fixture, "utf8"), "");
    root.userData.animationRigName = name;
    root.position.y = gender === "male" ? .022773 : .009446;
    const seat = new Group(), parent = new Group();
    seat.name = CHAIR_SEAT;
    seat.position.set(0, SEAT_HEIGHT + .005, -.30);
    parent.add(root, seat);
    parent.updateMatrixWorld(true);
    assert.equal(chairSitClip(root, undefined), undefined);
    const take = chairSitClip(root, seat);
    assert.equal(take.id, SIT_IN_CHAIR);
    assert.equal(take.duration, 1.5);
    // The fixtures have no shoes. Bind floor probes in each foot's rest
    // frame so heel/sole displacement includes ankle pitch as well as rise.
    const probes = ["l", "r"].map(side => {
      const ankle = named(root, "foot_" + side), ball = named(root, "ball_" + side);
      const a = ankle.getWorldPosition(new Vector3()), b = ball.getWorldPosition(new Vector3());
      const heading = b.clone().sub(a).setY(0).normalize();
      const heel = ankle.worldToLocal(a.clone().addScaledVector(heading, -.045).setY(0));
      const sole = ankle.worldToLocal(b.clone().setY(0));
      return () => [ankle.getWorldPosition(new Vector3()), ankle.localToWorld(heel.clone()),
        ball.getWorldPosition(new Vector3()), ankle.localToWorld(sole.clone())];
    });
    const start = probes.map(fn => fn());
    const [clip] = buildEmoteClips(root, [take]);
    assert.ok(clip.validate());
    const mixer = new AnimationMixer(root);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.clampWhenFinished = true;
    const ranges = probes.map(() => start[0].map(() => ({ low: 0, high: 0, slide: 0 })));
    for (let frame = 0; frame <= 90; frame++) {
      mixer.setTime(frame / 60);
      parent.updateMatrixWorld(true);
      probes.forEach((sample, i) => sample().forEach((pt, j) => {
        const delta = pt.sub(start[i][j]), m = ranges[i][j];
        assert.ok(Number.isFinite(delta.length()));
        m.low = Math.min(m.low, delta.y);
        m.high = Math.max(m.high, delta.y);
        m.slide = Math.max(m.slide, Math.hypot(delta.x, delta.z));
      }));
    }
    const hips = named(root, "thigh_l").getWorldPosition(new Vector3())
      .lerp(named(root, "thigh_r").getWorldPosition(new Vector3()), .5);
    assert.ok(hips.distanceTo(seat.position.clone().add(new Vector3(0, .07, 0))) < .005);
    const mm = n => Math.round(n * 1000);
    for (const [i, foot] of ranges.entries()) {
      t.diagnostic(name + " chair " + (i ? "R" : "L") + " ankle heel ball sole [minY,maxY,travel] mm " +
        JSON.stringify(foot.map(m => [mm(m.low), mm(m.high), mm(m.slide)])));
    }
    for (const probe of ranges.flat()) {
      assert.ok(Math.max(-probe.low, probe.high, probe.slide) < .002, name + " slipped " + JSON.stringify(probe));
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
  }
});

function plannedMatch(createMatch, pairs) {
  const remaining = Array.from({ length: 9 }, (_, i) => i);
  let next = 0;
  const match = createMatch(() => {
    const position = remaining.indexOf(pairs[next++]);
    assert.ok(position >= 0, "unexpected throw after match point");
    const fraction = (position + .5) / remaining.length;
    remaining.splice(position, 1);
    return fraction;
  });
  assert.equal(next, pairs.length, "unexpected early winner");
  return match;
}

test("face-to-face home greetings score best of three only on the visible throw", async () => {
  const { createMatch, matchStatus, partnerPose, handTarget } = await import("../previews/home-greetings/motion.mjs");
  // Row = Dorian, column = Vesper. Each plays rock, paper or scissors.
  const outcomes = [-1, 1, 0, 0, -1, 1, 1, 0, -1];
  for (const [pairs, final] of [
    [[0, 4, 8, 2, 1, 3], [2, 1]], [[1, 5], [0, 2]],
    [[3, 7], [2, 0]], [[6, 7, 4, 1], [1, 2]],
  ]) {
    const match = plannedMatch(createMatch, pairs);
    const tally = [0, 0];
    assert.equal(match.cues.length, pairs.length);
    for (const [i, pair] of pairs.entries()) {
      const play = match.throws[i], expected = outcomes[pair];
      assert.deepEqual(play.moves, [Math.floor(pair / 3), pair % 3]);
      assert.equal(play.winner, expected);
      assert.equal(play.round, tally[0] + tally[1] + 1);
      const before = matchStatus(match, play.reveal - .001);
      assert.deepEqual(before.score, tally);
      assert.deepEqual(before.names, ["Dorian", "Vesper"]);
      assert.equal(before.complete, false);
      if (expected >= 0) tally[expected]++;
      const shown = matchStatus(match, play.reveal);
      assert.deepEqual(shown.score, tally);
      assert.equal(shown.complete, i === pairs.length - 1);
      const [cue] = match.cues[i];
      assert.deepEqual(matchStatus(match, cue), shown);
      for (const role of [0, 1]) {
        const pose = partnerPose("showdown", cue, role, true, match);
        const hand = handTarget(pose, true, 1.45, .55, .05);
        const move = play.moves[role];
        assert.equal(pose.throwSign, 1);
        assert.equal(hand.spread, Number(move === 2));
        assert.equal(hand.curl > .95, move === 0);
        assert.ok(shown.names[role].endsWith(["Rock", "Paper", "Scissors"][move]));
      }
    }
    const end = matchStatus(match, match.duration);
    assert.deepEqual(end.score, final);
    assert.equal(end.phase, (final[0] === 2 ? "Dorian" : "Vesper") + " wins the match");
    assert.deepEqual(matchStatus(match, 0).score, [0, 0]);
    assert.deepEqual(matchStatus(match, match.duration), end);
  }
});

async function homeActor(bindPartner, gender, role) {
  const fixture = new URL("./fixtures/villager-" + gender + "-rig.json", import.meta.url);
  const { scene } = await new GLTFLoader().parseAsync(await readFile(fixture, "utf8"), "");
  scene.position.y = gender === "male" ? .022773 : .009446;
  const stage = new Group();
  stage.add(scene);
  return { stage, scene, ...bindPartner(stage, scene, role) };
}

test("face-to-face home greetings keep the shared hands, shoe plants and release on the real skeletons", async t => {
  const vite = await createServer({
    mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  for (const name of ["player", "assets"]) {
    const module = await vite.transformRequest("/previews/home-greetings/" + name + ".mjs");
    assert.ok(module?.code.length, "Vite loads " + name);
  }
  const { palmSlap } = await vite.ssrLoadModule("/previews/home-greetings/palm-slap.mjs");
  for (const rate of [44100, 48000]) {
    const wave = palmSlap(rate);
    assert.equal(wave.length, Math.ceil(rate * .19));
    assert.ok(wave.every(Number.isFinite));
    assert.ok(Math.max(...wave.map(Math.abs)) < .8 && Math.max(...wave.slice(0, 700).map(Math.abs)) > .5);
    assert.ok(Math.max(...wave.slice(-500).map(Math.abs)) < .002);
  }
  const { bindPartner } = await vite.ssrLoadModule("/previews/home-greetings/rig.mjs");
  const { takes, createMatch, partnerPose, handTarget, crossedClasp } = await vite.ssrLoadModule("/previews/home-greetings/motion.mjs");
  const distance = (a, b) => a.distanceTo(b);
  const point = (actor, key) => named(actor.scene, key).getWorldPosition(new Vector3());
  const pairs = [...Object.keys(takes).map(id => [id, false]), ["dap", true]];
  for (const [id, withVesper] of pairs) {
    // Three tied throws, then a split and a decider. Exercise every shape
    // on each hand and verify that even the longest take recovers cleanly.
    const take = id === "showdown" ? plannedMatch(createMatch, [0, 4, 8, 2, 1, 3]) : takes[id];
    const actors = [await homeActor(bindPartner, "male", 0), await homeActor(bindPartner, id === "dap" && !withVesper ? "male" : "female", 1)];
    const start = actors.map(a => a.seek(id, 0, withVesper, take));
    const samples = [];
    let previous;
    for (let n = 0; n <= Math.round(take.duration * 60); n++) {
      const time = n / 60;
      const frame = actors.map(a => a.seek(id, time, withVesper, take));
      samples.push(frame);
      for (const [i, f] of frame.entries()) {
        const pose = partnerPose(id, time, i, withVesper, take);
        const sign = i ? -1 : 1;
        const waist = point(actors[i], "spine_01");
        for (const side of ["right", "left"]) {
          const hand = f[side];
          assert.ok(hand.error < .002, id + " wrist unreachable at " + n + " on " + side + " " + hand.error);
          // Test the length of the forearm, not only its endpoints. This
          // conservative trunk volume omits outfit thickness and the shoulders.
          for (let k = 0; k <= 10; k++) {
            const arm = hand.elbow.clone().lerp(hand.wrist, k / 10);
            const forward = (arm.x - waist.x) * sign - Math.max(0, arm.y - waist.y) * Math.tan(pose.bow);
            if (arm.y > waist.y - .17 && arm.y < waist.y + .38) {
              assert.ok(Math.hypot(forward / .17, (arm.z - waist.z) / .212) > 1, id + " forearm inside trunk " + n);
            }
          }
          const middle = point(actors[i], "middle_01_" + side[0]);
          assert.ok(middle.sub(hand.wrist).angleTo(hand.wrist.clone().sub(hand.elbow)) < 1.055, "wrist bend");
          if (previous) {
            assert.ok(distance(hand.wrist, previous[i][side].wrist) < .057, "abrupt wrist " + id + n);
            assert.ok(distance(hand.elbow, previous[i][side].elbow) < .057, "abrupt elbow " + id + n);
          }
        }
        if (id === "dap") {
          const other = actors[1 - i];
          const shoulders = point(other, "upperarm_l").lerp(point(other, "upperarm_r"), .5);
          // A hand can arrive at the back while the forearm goes through
          // the shoulder. Track the approach and withdrawal on both actors.
          const clearPartner = (from, to, depth) => {
            for (let k = 0; k <= 12; k++) {
              const v = from.clone().lerp(to, k / 12).sub(shoulders);
              const dx = v.x - sign * Math.max(0, -v.y) * Math.tan(pose.bow);
              const above = Math.max(0, v.y + .051);
              assert.ok(Math.hypot(dx / depth, above / .116, v.z / .245) > 1,
                "dap crosses partner's shoulder " + n + " actor " + i);
              assert.ok(Math.hypot((v.x + sign * .026) / .134, (v.y - .14) / .193, v.z / .136) > 1,
                "dap crosses partner's neck " + n + " actor " + i);
            }
          };
          clearPartner(f.left.elbow, f.left.wrist, .165);
          clearPartner(f.left.wrist, f.left.center, .13);
        }
        for (const [j, shoe] of f.feet.entries()) {
          const [x, y, z] = pose.feet[j];
          const goal = start[i].feet[j].clone().add(new Vector3(sign * x, y, sign * z));
          assert.ok(distance(shoe, goal) < .001, id + " foot drift " + n);
        }
      }
      previous = frame;
    }
    for (const [i, a] of actors.entries()) {
      for (const side of ["right", "left"]) {
        assert.ok(distance(start[i][side].wrist, previous[i][side].wrist) < 1e-5, id + " release drift");
        assert.ok(distance(start[i][side].elbow, previous[i][side].elbow) < 1e-5, id + " elbow drift");
      }
      const replay = a.seek(id, 1.9, withVesper, take);
      assert.ok(distance(replay.right.center, samples[114][i].right.center) < 1e-5);
    }
    if (id === "showdown") {
      for (const [at] of take.cues) {
        const [a, b] = samples[Math.round(at * 60)];
        assert.ok(a.right.center.x < -.08 && b.right.center.x > .08);
        assert.ok(Math.abs(a.right.center.z) < .095 && Math.abs(b.right.center.z) < .095);
      }
    } else if (id === "five") {
      assert.equal(take.cues.length, 1);
      let meets = 0, close = false;
      for (const [frame, pair] of samples.entries()) {
        const touching = distance(pair[0].right.center, pair[1].right.center) < .055;
        if (touching && !close) meets++;
        close = touching;
        for (const [i, { right }] of pair.entries()) {
          if (frame < 2) continue;
          const mid = samples[frame - 1][i].right.wrist;
          const change = right.wrist.clone().add(samples[frame - 2][i].right.wrist).addScaledVector(mid, -2);
          assert.ok(change.length() < .0055, "sudden change in high five velocity");
        }
      }
      assert.equal(meets, 1, "one palm contact per high five");
      for (const [contact] of take.cues) {
        const hit = samples[Math.round(contact * 60)], wind = samples[Math.round((contact - .36) * 60)];
        const gap = distance(hit[0].right.center, hit[1].right.center);
        assert.ok(gap > .032 && gap < .055);
        assert.ok(hit[0].right.normal.dot(hit[1].right.normal) < -.94);
        for (let i = 0; i < 2; i++) {
          assert.ok(distance(hit[i].right.wrist, wind[i].right.wrist) > .32);
          assert.ok(hit[i].right.normal.angleTo(wind[i].right.normal) > .65);
          const shoulder = time => {
            actors[i].seek(id, time);
            return point(actors[i], "upperarm_r");
          };
          assert.ok(distance(shoulder(contact), shoulder(contact - .36)) < .025);
          assert.ok(hit[i].left.wrist.y < 1.2);
          actors[i].seek(id, contact);
          for (const digit of ["index", "middle", "ring", "pinky"]) {
            for (const link of ["01", "02", "03"]) {
              const knot = point(actors[i], digit + "_" + link + "_r");
              assert.ok((i ? 1 : -1) * knot.x > .009, "finger crosses contact plane " + digit);
            }
          }
        }
      }
    } else {
      assert.ok(crossedClasp(1.41, 1.46));
      assert.ok(!crossedClasp(1.46, 1.5) && !crossedClasp(2, .1));
      assert.ok(distance(samples[60][0].right.center, samples[60][1].right.center) > 1);
      assert.ok(handTarget(partnerPose(id, 1.45, 0), true, 1.5, .56, .05).curl < .02);
      assert.ok(handTarget(partnerPose(id, 1.7, 0), true, 1.5, .56, .05).curl > .36);
      for (let n = 87; n <= 315; n++) {
        const [a, b] = samples[n];
        assert.ok(Math.abs(distance(a.right.center, b.right.center) - .04) < .004, "clasp at " + n);
      }
      assert.ok(samples[110][0].right.center.y - samples[128][0].right.center.y > .08);
      const hug = samples[230];
      if (withVesper) {
        assert.ok(hug[0].left.center.x > .27);
        assert.ok(hug[1].left.center.z > .31 && hug[1].left.center.x < 0);
      } else {
        assert.ok(hug[0].left.center.x > .29 && hug[1].left.center.x < -.29);
      }
      assert.ok(hug[0].left.center.z < -.12 && hug[1].left.center.z > .12);
    }
  }
});

test("dining chair scenes plant both starters, clear the table and recover the arms at 60 Hz", async t => {
  const vite = await createServer({
    mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const { bindPartner } = await vite.ssrLoadModule("/previews/home-greetings/rig.mjs");
  const { diningTakes, partnerPose, seatHip, seatDistance } = await vite.ssrLoadModule("/previews/home-greetings/motion.mjs");
  const distance = (a, b) => a.distanceTo(b);
  const point = (actor, key) => named(actor.scene, key).getWorldPosition(new Vector3());
  const { diningFurniture } = await vite.ssrLoadModule("/previews/home-greetings/dining.mjs");
  const props = [];
  diningFurniture((size, pos) => props.push({ size, pos }), false);
  const seats = props.filter(p => p.size[1] === .06);
  assert.deepEqual(seats.map(p => p.pos[0]), [-seatDistance, seatDistance]);
  const table = props.find(p => p.size[1] === .045);
  const edge = table.size[0] * .5, underside = table.pos[1] - table.size[1] * .5;
  const actors = [await homeActor(bindPartner, "male", 0), await homeActor(bindPartner, "female", 1)];
  for (const [i, a] of actors.entries()) {
    const sign = i ? -1 : 1;
    const rest = a.seek("five", 0);
    const anchors = rest.feet.map(foot => foot.clone().sub(a.stage.position));
    for (const [id, take] of Object.entries(diningTakes)) {
      let last, first, saved, seatedSpan = 0;
      for (let n = 0; n <= Math.round(take.duration * 60); n++) {
        const at = n / 60, p = partnerPose(id, at, i);
        const frame = a.seek(id, at), waist = point(a, "spine_01");
        if (!n) first = frame;
        if (n === 176) saved = frame;
        assert.ok(p.feet.some(foot => foot[1] < 1e-5), "lost both supports");
        for (const [j, side] of ["right", "left"].entries()) {
          const hand = frame[side], [x, y, z] = p.feet[j];
          const goal = anchors[j].clone().add(new Vector3(sign * (x - p.start), y, sign * z));
          assert.ok(distance(goal, frame.feet[j]) < .001, id + " foot drift " + n);
          const knee = point(a, "calf_" + side[0]);
          if (p.sit === 1) {
            const hip = point(a, "thigh_" + side[0]);
            assert.ok(Math.abs(hip.y - seatHip[i]) < .001 && Math.abs(hip.x - seats[i].pos[0]) < .065);
            assert.ok(knee.y + .085 < underside && knee.y > .43);
            seatedSpan = Math.max(seatedSpan, Math.abs(knee.z) + .085,
              Math.abs(hand.elbow.z) + .068, Math.abs(hand.wrist.z) + .09);
          }
          assert.ok(Math.abs(knee.x) > edge + .07, id + " knee hits table " + n);
          assert.ok(hand.error < .002, id + " unreachable wrist " + n);
          for (let k = 0; k <= 10; k++) {
            const arm = hand.elbow.clone().lerp(hand.wrist, k / 10);
            const forward = (arm.x - waist.x) * sign - Math.max(0, arm.y - waist.y) * Math.tan(p.bow);
            assert.ok(Math.hypot(forward / .17, (arm.z - waist.z) / .212) > 1, id + " arm inside torso " + n);
            assert.ok(Math.abs(arm.x) > edge + .035 || arm.y > .84, id + " arm hits table " + n);
          }
          if (last) {
            assert.ok(distance(hand.wrist, last[side].wrist) < .026, id + " wrist jump " + n);
            assert.ok(distance(hand.elbow, last[side].elbow) < .027, id + " elbow jump " + n);
          }
        }
        last = frame;
      }
      // Seating study only. Mirror the widest measured seated envelope
      // along each side at .84 m centers. A moving guest needs a clear aisle.
      for (const places of [2, 4, 6]) {
        const centers = Array.from({ length: places / 2 }, (_, j) => (j - (places / 2 - 1) / 2) * .84);
        for (const [j, center] of centers.entries()) {
          if (j) assert.ok(center - centers[j - 1] > 2 * seatedSpan, id + " adjacent seat overlap");
          assert.ok(Math.abs(center) + seatedSpan < places * .21, id + " outside seating bay");
        }
      }
      // Join ends in the opening pose of Table talk. Solo and conversation
      // return to their respective standing and seated rest poses.
      const target = id === "join" ? a.seek("talk", 0) : first;
      for (const side of ["right", "left"]) {
        for (const joint of ["wrist", "elbow"])
          assert.ok(distance(last[side][joint], target[side][joint]) < 1e-5, id + " hand return " + side);
      }
      a.seek("dap", 3.86, true);
      const replay = a.seek(id, 176 / 60);
      assert.ok(distance(replay.right.center, saved.right.center) < 1e-5);
      assert.ok(distance(replay.left.center, saved.left.center) < 1e-5);
      assert.ok(distance(a.seek("five", 0).right.wrist, rest.right.wrist) < 1e-5);
    }
  }
});

test("seated coffee keeps supported grips and clear forearms through release at 60 Hz", async t => {
  const vite = await createServer({
    mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const { bindPartner } = await vite.ssrLoadModule("/previews/home-greetings/rig.mjs");
  const { cupTakes, coffee, partnerPose, expression, seatHip } = await vite.ssrLoadModule("/previews/home-greetings/motion.mjs");
  const distance = (a, b) => a.distanceTo(b);
  const point = (actor, key) => named(actor.scene, key).getWorldPosition(new Vector3());
  const actors = [await homeActor(bindPartner, "male", 0), await homeActor(bindPartner, "female", 1)];
  const separation = t => {
    const [a, b] = coffee("toast", t).cups;
    return Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]);
  };
  assert.ok(Math.abs(separation(3.42) - .084) < 1e-6);
  const handoff = [0, 2.5, 3.52, 4.23, 6.4].map(at => coffee("pass", at).cups[0].owner);
  assert.deepEqual(handoff, ["table", "Dorian", "both", "Vesper", "table"]);
  assert.deepEqual(coffee("pass", 3.36).grip, [1, 1]);
  assert.deepEqual(coffee("pass", 3.68).grip, [1, 1]);
  assert.deepEqual(coffee("pass", 3.36).cups[0].pos, coffee("pass", 3.68).cups[0].pos);
  for (const [id, take] of Object.entries(cupTakes)) {
    for (const [i, a] of actors.entries()) {
      if (take.solo && !i) continue;
      const first = a.seek(id, 0), sign = i ? -1 : 1;
      let last = first, saved;
      for (let n = 0; n <= Math.round(take.duration * 60); n++) {
        const at = n / 60, p = partnerPose(id, at, i), frame = a.seek(id, at);
        const waist = point(a, "spine_01"), [x, y, z, tilt] = p.cup;
        const label = id + " actor " + i + " frame " + n;
        if (n === 212) saved = frame;
        assert.ok(a.faceCenter().y > waist.y);
        assert.ok(Object.values(expression(p)).every(value => value >= 0 && value <= 1));
        assert.ok(Math.abs(point(a, "thigh_r").y - seatHip[i]) < .001);
        if (id === "toast") assert.ok(separation(at) >= .084 - 1e-6, label + " cups intersect");
        if (y > .84301 && id !== "pass") assert.equal(p.grip, 1);
        if (id === "pass" && y > .84301) assert.ok(coffee(id, at).grip.includes(1));
        if (p.grip === 1) {
          const radius = joint => Math.hypot((joint.x - x) * Math.cos(tilt) + (joint.y - y) * Math.sin(tilt), joint.z - z);
          assert.ok(Math.abs(radius(frame.right.center) - .065) < .003, label + " palm wandered");
          for (const digit of ["index", "middle", "ring"])
            assert.ok(radius(point(a, digit + "_03_r")) > .041, label + " finger through cup " + digit);
        }
        for (const [j, side] of ["right", "left"].entries()) {
          const hand = frame[side];
          assert.ok(distance(frame.feet[j], first.feet[j]) < .001, label + " foot drift");
          assert.ok(hand.error < .002, label + " unreachable wrist");
          assert.ok(distance(hand.wrist, last[side].wrist) < .028, label + " wrist jump");
          assert.ok(distance(hand.elbow, last[side].elbow) < .03, label + " elbow jump");
          for (let k = 0; k <= 10; k++) {
            const arm = hand.elbow.clone().lerp(hand.wrist, k / 10);
            const forward = (arm.x - waist.x) * sign - Math.max(0, arm.y - waist.y) * Math.tan(p.bow);
            assert.ok(Math.hypot(forward / .17, (arm.z - waist.z) / .212) > 1, label + " forearm inside torso");
            assert.ok(Math.abs(arm.x) > .295 || arm.y > .84, label + " arm hits table");
          }
        }
        last = frame;
      }
      a.seek("dap", 3.86, true);
      const replay = a.seek(id, 212 / 60);
      for (const side of ["right", "left"]) {
        for (const joint of ["wrist", "elbow", "center", "normal"]) {
          assert.ok(distance(first[side][joint], last[side][joint]) < 1e-5, id + " hand return " + side);
          assert.ok(distance(replay[side][joint], saved[side][joint]) < 1e-5, id + " replay " + side);
        }
      }
    }
  }
});

test("coffee service leaves Vesper's place clear until a single drink is served", async () => {
  const { serviceTake, coffeeService } = await import("../previews/home-greetings/motion.mjs");
  const { trayRadius, tableRadius } = await import("../previews/home-greetings/coffee-station.mjs");
  assert.ok(trayRadius < tableRadius);
  for (let count = 1; count <= 4; count++) {
    const seated = serviceTake(count, "table").duration;
    const batch = coffeeService(serviceTake(count, "table"), seated).cups;
    for (const { pos: [x,,z] } of batch) {
      assert.ok(x + .042 < 0, "cup already at the guest's place");
      assert.ok(Math.hypot(x, z) + .042 < trayRadius - .012, "cup hits tray rim");
    }
    for (const action of count === 1 ? ["pass"] : ["pass", "toast"]) {
      const take = serviceTake(count, action);
      const end = coffeeService(take, take.duration).cups;
      assert.equal(end.length, count);
      assert.equal(end.filter(c => c.pos[0] > 0).length, 1);
      const received = action === "pass" ? 0 : 1;
      for (let i = 0; i < count; i++) {
        const [x,y,z] = end[i].pos;
        assert.ok(Math.hypot(x,z) + .042 < trayRadius - .012);
        assert.ok(Math.abs(y - batch[i].pos[1]) < 1e-6);
        if (i === received) assert.ok(x > .1);
        else assert.ok(Math.hypot(x - batch[i].pos[0], z - batch[i].pos[2]) < 1e-6);
      }
    }
  }
});

test("coffee service offers a finished batch once, carries it level and seats both rigs at 60 Hz", async t => {
  const vite = await createServer({
    mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => vite.close());
  const { bindPartner } = await vite.ssrLoadModule("/previews/home-greetings/rig.mjs");
  const { serviceTake, serviceChoices, chooseService, coffeeService, partnerPose } = await vite.ssrLoadModule("/previews/home-greetings/motion.mjs");
  const distance = (a, b) => a.distanceTo(b);
  const point = (actor, key) => named(actor.scene, key).getWorldPosition(new Vector3());
  const actors = [await homeActor(bindPartner, "male", 0), await homeActor(bindPartner, "female", 1)];
  const { coffeeStation } = await vite.ssrLoadModule("/previews/home-greetings/coffee-station.mjs");
  const geometry = [];
  coffeeStation((group, size, center) => geometry.push({ group, size, center }));
  const handles = geometry.filter(part => part.group === "tray" && part.size[2] === .173);
  assert.equal(handles.length, 2);
  for (const count of [0, 2.5, 5]) assert.throws(() => serviceTake(count));
  for (const n of [1,2,3,4]) {
    const brew = serviceTake(n), ready = brew.duration;
    assert.deepEqual(serviceChoices(brew, ready), n === 1 ? ["table","pass"] : ["table","pass","toast"]);
    assert.throws(() => chooseService(brew, 1.2, "pass"));
    if (n === 1) assert.throws(() => chooseService(brew, ready, "toast"));
    const table = chooseService(brew, ready, "table");
    assert.deepEqual(serviceChoices(table, 7), []);
    assert.equal(coffeeService(brew, 0).cups.every(cup => !cup.fill), true);
    assert.equal(coffeeService(brew, 2).cups.every(cup => cup.pouring), true);
    assert.equal(coffeeService(brew, ready).cups.every(cup => cup.fill === 1), true);
    const served = coffeeService(table, table.duration);
    assert.equal(served.cups.length, n);
    assert.ok(Math.abs(served.tray[1] - .797) < 1e-6);
    assert.deepEqual(chooseService(brew, ready, "pass"), chooseService(table, table.duration, "pass"));
    for (const key of serviceChoices(table, table.duration)) {
      const take = chooseService(table, table.duration, key);
      assert.deepEqual(serviceChoices(take, take.duration), []);
      for (let frame = 0; frame <= Math.round(take.duration * 60); frame++) {
        const at = frame / 60, { cups, tray } = coffeeService(take, at);
        assert.equal(cups.length, n);
        for (const [j,cup] of cups.entries()) {
          if (at <= table.duration || j >= (key === "toast" ? 2 : 1)) {
            const origin = served.cups[j].pos;
            assert.ok(Math.abs(cup.pos[0] - tray[0] - origin[0]) < 1e-6);
            assert.ok(Math.abs(cup.pos[2] - tray[2] - origin[2]) < 1e-6);
            assert.ok(Math.abs(cup.pos[1] - tray[1] - .046) < 1e-6);
          }
          for (const other of cups.slice(0,j)) {
            const [x,y,z] = other.pos;
            assert.ok(Math.abs(y-cup.pos[1]) >= .092 || Math.hypot(x-cup.pos[0], z-cup.pos[2]) >= .084 - 1e-6);
          }
        }
      }
    }
  }
  for (const [i,a] of actors.entries()) {
    const sign = i ? -1 : 1, take = serviceTake(4, "toast");
    const neutral = a.seek("pass", 0);
    let last, saved;
    for (let n = 0; n <= Math.round(60 * take.duration); n++) {
      const at = n / 60, p = partnerPose("service", at, i, true, take);
      const frame = a.seek("service", at, true, take);
      const waist = point(a, "spine_01");
      if (n === 410) saved = frame;
      const label = "coffee service role " + i + " frame " + n;
      for (const [j,side] of ["right", "left"].entries()) {
        const hand = frame[side], [x,y,z] = p.feet[j];
        const anchor = neutral.feet[j].clone().add(new Vector3(sign*x, y, sign*z));
        assert.ok(distance(anchor, frame.feet[j]) < .001, label + " foot drift");
        assert.ok(hand.error < .002, label + " unreachable wrist");
        if (!i && at >= 4.9 && at <= 10.1) {
          const handle = handles.find(h => h.center[2] * (j ? -1 : 1) > 0);
          const target = new Vector3(...p.tray).add(new Vector3(...handle.center));
          assert.ok(Math.abs(hand.center.y - target.y - .038) < .002, label + " lost handle height");
          assert.ok(Math.abs(hand.center.x - target.x + .024) < .002, label + " lost handle");
          assert.ok(Math.abs(hand.center.z - target.z) < .007, label + " lateral drift");
          assert.equal(p.grip, 1);
        }
        for (let k = 0; k <= 10; k++) {
          const arm = hand.elbow.clone().lerp(hand.wrist, k / 10);
          const forward = (arm.x - waist.x)*sign - Math.max(0, arm.y-waist.y)*Math.tan(p.bow);
          assert.ok(Math.hypot(forward/.17, (arm.z-waist.z)/.212) > 1, label + " arm in torso");
        }
        if (last) for (const joint of ["wrist","elbow"])
          assert.ok(distance(last[side][joint], hand[joint]) < .029, label + " discontinuity");
        if (n === 726 || n === Math.round(60 * take.duration))
          assert.ok(distance(neutral[side].center, hand.center) < .001, label + " lap return");
      }
      last = frame;
    }
    a.seek("five", 1.7);
    const replay = a.seek("service", 410 / 60, true, take);
    assert.ok(distance(saved.right.wrist, replay.right.wrist) < 1e-6);
  }
});
