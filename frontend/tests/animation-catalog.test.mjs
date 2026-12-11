import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { AnimationClip, AnimationMixer, BooleanKeyframeTrack, Box3, Group, LoopOnce, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { easeGestureTurns } from "../src/game/characters/gestureTiming.ts";
import { createServer } from "vite";
import { loadAnimationCatalog } from "../scripts/audit-animation-catalog.mjs";
import { CITY_DRIVING_TAKES, cockpitTakesForWheel } from "../src/game/characters/cockpitEmotes.ts";
import { EVERYDAY_EMOTES } from "../src/game/characters/everydayEmotes.ts";
import { sampleCityDriving } from "../src/game/preview/cityDrivingMotion.ts";

const { buildAnimationCatalog, validateAnimationCatalog, auditAnimationCatalog, formatAnimationCatalogMarkdown } = await loadAnimationCatalog();
const revision = { commit: "fixture", workingTree: "unknown" };

test("source catalog preserves bag variants, static poses and separate contextual playback", () => {
  const catalog = buildAnimationCatalog();
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  const report = auditAnimationCatalog(catalog, revision);
  // The base catalog is stable; the human movement controller may add
  // explicit, tested swim/climb motion clips without invalidating its inventory.
  const movementClips = ["hub-tread","hub-swim","hub-climb","hub-hang","hub-shimmy","hub-corner",
    "hub-wallRunL","hub-wallRunR","hub-wallKickL","hub-wallKickR","hub-ledgeLeapL","hub-ledgeLeapR",
    "hub-wallHold","hub-downClimb","hub-releaseGrip","hub-heavyLand",
    "hub-backWalk","hub-vault","hub-vaultLowFar","hub-vaultHighNear","hub-vaultHighFar",
    "hub-jumpTakeoff","hub-jumpRise","hub-jumpApex","hub-jumpFall","hub-jumpLand","hub-runningJump","hub-pullUp","hub-dead"];
  const installed = movementClips.filter(id => catalog.records.some(record => record.id === id));
  assert.equal(report.counts.records, 373 + installed.length + 12 + 6 + 2 + 3);
  for (const id of ["hub-handshake", "hub-highFive", "hub-fistBump"])
    assert.equal(catalog.records.find(record => record.id === id)?.kind, "hub-motion");
  assert.equal(report.counts.uniqueIds, report.counts.records);
  assert.deepEqual(report.counts.standingViews, { withoutBag: 221, withBag: 128, union: 223 });
  assert.equal(report.counts.poseSequenceEligibleMotions, 195);
  const breathing = catalog.records.find(entry => entry.id === "001");
  assert.equal(breathing.authored.length, 2);
  assert.notDeepEqual(breathing.authored[0].emote.keys, breathing.authored[1].emote.keys, "bag adaptation must not be lost by ID deduplication");
  const held = catalog.records.find(entry => entry.id === "pose-hand-on-hip");
  assert.equal(held.playback.repetition, "held");
  assert.deepEqual(held.authored[0].emote.keys[0][1], held.authored[0].emote.keys[1][1]);
  const mirror = catalog.records.find(entry => entry.id === "mirror-lipstick");
  assert.deepEqual(mirror.authored, [], "do not invent a mirror fit for the audit");
  assert.equal(mirror.durationSeconds, null);
  assert.equal(catalog.records.find(entry => entry.id === "051").playback.layerReview, "unknown", "Expressions are not automatically additive overlays");
  assert.equal(catalog.records.filter(entry => entry.provenance.origin === "imported-static-bvh").length, 117);
  assert.ok(catalog.records.every(entry => entry.playback.rigFitReview === "not-audited" && entry.provenance.licenseReview === "not-audited"));
});

test("everyday gestures resolve through Roadside and the two pickup states share their authored keys", () => {
  const { records, references } = buildAnimationCatalog();
  const get = id => records.find(record => record.id === id);
  assert.equal(EVERYDAY_EMOTES.length, 12);
  for (const { id } of EVERYDAY_EMOTES) {
    assert.deepEqual(get(id).collections, ["Roadside"]);
    assert.deepEqual(get(id).contexts, ["standing-without-bag", "standing-with-bag"]);
    const carrying = get(id).authored.find(item => item.context === "standing-with-bag").emote;
    assert.ok(carrying.keys.every(([,pose]) => pose.fingerCurls?.l?.length === 5 && !pose.leftHand && !pose.leftPalm));
    assert.ok(get(id).finder.actions.length);
    assert.ok(references.some(ref => ref.targetId === id && ref.relation === "pose-sequence-motion"));
  }
  for (const [id, hub] of [["hail-cab", "hub-hailCab"], ["pickup-thanks", "hub-pickupThanks"]]) {
    assert.deepEqual(get(hub).authored[0].emote.keys, get(id).authored[0].emote.keys);
  }
});

test("city driving takes use a fitted driving set and return to a neutral grip and pedals", () => {
  const { records } = buildAnimationCatalog();
  assert.equal(CITY_DRIVING_TAKES.length, 6);
  for (const { id } of CITY_DRIVING_TAKES) {
    assert.ok(records.find(take => take.id === id).requirements.includes("driving-set"));
    assert.ok(!cockpitTakesForWheel(true, false).some(take => take.id === id));
    assert.ok(cockpitTakesForWheel(true, true).some(take => take.id === id));
    let peak = 0;
    for (let n = 0; n <= 120; n++) {
      const pose = sampleCityDriving(id, n / 120);
      const values = Object.values(pose);
      assert.ok(values.every(Number.isFinite));
      if (!n || n === 120) assert.ok(values.every(v => v === 0));
      for (const v of [pose.brake, pose.brakeFoot, pose.throttle, pose.clutch, pose.gesture]) assert.ok(v >= 0 && v <= 1);
      assert.equal(pose.throttle * pose.brakeFoot, 0);
      if (pose.brake) assert.equal(pose.brakeFoot, 1);
      peak = Math.max(peak, ...values.map(Math.abs));
    }
    assert.ok(peak > .5);
  }
  assert.equal(sampleCityDriving("drive-check-left", .5).lookYaw, -sampleCityDriving("drive-check-right", .5).lookYaw);
  assert.equal(sampleCityDriving("drive-passenger", .5, -1).lookYaw, -sampleCityDriving("drive-passenger", .5, 1).lookYaw);
  assert.equal(sampleCityDriving("drive-honk", .5), undefined);
});

test("facial gestures are searchable, playable with either loadout and eligible for pose sequences", () => {
  const { records, references } = buildAnimationCatalog();
  for (const id of ["201", "202", "203", "204", "205", "206"]) {
    const entry = records.find(record => record.id === id);
    assert.deepEqual(entry.collections, ["Expressions"]);
    assert.deepEqual(entry.contexts, ["standing-without-bag", "standing-with-bag"]);
    assert.ok(entry.finder.actions.length > 0);
    assert.ok(references.some(ref => ref.targetId === id && ref.relation === "pose-sequence-motion"));
    assert.ok(entry.authored.every(variant => variant.emote.thumbnail === "face"));
  }
});

test("validation exposes duplicate IDs and source contexts instead of silently overwriting", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const first = catalog.records[0];
  catalog.records.push({ ...first });
  first.authored.push(first.authored[0]);
  const codes = validateAnimationCatalog(catalog).map(issue => issue.code);
  assert.ok(codes.includes("duplicate-identity"));
  assert.ok(codes.includes("duplicate-variant"));
});

