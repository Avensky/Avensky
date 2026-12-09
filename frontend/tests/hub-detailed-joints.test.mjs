import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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

test("both actual hero rigs animate each finger, wrist, ankle and toe joint in human motion", async t=>{
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  try {
    const {buildEmoteClips}=await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const {createHubCharacterEmotes}=await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    for(const gender of ["female","male"]) await t.test(gender+" rig",async()=>{
      const path=new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
      const {scene}=await new GLTFLoader().parseAsync(await readFile(path,"utf8"),"");
      const emotes=createHubCharacterEmotes();
      const clips=buildEmoteClips(scene,emotes);
      const targets=["walk","brisk","run","backWalk","jumpTakeoff","jumpRise",
        "jumpApex","jumpFall","jumpLand","vault"];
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
      for(const name of targets){
        const emote=emotes.find(e=>e.name===name);
        // Grounded gait has an intentional bounded visual pelvis bob ('rise'),
        // but never supplies horizontal/world travel. Jump/vault clips have no
        // root displacement channels at all.
        const forbidden=["travel","translation","position",
          ...(["walk","brisk","run","backWalk","jumpTakeoff","jumpRise",
            "jumpApex","jumpFall","jumpLand","vault"].includes(name) && 
             !["walk","brisk","run","backWalk"].includes(name) ? ["rise"] : [])];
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
    for(const kind of ["walk","run","backWalk","jumpTakeoff","jumpLand","vault"]){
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
