import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement as h, Fragment } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import * as THREE from "three";
import { createServer } from "vite";
import seats from "../../avenlab-server/src/world/palmBenches.json" with { type:"json" };
import { palmStation } from "../src/world/palmStation.ts";

test("walk, travel and Palm bench transitions keep the camera clear of the local hero", async () => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, renderer;
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [{ name: "travel-without-character-assets", enforce: "pre",
        resolveId(id, importer) {
          if (id === "./HubCharacter" && importer?.endsWith("/HubAvatars.tsx")) return "\0empty-character";
        },
        load(id) { if (id === "\0empty-character") return "export const HubCharacter = () => null;"; },
      }],
    });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { HubCamera } = await load("game/hub/HubCamera.tsx");
    const { HubAvatar } = await load("game/hub/HubAvatars.tsx");
    const { receiveHubActors } = await load("game/hub/hubStore.ts");
    const controls = await load("game/hub/hubControls.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    network.setState({ connected: true, playerId: "me", room_id: 7, snapshot: { tick: 1, entities: [] } });
    const pose = (tick, feet, yaw, bench) => receiveHubActors({ world_id: 7, tick, actors: [
      { id: "me", feet, yaw, speed: 0, grounded: true, bench },
    ] }, 7);
    const packets = [], socket = { send: value => packets.push(JSON.parse(value)) };
    const send = now => { controls.sendHubMotion(socket, now, false); return packets.at(-1); };
    pose(1, [0, 0, 0], 0);
    const canvas = document.querySelector("canvas");
    extend(THREE);
    renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store, time = 1;
    await act(async () => { store = renderer.render(h(Fragment, null, h(HubCamera, { player: "me" }), h(HubAvatar, { id: "me" }))); });
    const frame = () => act(async () => store.getState().advance(time += .016, false));
    await frame();
    const { camera, scene } = store.getState(), avatar = scene.getObjectByName("hub-avatar-me");
    assert.equal(send(1000).yaw, 0);
    const drag = (type, clientX, buttons) => {
      const event = new window.MouseEvent(type, { clientX, clientY: 160, button: 0, buttons, bubbles: true });
      Object.defineProperties(event, {pointerId: {value: 5}, pointerType: {value: "mouse"}});
      canvas.dispatchEvent(event);
    };
    const followDistance = 3.05, eyeHeight = 2.26;
    const checkBehind = (yaw, label) => {
      const offset = camera.position.clone().sub(avatar.position);
      const direction = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      assert.ok(Math.abs(THREE.MathUtils.euclideanModulo(avatar.rotation.y - yaw + Math.PI,2*Math.PI) - Math.PI) < 1e-6, label + " · visible body");
      assert.ok(offset.distanceTo(direction.clone().multiplyScalar(-followDistance).setY(eyeHeight)) < 1e-6, label + " · eye");
      assert.ok(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().distanceTo(direction) < 1e-6, label + " · camera forward");
    };
    drag("pointermove", 300, 0);
    await frame();
    checkBehind(0, "hover does not steer");
    drag("pointerdown", 20, 1);
    assert.equal(document.documentElement.dataset.mouseSteering, "true");
    drag("pointermove", 770, 1);
    await frame();
    checkBehind(-3, "sharp turn between server snapshots");
    drag("pointerup", 770, 0);
    assert.equal(document.documentElement.dataset.mouseSteering, undefined);
    drag("pointermove", 140, 0);
    controls.setHubMove("keyboard", 0, 1);
    const forward = send(1050);
    assert.ok(Math.abs(forward.x - Math.sin(-3)) < 1e-6 && Math.abs(forward.z - Math.cos(-3)) < 1e-6);
    await frame();
    checkBehind(-3, "release keeps the W bearing");
    drag("pointerdown", 20, 1);
    ui.setState({ overlay: "phone" });
    assert.equal(document.documentElement.dataset.mouseSteering, undefined, "phone immediately releases capture");
    drag("pointermove", 550, 1);
    assert.equal(send(1100).yaw, undefined, "in-flight neutral packets cannot steer the relocated walker");
    const feet = [7800, 42, -1350], yaw = Math.PI / 2;
    pose(2, feet, yaw);
    ui.setState({ overlay: null });
    controls.setHubMove("keyboard", 0, 1);
    const motion = send(1150);
    assert.equal(motion.yaw, yaw, "input before the first rendered frame uses server facing");
    assert.equal(motion.x, 1);
    await frame();
    assert.deepEqual(avatar.position.toArray(), feet);
    assert.equal(avatar.rotation.y, yaw);
    checkBehind(yaw, "relocation restores the walking view");
    const relocatedX = camera.position.x;
    pose(3, [7800.5, 42, -1350], yaw);
    await frame();
    assert.ok(avatar.position.x > 7800 && avatar.position.x < 7800.5, "ordinary steps still interpolate");
    assert.ok(camera.position.x > relocatedX && camera.position.x < relocatedX + .5, "ordinary camera follow still interpolates");

    // Use the installed backrests as real occluders. The old low aim put
    // the eye only 12 cm from the target, inside both heroes' clothing.
    const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const station = palmStation().map(({geometry}) => new THREE.Mesh(geometry,material));
    scene.add(...station);
    controls.setHubMove("keyboard", 0, 0);
    let tick = 4;
    const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
    prefs.setState({ reducedMotion: true });
    for (const seat of seats) {
      pose(tick++,seat.feet,seat.yaw,seat.id);
      for (let i=0;i<16;i++) await frame();
      const direction = new THREE.Vector3(Math.sin(seat.yaw),0,Math.cos(seat.yaw));
      const chest = new THREE.Vector3(...seat.feet).addScaledVector(direction,-.78);
      chest.y += 1.04;
      const eye = camera.position.clone().sub(chest);
      assert.ok(eye.length()>2.8 && eye.dot(direction)>2, seat.id+" eye "+eye.toArray());
    }
    prefs.setState({ reducedMotion: false });
    const seat = seats.find(s => s.id==="palm-b02-1-1");
    for (const [sit,frames] of [[false,95],[true,34],[false,12],[true,80],[false,146]]) {
      pose(tick++,seat.feet,seat.yaw,sit ? seat.id : undefined);
      for (let i=0;i<frames;i++) {
        await frame();
        assert.ok(camera.position.distanceTo(avatar.position)>2, "camera stays outside the rider during reversal");
      }
    }
    checkBehind(seat.yaw,"standing restores the walking view");
    scene.remove(...station);
    station.forEach(mesh => mesh.geometry.dispose());
    material.dispose();
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [name, value] of previous) value ? Object.defineProperty(globalThis, name, value) : delete globalThis[name];
  }
});