test("identical collection aliases are valid but conflicting definitions are reported", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "010");
  const alias = structuredClone(entry.authored[0]);
  alias.sourceGroup = "Collection alias";
  entry.authored.push(alias);
  entry.collections.push(alias.sourceGroup);
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  alias.emote.duration += 1;
  assert.ok(validateAnimationCatalog(catalog).some(issue => issue.code === "conflicting-variant"));
});

test("sequence eligibility follows the no-bag source instead of another context's adaptation", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "001");
  const bag = entry.authored.find(variant => variant.context === "standing-with-bag");
  bag.emote = structuredClone(bag.emote);
  bag.emote.prop = "phone";
  assert.deepEqual(validateAnimationCatalog(catalog), []);
  catalog.references.push({ owner: "test", targetId: "bag-lift", relation: "pose-sequence-motion" });
  assert.ok(validateAnimationCatalog(catalog).some(issue => issue.code === "sequence-context"));
});

test("validation catches dangling references, prop misuse, invalid durations and authored keys", () => {
  const catalog = structuredClone(buildAnimationCatalog());
  const entry = catalog.records.find(item => item.id === "010");
  const emote = entry.authored[0].emote;
  emote.id = "wrong-id";
  emote.duration = NaN;
  emote.prop = "unknown-tool";
  emote.keys = [[0.7, { torso: [Infinity, 0, 0] }], [0.2, {}], [1.1, {}]];
  catalog.records.find(item => item.id === "002").authored[0].emote.keys = [[0, { prop: { offset: [0, 0, 0] } }]];
  catalog.references.push({ owner: "test", targetId: "missing", relation: "personality" });
  catalog.references.push({ owner: "test", targetId: "010", relation: "pose-sequence-motion" });
  catalog.references.push({ owner: "test", targetId: "pose-neutral", relation: "personality" });
  catalog.references.push({ owner: "010", targetId: "mirror-lipstick", relation: "mirror-template" });
  catalog.references.push({ owner: "missing", targetId: "pose-neutral", relation: "stance-pose" });
  const codes = new Set(validateAnimationCatalog(catalog).map(issue => issue.code));
  for (const code of ["variant-identity", "invalid-duration", "unknown-prop", "non-finite-pose", "unordered-keys", "invalid-key-time", "undeclared-prop", "dangling-reference", "sequence-prop", "reference-kind", "reference-context", "reference-owner", "dangling-owner"]) assert.ok(codes.has(code), code);
});

