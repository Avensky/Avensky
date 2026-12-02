import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement, Fragment, StrictMode } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import * as THREE from "three";
import { createServer } from "vite";

test("actual transition cars exempt only the local active cabin from follow-camera obstruction", async () => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, renderer;
  const source = new THREE.Group();
  const sourceMaterials = [], sourceGeometry = [];
  const part = (name, at, size) => {
    const geometry = new THREE.BoxGeometry(...size), material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.position.fromArray(at); source.add(mesh);
    sourceMaterials.push(material); sourceGeometry.push(geometry); return mesh;
  };
  part("BODY", [0, .65, 0], [1.75, .65, 4.2]);
  for (const side of [-1, 1]) {
    const name = side > 0 ? "LEFT" : "RIGHT";
    part(`DOOR_${name}`, [side * .86, .65, 0], [.08, .7, 1.3]);
    part(`DOOR_${name}_6`, [side * .71, .68, 0], [.07, .36, .8]);
    part(side > 0 ? "LEFT_WINDOW" : "RIGHT_WINDOWS", [side * .69, 1.1, -.15], [.035, .27, 1.02]);
  }
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
      plugins: [{ name: "transition-camera-source", enforce: "pre",
        resolveId(id, importer) {
          if (id === "virtual:transition-camera-source" || id === "../../assets/useAssetGLTF" && importer?.endsWith("/HubTransitionVehicle.tsx")) return "\0transition-camera-source";
        },
        load(id) { if (id === "\0transition-camera-source") return `
          let scene;
          export const set = value => { scene = value; };
          export const useAssetGLTF = () => ({scene});
          useAssetGLTF.clear = () => {};
        `; },
      }],
    });
    const assets = await vite.ssrLoadModule("virtual:transition-camera-source"); assets.set(source);
    const { HubTransitionVehicle } = await vite.ssrLoadModule("/src/game/hub/HubTransitionVehicle.tsx");
    const { useHubTransitionStore: transitions } = await vite.ssrLoadModule("/src/game/hub/hubTransitionStore.ts");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { HubCameraObstruction } = await vite.ssrLoadModule("/src/game/hub/hubCameraObstruction.ts");
    const collider = { chassis_half_extents: [.89, .35, 2.12], chassis_offset: [0, 0, 0], wheel_radius: .34, wheel_count: 4, nominal_wheel_center_y: .34 };
    const entities = ["local", "remote"].map((id, index) => ({ id, kind: "vehicle", room_id: 7, vehicle_id: "camaro", collider,
      position: [index * 8, 0, 0], rotation: [0, 0, 0, 1], speed: 0, rpm: 0, gear: 1 }));
    network.setState({ connected: true, playerId: "local", room_id: 7, snapshot: { tick: 10, entities } });
    const descriptor = id => ({ id, kind: "exit", vehicle: "camaro", side: 1, start_tick: 10, duration_ticks: 348,
      position: [0, 0, 0], rotation: [0, 0, 0, 1], stance: [1.6, .025, -.65], yaw: -.59 });
    transitions.setState({ world: 7, tick: 10, transitions: { local: descriptor(1), remote: descriptor(2) } });
    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store, now = 1;
    await act(async () => { store = renderer.render(createElement(StrictMode, null, createElement(Fragment, null,
      ...entities.map(entity => createElement(HubTransitionVehicle, { key: entity.id, entity, model: "camaro", active: true }))))); });
    const tick = () => act(async () => { store.getState().advance(now += .016, false); store.getState().scene.updateMatrixWorld(true); });
    await tick();
    const scene = store.getState().scene;
    const local = scene.getObjectByName("hub-transition-car-local"), remote = scene.getObjectByName("hub-transition-car-remote");
    assert(local?.visible && remote?.visible, "both production transition components mounted their owned real-panel clones");
    assert.equal(local.userData.cameraIgnore, true); assert.equal(remote.userData.cameraIgnore, false);
    const cameraDistance = (x, z = 0) => {
      const target = new THREE.Vector3(x, .65, z), eye = new THREE.Vector3(x, .65, z - 5);
      new HubCameraObstruction().constrain(target, eye, scene.children, now * 1000);
      return eye.distanceTo(target);
    };
    assert.equal(cameraDistance(0), 5, "own active cabin cannot collapse the camera onto the seated head");
    assert(cameraDistance(8) < 2.1, "another player's active car still obstructs");

    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 4, .2), new THREE.MeshBasicMaterial());
    wall.position.set(0, .65, -3); scene.add(wall); scene.updateMatrixWorld(true);
    assert(cameraDistance(0) > 2.5 && cameraDistance(0) < 2.7, "the wall behind the exempt car remains an obstruction");
    scene.remove(wall); wall.geometry.dispose(); wall.material.dispose();

    await act(async () => network.setState({ playerId: "remote" })); await tick();
    assert.equal(local.userData.cameraIgnore, false); assert.equal(remote.userData.cameraIgnore, true);
    assert(cameraDistance(0) < 2.1, "ownership change does not leave an observer's car exempt");
    assert.equal(cameraDistance(8), 5);

    await act(async () => transitions.setState({ transitions: {} })); await tick();
    assert.equal(local.userData.cameraIgnore, false); assert.equal(remote.userData.cameraIgnore, false);
    const parked = source.clone(true); parked.name = "ordinary-parked-local-car"; scene.add(parked); scene.updateMatrixWorld(true);
    assert(cameraDistance(0) < 2.1, "ordinary parked vehicles retain normal obstruction after choreography ends");
    scene.remove(parked);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    sourceGeometry.forEach(value => value.dispose()); sourceMaterials.forEach(value => value.dispose());
    dom.window.close();
    for (const [name, value] of previous) value ? Object.defineProperty(globalThis, name, value) : delete globalThis[name];
  }
});
