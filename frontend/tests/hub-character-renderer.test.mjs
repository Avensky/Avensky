import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { act, createElement, Fragment, StrictMode } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("hub actors share loader sources but own their dressed skeleton, motion and cleanup", async t => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const { window } = dom;
  const reportedErrors = [];
  const globals = { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    reportError: error => reportedErrors.push(error),
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window) };
  const original = new Map();
  for (const [name, value] of Object.entries(globals)) {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  window.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, fillText() {} });
  const sources = [], ownedMaterials = [], disposedMaterials = [], disposedSources = [], disposedSkeletons = [];
  let vite, renderer, clearLocalHero;
  try {
    async function source(female) {
      const rig = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${female ? "female" : "male"}-rig.json`, "utf8"), "");
      const geometry = new THREE.BoxGeometry(.1, .1, .1), material = new THREE.MeshStandardMaterial({ color: "#5b526a" });
      material.name = "MAT_ClothUpper";
      geometry.addEventListener("dispose", () => disposedSources.push(geometry));
      material.addEventListener("dispose", () => disposedSources.push(material));
      const originalClone = material.clone;
      material.clone = function () {
        const copy = originalClone.call(this); ownedMaterials.push(copy);
        copy.addEventListener("dispose", () => disposedMaterials.push(copy));
        return copy;
      };
      const bones = [];
      rig.scene.traverse(object => { if (object.isBone) bones.push(object); });
      assert.ok(bones.length > 50, "the source fixture contains the real hero skeleton");
      const vertices = geometry.getAttribute("position").count;
      geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(vertices * 4), 4));
      geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(Array.from({ length: vertices * 4 }, (_, index) => index % 4 === 0 ? 1 : 0), 4));
      const skeleton = new THREE.Skeleton(bones);
      const sourceDispose = skeleton.dispose;
      skeleton.dispose = () => { disposedSources.push(skeleton); sourceDispose.call(skeleton); };
      const sample = new THREE.SkinnedMesh(geometry, material); sample.name = "hub-dye-sample";
      sample.userData.clothingPiece = female ? "corset" : "coat";
      rig.scene.add(sample); rig.scene.updateMatrixWorld(true); sample.bind(skeleton);
      const hairMap = new THREE.Texture(), hairGeometry = geometry.clone().translate(0, 1.65, 0);
      const hairMaterial = new THREE.MeshStandardMaterial({ map: hairMap, color: "#d8a45e" }); hairMaterial.name = "MAT_Hair";
      const hair = new THREE.Mesh(hairGeometry, hairMaterial); hair.name = "hub-hair-sample"; rig.scene.add(hair);
      sources.push({ rig, geometry, material, hairGeometry, hairMaterial, hairMap, skeleton });
      return rig;
    }
    const female = await source(true), male = await source(false);
    const originalHead = male.scene.getObjectByName("head").quaternion.clone();
    vite = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
      define: {
        __STAGING_ASSET_RELEASE__: "null", __FITTED_HAIR_IDS__: "[]", __CHARACTER_MODEL_FALLBACKS__: "{}",
        __VILLAGER_MODEL_URL__: JSON.stringify("/fixture/vesper.glb"), __VILLAGER_PORTRAIT_URL__: JSON.stringify("/fixture/vesper.glb"),
        __ROOK_MODEL_URL__: JSON.stringify("/fixture/rook.glb"), __ROOK_PORTRAIT_URL__: JSON.stringify("/fixture/rook.glb"),
      },
      plugins: [{ name: "hub-actor-source-fixture", enforce: "pre",
        resolveId(id, importer) {
          if (id === "virtual:hub-actor-assets" || (id === "../../assets/useAssetGLTF"
            && ["/HubCharacter.tsx", "/HubUriCharacter.tsx"].some(file => importer?.endsWith(file)))) return "\0hub-actor-assets";
        },
        load(id) { if (id === "\0hub-actor-assets") return `
          const entries = new Map(); export const reads = [], clears = [];
          export const set = (url, value) => { const old = entries.get(url); entries.set(url, { value }); old?.resolve?.(); };
          export const hold = url => { let resolve; const promise = new Promise(done => { resolve = done; }); entries.set(url, { promise, resolve }); };
          export const fail = url => { entries.set(url, { error: new Error("Fixture asset unavailable") }); };
          export const useAssetGLTF = url => {
            reads.push(url); const entry = entries.get(url);
            if (!entry) throw new Error("Unregistered fixture " + url);
            if (entry.promise) throw entry.promise;
            if (entry.error) throw entry.error;
            return entry.value;
          };
          useAssetGLTF.clear = url => { clears.push(url); if (entries.get(url)?.error) entries.delete(url); };
        `; },
      }],
    });
    const assets = await vite.ssrLoadModule("virtual:hub-actor-assets");
    assets.set("/fixture/vesper.glb", female); assets.set("/fixture/rook.glb", male);
    const { HubAvatar } = await vite.ssrLoadModule("/src/game/hub/HubAvatars.tsx");
    const { HubNpc } = await vite.ssrLoadModule("/src/game/hub/HubNpc.tsx");
    const { useHubStore } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const { useNetworkStore } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { useSocialStore } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
    const { clearPreparedLocalHero } = await vite.ssrLoadModule("/src/game/characters/usePreparedHero.ts");
    clearLocalHero = clearPreparedLocalHero;
    const localChoice = { id: "mara-vega", outfit: "shop-crew" };
    useNetworkStore.setState({ playerId: "local" });
    useSocialStore.setState({ view: null, cachedCosmetics: { character: localChoice } });
    useHubStore.setState({ actors: {
      local: { id: "local", feet: [2, 3, 4], yaw: .7, speed: 2.45, grounded: true },
      remote: { id: "remote", feet: [-2, 0, 0], yaw: 0, speed: 0, grounded: true },
    }, characters: {} });
    const uri = { body: "male", skin: "#bd8d72", hair: "#302522", hairStyle: "short", headwear: "none", headwearColor: "#193e39", top: "#31564e", bottom: "#27313c" };
    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 812, height: 375, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store, now = 1000;
    t.mock.method(performance, "now", () => now);
    const render = children => act(async () => { store = renderer.render(createElement(StrictMode, null, children)); });
    const ticks = async (count = 1) => act(async () => {
      for (let index = 0; index < count; ++index) store.getState().advance((now += 16) / 1000, false);
      store.getState().scene.updateMatrixWorld(true);
    });
    const avatar = id => store.getState().scene.getObjectByName(`hub-avatar-${id}`);
    const hero = id => avatar(id)?.children.find(child => child.userData.hubActorId === id);
    const children = () => createElement(Fragment, null,
      createElement(HubAvatar, { id: "local", key: "local" }),
      createElement(HubAvatar, { id: "remote", key: "remote" }),
      createElement(HubNpc, { id: "uri", name: "Uri", role: "Avensky Tech", position: [0, 0, 0], yaw: 90, appearance: uri, key: "uri" }));
    await render(children()); await ticks(8);

    await t.test("full local identity stays local while authored NPCs and legacy peers use their own rigs", async () => {
      assert.equal(hero("local").name, "garage-villager-female");
      assert.equal(hero("remote").name, "garage-villager-male", "the remote actor cannot borrow the local saved Vesper");
      assert.equal(hero("uri").name, "garage-villager-male");
      assert.notEqual(hero("uri"), hero("remote"));
      assert.notEqual(hero("uri").getObjectByName("head"), hero("remote").getObjectByName("head"));
      for (const id of ["local", "remote", "uri"]) {
        const skeleton = hero(id).getObjectByName("hub-dye-sample").skeleton;
        assert.ok(!sources.some(source => source.skeleton === skeleton), "each hero owns its skeleton instead of the loader's bind skeleton");
        const dispose = skeleton.dispose;
        skeleton.dispose = () => { disposedSkeletons.push(skeleton); dispose.call(skeleton); };
      }
      assert.equal(hero("uri").getObjectByName("hub-dye-sample").material.color.getHexString(), "31564e");
      const shader = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <map_fragment>" };
      hero("uri").getObjectByName("hub-hair-sample").material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.avenskyHairOriginal.value, 0, "an authored raw hair color must disable the original atlas tint");
      for (const name of ["avenskyHairBase", "avenskyHairRoots", "avenskyHairHighlights", "avenskyHairTips"]) {
        assert.equal(shader.uniforms[name].value.getHexString(), "302522", "the real hero shader receives Uri's authored dark hair");
      }
      assert.deepEqual(shader.uniforms.avenskyHairMix.value.toArray(), [0, 0]);
      assert.deepEqual(avatar("local").position.toArray(), [2, 3, 4]);
      assert.ok(Math.abs(avatar("local").rotation.y - .7) < 1e-8);
      assert.ok(Math.abs(avatar("uri").rotation.y - Math.PI / 2) < 1e-8);
      assert.equal(ownedMaterials.length, 3, "StrictMode effect replay does not clone twice");
      assert.deepEqual(disposedMaterials, []);
    });

    await t.test("both dressed rigs sit and stand on all three Palm forecourt designs", async () => {
      const seats = JSON.parse(await readFile("../avenlab-server/src/world/palmBenches.json", "utf8"));
      const base = useHubStore.getState().actors;
      const ids = ["local", "remote"], initial = ids.map(id => hero(id));
      const at = id => avatar(id).worldToLocal(hero(id).getObjectByName("pelvis").getWorldPosition(new THREE.Vector3()));
      for (const design of ["park", "b01", "b02"]) {
        const pair = seats.filter(s => s.id.startsWith("palm-" + design + "-1-"));
        assert.ok(pair.length >= 2);
        const assigned = [pair[0], pair.at(-1)];
        for (const sitting of [true, false]) {
          const actors = Object.fromEntries(ids.map((id,i) => {
            const seat = assigned[i];
            return [id, { ...base[id], feet:seat.feet, grounded:true, speed:0, yaw:seat.yaw,
              bench:sitting ? seat.id : undefined }];
          }));
          await act(async () => useHubStore.setState({ actors }));
          await ticks(95);
          for (const [i,id] of ids.entries()) {
            assert.equal(hero(id),initial[i]);
            const hips = at(id);
            if (sitting) assert.ok(hips.distanceTo(new THREE.Vector3(0,assigned[i].height+.10,-.795)) < .005,
              id + " on " + design + " at " + hips.toArray());
            else assert.ok(hips.y > .78 && Math.abs(hips.z) < .18, id + " stands at " + hips.toArray());
          }
        }
      }
      await act(async () => useHubStore.setState({ actors:base }));
      await ticks(5);
    });

    await t.test("motion updates and dye-only authoritative identity updates retain each actor's rig", async () => {
      const first = hero("local"), remote = hero("remote"), uriRig = hero("uri");
      for (let tick = 0; tick < 10; ++tick) await act(async () => {
        const previous = useHubStore.getState().actors;
        useHubStore.setState({ actors: { ...previous, local: { ...previous.local, feet: [6, 3, 4], yaw: -3.05, speed: 5.1 } } });
      });
      await ticks(40);
      assert.equal(hero("local"), first);
      assert.ok(avatar("local").position.distanceTo(new THREE.Vector3(6, 3, 4)) < .001);
      await act(async () => useHubStore.setState({ characters: { local: {
        ...localChoice, appearance: { hair: "natural", hair_color: "original", skin: "original", headwear: "hat", color: "#334455" },
      } } }));
      assert.equal(hero("local"), first, "dyes change owned materials without rebuilding a skeleton");
      assert.equal(hero("remote"), remote); assert.equal(hero("uri"), uriRig);
      assert.equal(ownedMaterials.length, 3);
      assert.deepEqual(male.scene.getObjectByName("head").quaternion.toArray(), originalHead.toArray(), "animation never touches the loader's cached skeleton");
      assert.equal(sources[0].material.color.getHexString(), "5b526a");
    });

    await t.test("unmount releases remote/NPC resources and retains one selected local hero for the next presenter", async () => {
      const retained = hero("local"), remote = hero("remote"), npc = hero("uri");
      await render(null);
      assert.equal(disposedMaterials.length, 2);
      assert.equal(new Set(disposedMaterials).size, 2);
      assert.equal(disposedSkeletons.length, 2);
      assert.equal(new Set(disposedSkeletons).size, 2, "remote and NPC skeletons release once; the local lease stays cached");
      assert.equal(retained.parent, null, "the retained local model is detached from its old scene");
      assert.deepEqual(disposedSources, []);
      await render(children()); await ticks();
      assert.ok(hero("local") && hero("remote") && hero("uri"));
      assert.equal(hero("local"), retained, "a returning local presenter reuses the identical dressed skeleton");
      assert.notEqual(hero("remote"), remote); assert.notEqual(hero("uri"), npc);
      assert.equal(ownedMaterials.length, 5, "only the two remote/NPC renderers prepare new owned materials");
      await render(null);
      assert.equal(disposedMaterials.length, 4);
      assert.deepEqual(disposedSources, []);
    });

    await t.test("suspending and failing one actor cannot replace another actor or retry forever", async () => {
      assets.hold("/fixture/rook.glb");
      await render(createElement(Fragment, null, createElement(HubAvatar, { id: "local" }), createElement(HubAvatar, { id: "remote" })));
      assert.ok(hero("local"));
      assert.equal(hero("remote"), undefined);
      assert.ok(store.getState().scene.getObjectByName("hub-character-loading-remote"));
      const madeWhilePending = ownedMaterials.length;
      await ticks(20);
      assert.equal(ownedMaterials.length, madeWhilePending, "a suspended asset allocates no actor resources");
      await act(async () => assets.set("/fixture/rook.glb", male));
      assert.ok(hero("remote"));
      await render(null);
      assets.fail("/fixture/rook.glb");
      await render(createElement(Fragment, null, createElement(HubAvatar, { id: "local" }), createElement(HubAvatar, { id: "remote" })));
      assert.ok(hero("local"), "an unavailable peer's hero does not blank the world");
      assert.ok(store.getState().scene.getObjectByName("hub-character-unavailable-remote"));
      const attempts = assets.reads.length;
      await ticks(30);
      assert.equal(assets.reads.length, attempts, "settled failure makes no automatic retry loop");
      assert.ok(assets.clears.includes("/fixture/rook.glb"), "the rejected cached promise is cleared for a later entry");
      assert.ok(reportedErrors.some(error => error.message === "Fixture asset unavailable"), "the local boundary caught the controlled loader failure");
      await render(null); assets.set("/fixture/rook.glb", male);
      await render(createElement(HubAvatar, { id: "remote" }));
      assert.ok(hero("remote"), "re-entering after the asset recovers can show the hero");
      await render(null);
      clearLocalHero();
      assert.equal(disposedMaterials.length, ownedMaterials.length);
      assert.equal(new Set(disposedMaterials).size, ownedMaterials.length);
      assert.deepEqual(disposedSources, []);
    });

    await t.test("the mounted character renderer grips a paddle, changes roles with crew count, and restores both rigs on exit", async () => {
      const { HubCharacter } = await vite.ssrLoadModule("/src/game/hub/HubCharacter.tsx");
      const { hubCharacterChoice, hubCharacterLook } = await vite.ssrLoadModule("/src/game/hub/hubCharacterLook.ts");
      const readActor = () => undefined;
      let occupants = 1, stroke = [.18, 1, .8], guestStroke = stroke;
      const seats = ["operator", "guest"].map((id, index) => {
        const paddle = new THREE.Group();
        paddle.visible = false;
        const playback = { paddle, seat: index ? "bow" : "operator", occupants: () => occupants, stroke: () => index ? guestStroke : stroke };
        const look = hubCharacterLook(index ? hubCharacterChoice() : localChoice);
        return { id, paddle, element: createElement("group", { key: id, name: "seat-" + id,
          position: [1, 2, index], rotation: [.1, .75, -.12] },
        createElement("primitive", { object: paddle }), createElement(HubCharacter, { actorId: id, look, readActor, kayak: playback })) };
      });
      const boat = () => createElement(Fragment, null, ...seats.map(seat => seat.element));
      const rigAt = id => store.getState().scene.getObjectByName("seat-" + id)?.children.find(child => child.userData.hubActorId === id);
      const assertGrips = ({id, paddle}) => {
        const root = rigAt(id), seat = root.parent;
        const shaft = new THREE.Vector3(1, 0, 0).applyQuaternion(paddle.quaternion);
        const grips = [-1, 1].map(sign => paddle.position.clone().addScaledVector(shaft, sign * .235));
        const misses = ["l", "r"].map(side => {
          const hand = root.getObjectByName("hand_" + side).getWorldPosition(new THREE.Vector3());
          const middle = root.getObjectByName("middle_01_" + side).getWorldPosition(new THREE.Vector3());
          const palm = seat.worldToLocal(hand.lerp(middle, .72));
          return grips.map(grip => grip.distanceTo(palm));
        });
        assert.ok((misses[0][0] < .025 && misses[1][1] < .025) || (misses[0][1] < .025 && misses[1][0] < .025),
          id + " has a hand on each grip");
        assert.ok(seat.worldToLocal(root.getObjectByName("pelvis").getWorldPosition(new THREE.Vector3()))
          .distanceTo(new THREE.Vector3(0, .09, 0)) < .001);
      };
      await render(boat());
      const rests = seats.map(({id}) => {
        const rig = rigAt(id), rotations = new Map();
        rig.traverse(joint => { if (joint.isBone) rotations.set(joint, joint.quaternion.clone()); });
        return { rig, position: rig.position.clone(), rotations };
      });
      await ticks(3);
      assert.equal(rigAt("guest").visible, false, "a vacant bow seat has no paddler");
      assert.equal(seats[1].paddle.visible, false);
      assert.ok(seats[0].paddle.visible); assertGrips(seats[0]);
      const solo = seats[0].paddle.quaternion.clone();
      occupants = 2; await ticks(3);
      assert.ok(solo.angleTo(seats[0].paddle.quaternion) > .01, "the operator changes from solo to stern stroke");
      assert.ok(seats[0].paddle.quaternion.angleTo(seats[1].paddle.quaternion) > .04, "bow and stern use different sweeps");
      for (const effort of [1, -1, 0]) {
        for (const phase of [.05, .18, .41, .55, .68, .94]) {
          guestStroke = stroke = [phase, effort, .8]; await ticks();
          seats.forEach(assertGrips);
        }
      }
      stroke = [.05, 1, 0]; guestStroke = [.3, 0, 0]; await ticks();
      const forward = seats[0].paddle.quaternion.clone(), idle = seats[1].paddle.quaternion.clone();
      stroke = [.05, -1, 0]; await ticks();
      assert.ok(forward.angleTo(seats[0].paddle.quaternion) > .25, "backstroke reverses the sweep");
      assert.ok(idle.angleTo(seats[1].paddle.quaternion) < 1e-6, "an idle bow paddler keeps its independent pose");
      occupants = 1; stroke = [.18, 1, .8]; await ticks();
      assert.ok(solo.angleTo(seats[0].paddle.quaternion) < 1e-6, "the remaining operator resumes solo playback");
      assert.equal(seats[1].paddle.visible, false);
      stroke = undefined; await ticks();
      assert.equal(rigAt("operator").visible, false);
      assert.equal(seats[0].paddle.visible, false);
      await render(null);
      for (const { rig, position, rotations } of rests) {
        assert.ok(rig.position.equals(position));
        for (const [joint, rotation] of rotations) assert.ok(joint.quaternion.equals(rotation), joint.name);
      }
      for (const {paddle} of seats) {
        assert.deepEqual(paddle.position.toArray(), [0, 0, 0]);
        assert.ok(paddle.quaternion.equals(new THREE.Quaternion()));
      }
    });
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    clearLocalHero?.();
    await vite?.close();
    for (const { geometry, material, hairGeometry, hairMaterial, hairMap, skeleton } of sources) {
      geometry.dispose(); material.dispose(); hairGeometry.dispose(); hairMaterial.dispose(); hairMap.dispose(); skeleton.dispose();
    }
    dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