test("audit counts and Markdown are deterministic and state their evidence limits", () => {
  const first = auditAnimationCatalog(buildAnimationCatalog(), revision);
  assert.deepEqual(auditAnimationCatalog(buildAnimationCatalog(), revision), first);
  const markdown = formatAnimationCatalogMarkdown(first);
  assert.match(markdown, /Revision: fixture \(unknown\)/);
  assert.match(markdown, /no rendered or device measurements/);
  assert.match(markdown, /NPC-specific/);
  assert.match(markdown, /Dialogue\/voice/);
});

test("CLI reports the actual revision and supports machine-readable inventory without a server", () => {
  const script = fileURLToPath(new URL("../scripts/audit-animation-catalog.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: "utf8" });
  const report = JSON.parse(output);
  assert.match(report.revision.commit, /^[a-f0-9]{40}$/);
  assert.ok(["clean", "modified"].includes(report.revision.workingTree));
  assert.equal(report.validation.passed, true);
  assert.equal(report.counts.uniqueIds, buildAnimationCatalog().records.length);
});

test("reversal easing preserves contact keys, prop timing, sign-equivalent rotations and discrete visibility", () => {
  const times = [0,.5,1];
  const arm = new QuaternionKeyframeTrack(".quaternion",times,[0,0,0,1, 0,.6,0,.8, 0,0,0,-1]);
  const prop = new VectorKeyframeTrack("prop.position",times,[0,0,0, 1,0,0, 0,0,0]);
  const visible = new BooleanKeyframeTrack("prop.visible",times,[false,true,false]);
  const clip = new AnimationClip("turn",1,[arm,prop,visible]);
  easeGestureTurns(clip,[[0,{}],[.5,{rightHand:[0,0,1]}],[1,{}]]);
  assert.ok(clip.validate());
  assert.deepEqual(arm.times,prop.times);
  assert.deepEqual(Array.from(visible.times),times);
  assert.equal(arm.times.length,7);
  assert.ok(prop.values[3] < arm.times[1]*2,"approach begins gently");
  assert.ok(prop.values[6] > arm.times[2]*2,"approach slows near contact");
  for (const [j,t] of times.entries()) {
    const i = arm.times.indexOf(t);
    assert.ok(i>=0);
    assert.equal(prop.values[3*i],j===1?1:0);
    assert.equal(arm.values[i*4+3],Math.fround([1,.8,-1][j]));
  }
});

// Skeleton coverage only. Garments, real props, vehicle meshes and server
// contact targets have additional reviews in CHARACTER_COVERAGE.md.
test("both public rigs play the whole library with bounded wrists and stable parking brake reaches", async t => {
  const vite=await createServer({
    mode:"staging",server:{middlewareMode:true,hmr:false,ws:false},
    appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
  });
  t.after(()=>vite.close());
  const [garage,hub,cockpit,stations,takes,mirror] = await Promise.all([
    "characters/garageEmotes", "hub/hubCharacterMotion", "preview/garageCockpit",
    "preview/garageStations", "characters/cockpitEmotes", "characters/mirrorCheck",
  ].map(path=>vite.ssrLoadModule("/src/game/"+path+".ts")));
  const { records } = buildAnimationCatalog();
  const station = stations.GARAGE_STATIONS.brz, from = new Vector3(1.35,0,-.19);
  const bounds = new Box3(new Vector3(-.89,0,-2),new Vector3(.89,1.3,2));
  const fit = mirror.fitMirrorCheck(from,mirror.nearestSideMirror(new Group(),station,bounds,from),1);
  for (const [gender,name] of [["female","Vesper"],["male","Rook"]]) {
    const url = new URL(`./fixtures/villager-${gender}-rig.json`,import.meta.url);
    const {scene:root} = await new GLTFLoader().parseAsync(await readFile(url,"utf8"),"");
    const parent = new Group(), mixer = new AnimationMixer(root);
    parent.add(root);
    root.userData.animationRigName = name;
    const arms = ["l","r"].map(side=>({
      elbow:root.getObjectByName("lowerarm_"+side), hand:root.getObjectByName("hand_"+side),
      middle:root.getObjectByName("middle_01_"+side), previous:new Vector3(),
    }));
    const seen = new Set(), a = new Vector3(), b = new Vector3(), c = new Vector3();
    let frames=0, peak=0, fastest=0;
    function sample(id,world,step=0) {
      world.updateMatrixWorld(true);
      for (const arm of arms) {
        a.setFromMatrixPosition(arm.elbow.matrixWorld);
        b.setFromMatrixPosition(arm.hand.matrixWorld);
        c.setFromMatrixPosition(arm.middle.matrixWorld);
        if (step) fastest=Math.max(fastest,a.distanceTo(arm.previous)/step);
        arm.previous.copy(a);
        const angle=c.sub(b).angleTo(b.sub(a))*180/Math.PI;
        assert.ok(angle<85,`${name} ${id} wrist angle ${angle}`);
        peak=Math.max(peak,angle);
      }
      seen.add(id); frames++;
    }
    const movement = new Map(hub.createHubCharacterEmotes(hub.measureHubGait(root),hub.measureHubVaultRig(root)).map(e=>[e.id,e]));
    for (const record of records) {
      const variants = record.id.startsWith("mirror-") ? [{emote:mirror.makeupPreviewEmote(record.id,fit)}] : record.authored;
      for (const variant of variants) {
        const emote=movement.get(record.id) ?? variant.emote;
        const [clip]=garage.buildEmoteClips(root,[emote]);
        assert.ok(clip.validate(),record.id);
        assert.equal(clip.duration,emote.duration);
        const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play();
        action.clampWhenFinished=true;
        const count=record.kind==="held-pose"?2:Math.max(28,Math.min(110,Math.ceil(clip.duration*18)));
        for (let i=0;i<count;i++) {
          mixer.setTime(clip.duration*i/(count-1));
          sample(record.id,parent);
        }
        mixer.stopAllAction(); mixer.uncacheClip(clip);
      }
    }
    const { pullOn, waistFit } = await vite.ssrLoadModule("/src/game/characters/clothingChange.ts");
    const dressingJoints = ["index_01_l","index_01_r","thumb_01_l","thumb_01_r"]
      .map(joint => root.getObjectByName(joint));
    const dressingRest = {
      hands: ["l","r"].map(side => root.getObjectByName("hand_"+side).getWorldPosition(new Vector3())),
      feet: ["l","r"].flatMap(side => ["foot_","ball_"].map(prefix =>
        root.getObjectByName(prefix+side).getWorldPosition(new Vector3()))),
      fingers: dressingJoints.map(joint => joint.quaternion.clone()),
    };
    for (const [take, contact, area] of [[pullOn,.36,"upper"],[waistFit,.39,"waist"]]) {
      const [clip] = garage.buildEmoteClips(root, [take]);
      assert.ok(clip.validate());
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      let previous = dressingRest.hands.map(point => point.clone()), largestStep = 0;
      for (let frame = 0; frame <= 90; frame++) {
        mixer.setTime(clip.duration * frame / 90);
        sample(take.id, parent);
        const hands = ["l","r"].map(side =>
          root.getObjectByName("hand_"+side).getWorldPosition(new Vector3()));
        for (const [index, hand] of hands.entries()) {
          largestStep = Math.max(largestStep, hand.distanceTo(previous[index]));
          previous[index].copy(hand);
        }
        const feet = ["l","r"].flatMap(side => ["foot_","ball_"].map(prefix =>
          root.getObjectByName(prefix+side).getWorldPosition(new Vector3())));
        for (const [index, foot] of feet.entries())
          assert.ok(foot.distanceTo(dressingRest.feet[index]) < .012,
            `${name} ${take.id} keeps the foot and toe planted`);
        if (frame === Math.round(contact * 90)) {
          const anchor = root.getObjectByName(area === "upper" ? "spine_05" : "pelvis")
            .getWorldPosition(new Vector3());
          assert.ok(Math.abs(hands[0].y-hands[1].y) < .04,
            `${name} ${take.id} reaches both sides together`);
          for (const hand of hands) {
            if (area === "upper")
              assert.ok(hand.y > root.getObjectByName("spine_04").getWorldPosition(new Vector3()).y
                && hand.y < root.getObjectByName("neck_01").getWorldPosition(new Vector3()).y+.035,
                `${name} reaches the collar and hem zone`);
            else assert.ok(Math.abs(hand.y-anchor.y) < .16,
              `${name} reaches the waistband zone`);
          }
          const curl = dressingJoints.reduce((sum,joint,index) =>
            sum + joint.quaternion.angleTo(dressingRest.fingers[index]),0);
          assert.ok(curl > .25,`${name} ${take.id} closes the contact fingers`);
          for (const side of ["l","r"]) {
            const fitted = garage.driverHand(root,side);
            const normal = fitted.palm.clone().transformDirection(fitted.hand.matrixWorld);
            const towardBody = anchor.clone().sub(fitted.hand.getWorldPosition(new Vector3())).normalize();
            assert.ok(Math.abs(normal.dot(towardBody)) > .18,
              `${name} ${take.id} turns the palm plane toward the garment`);
          }
        }
      }
      assert.ok(largestStep < .07,`${name} ${take.id} hand step ${largestStep} m`);
      for (const [index,side] of ["l","r"].entries())
        assert.ok(root.getObjectByName("hand_"+side).getWorldPosition(new Vector3())
          .distanceTo(dressingRest.hands[index]) < .018,`${name} ${take.id} releases to rest`);
      mixer.stopAllAction();
      mixer.uncacheClip(clip);
    }
    const car=new Group(), world=new Group(), group=new Group();
    world.add(parent,car,group);
    const player=cockpit.prepareGarageCockpit(car,[],undefined,station)(root,group,true);
    assert.ok(player);
    try {
      for (const take of takes.COCKPIT_TAKES) for(let i=0;i<=120;i++) {
        player.sample(take.id,i/120);
        const check=i>0 && (take.id==="drive-handbrake" || take.id==="drive-drift");
        sample(take.id,world,check ? take.duration/120 : 0);
      }
    } finally { player.stop(); }
    assert.ok(fastest<2.7,`${name} elbow jumped at ${fastest} m/s`);
    assert.deepEqual(records.filter(r=>!seen.has(r.id)).map(r=>r.id),[]);
    t.diagnostic(`${name} · ${seen.size} motions · ${frames} frames · peak wrist ${peak.toFixed(1)} deg · peak brake/drift elbow ${fastest.toFixed(2)} m/s`);
  }
});
