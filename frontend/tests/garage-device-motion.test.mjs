import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AnimationMixer, LoopOnce, Quaternion, Vector3 } from "three";
import { createServer } from "vite";
import { createRoot, extend } from "@react-three/fiber";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import * as THREE from "three";

test("device raises, holds without continuous frames, coalesces taps and stows", async t => {
  const vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/game/" + path);
  const { DEVICE_RAISE, DEVICE_TAP_END, DEVICE_END, startDeviceMotion, stepDeviceMotion, GARAGE_DEVICE_EMOTE } = await load("characters/garageDeviceMotion.ts");
  const { beginGarageDevice, presentGarageDevice, endGarageDevice, finishGarageDeviceReturn, updateGarageDeviceActivity, useGarageDeviceSession } = await load("preview/garageDeviceSession.ts");
  const advance = (motion, mode, activity, count = 80) => {
    let awake = true;
    for (let i = 0; i < count; i++) awake = stepDeviceMotion(motion, mode, activity, 1 / 60, false);
    return awake;
  };
  const driver = startDeviceMotion("hold", "brz");
  assert.equal(driver.time, 0);
  assert.equal(advance(driver, "hold", "brz"), false);
  assert.equal(driver.time, DEVICE_RAISE);
  stepDeviceMotion(driver, "hold", "supra", .016, false);
  assert.ok(driver.tapping && driver.time > DEVICE_RAISE);
  stepDeviceMotion(driver, "hold", "ambulance", .016, false);
  assert.ok(driver.pending);
  stepDeviceMotion(driver, "hold", "trophy", .016, false);
  assert.ok(driver.pending);
  assert.equal(advance(driver, "hold", "trophy"), false);
  assert.equal(driver.time, DEVICE_RAISE);
  const stow = startDeviceMotion("stow");
  assert.equal(stow.time, DEVICE_TAP_END);
  assert.equal(advance(stow, "stow", ""), false);
  assert.equal(stow.time, DEVICE_END);
  const intro = startDeviceMotion("intro");
  assert.equal(advance(intro, "intro", "", 160), false);
  assert.equal(intro.time, DEVICE_END);
  assert.equal(stepDeviceMotion(driver, "hold", "brz", 99, true), false);
  assert.equal(driver.time, DEVICE_RAISE);
  assert.equal(stepDeviceMotion(startDeviceMotion("intro"), "intro", "", 0, true), false);

  const first = {}, second = {};
  beginGarageDevice("owner-a", first);
  endGarageDevice(first, true);
  assert.equal(useGarageDeviceSession.getState().returning, null, "a cancelled or unloaded device doesn't materialize on Back");
  beginGarageDevice("owner-a", first);
  presentGarageDevice(first);
  updateGarageDeviceActivity(first, "ambulance");
  assert.equal(useGarageDeviceSession.getState().active.activity, "ambulance");
  endGarageDevice(first, true);
  assert.equal(useGarageDeviceSession.getState().returning, "owner-a");
  finishGarageDeviceReturn("owner-b");
  assert.equal(useGarageDeviceSession.getState().returning, "owner-a");
  beginGarageDevice("owner-b", second);
  endGarageDevice(first, true);
  presentGarageDevice(second);
  endGarageDevice(second, false);
  assert.deepEqual(useGarageDeviceSession.getState(), { active: null, returning: null });

  const { buildEmoteClips } = await load("characters/garageEmotes.ts");
  const { createEmoteProp } = await load("characters/emoteProps.ts");
  for (const gender of ["female", "male"]) await t.test(gender + " rig actually samples phone grip, tap and put-away", async () => {
    const { scene: rig } = await new GLTFLoader().parseAsync(await readFile("tests/fixtures/villager-" + gender + "-rig.json", "utf8"), "");
    rig.updateMatrixWorld(true);
    const phone = createEmoteProp("phone");
    rig.add(phone.root);
    const mixer = new AnimationMixer(rig);
    const [clip] = buildEmoteClips(rig, [GARAGE_DEVICE_EMOTE], new Map([["phone", phone]]));
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.paused = true;
    function sample(time) { action.time = time; mixer.update(0); rig.updateMatrixWorld(true); }
    const wrist = rig.getObjectByName("hand_l"), right = rig.getObjectByName("hand_r");
    assert.ok(wrist && right);
    sample(0);
    const rest = wrist.getWorldQuaternion(new Quaternion());
    assert.equal(phone.root.scale.x, 0);
    sample(DEVICE_RAISE);
    assert.equal(phone.root.visible, true);
    assert.ok(Math.abs(phone.root.scale.x - 1) < 1e-6);
    assert.ok(wrist.getWorldQuaternion(new Quaternion()).angleTo(rest) > .05);
    const phoneHold = phone.root.getWorldPosition(new Vector3());
    const tapStart = right.getWorldPosition(new Vector3());
    sample(.88);
    assert.ok(right.getWorldPosition(new Vector3()).distanceTo(tapStart) > .005);
    sample(DEVICE_TAP_END);
    assert.ok(phone.root.getWorldPosition(new Vector3()).distanceTo(phoneHold) < .0001);
    sample(DEVICE_END);
    assert.equal(phone.root.visible, false);
    assert.ok(phone.root.scale.x < .0001);
    mixer.stopAllAction(); mixer.uncacheRoot(rig); phone.dispose();
    assert.equal(rig.getObjectByName("emote-prop-phone"), undefined);
  });
});

test("production device player reuses the prop, presents once and releases after stow", async () => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost", pretendToBeVisual: true });
  const globals = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true };
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  let vite, renderer;
  try {
    vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
    const { GarageDevicePerformance } = await vite.ssrLoadModule("/src/game/characters/GarageDevicePerformance.tsx");
    const { scene: rig } = await new GLTFLoader().parseAsync(await readFile("tests/fixtures/villager-female-rig.json", "utf8"), "");
    extend(THREE);
    const canvas = document.querySelector("canvas");
    renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 390, height: 844, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {} } });
    let store, presented = 0, done = 0, now = 0;
    const onPresented = () => presented++;
    const onDone = () => done++;
    const render = cue => act(async () => { store = renderer.render(h(GarageDevicePerformance, { root: rig, cue })); });
    const advance = count => act(async () => {
      for (let i = 0; i < count; i++) store.getState().advance(now += 1 / 60, false);
    });
    await render({ mode: "hold", activity: "brz", onPresented });
    await advance(60);
    const phone = rig.getObjectByName("emote-prop-phone");
    assert.ok(phone?.visible && phone.scale.x > .99);
    assert.equal(presented, 1);
    await render({ mode: "hold", activity: "supra", onPresented });
    await advance(60);
    assert.equal(rig.getObjectByName("emote-prop-phone"), phone, "a selection uses the already bound phone");
    assert.equal(presented, 1);
    await render({ mode: "stow", onDone });
    await advance(60);
    assert.equal(done, 1);
    assert.equal(rig.getObjectByName("emote-prop-phone").visible, false);
    await act(async () => renderer.render(null));
    assert.equal(rig.getObjectByName("emote-prop-phone"), undefined);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
