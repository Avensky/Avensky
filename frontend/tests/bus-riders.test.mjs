import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { busDriverSpot, busSpot, standingSpots, practiceSeats } from "../src/vehicles/bus/busLayout.ts";
import { busStride } from "../src/vehicles/bus/busMotion.ts";

test("Palm passengers never claim a playable seat, the aisle, or a doorway", () => {
  for (const count of [0, 4, 7, 5, 6, 0]) assert.equal(practiceSeats(count).length, count);
  assert.equal(practiceSeats(-1).length, 0);
  assert.equal(practiceSeats(30).length, 7);
  const reserved = standingSpots.map((_, i) => busSpot(i, false));
  const placed = [...reserved, ...standingSpots, ...practiceSeats(7)];
  assert.equal(placed.length, 19);
  for (const [i, spot] of placed.entries()) {
    const [x, y, z] = spot.position;
    assert.equal(y, spot.standing ? .344 : .796);
    assert.ok(spot.eye[1] > 1.216 && spot.eye[1] < 2.215, "eyes visible in the large side pane");
    assert.ok(x > -.188 || z > -.2, "rear door clear");
    for (const other of placed.slice(i + 1)) {
      assert.ok(Math.hypot(x - other.position[0], z - other.position[2]) > .475, "distinct floor space");
    }
  }
  for (const spot of standingSpots) {
    const grip = new Vector3(...spot.position).add(new Vector3(...spot.right));
    assert.ok(Math.abs(grip.x + .365) < .001 && grip.y < 2.186 && grip.z > -.468 && grip.z < 2.548);
  }
  for (const index of standingSpots.keys()) {
    const seat = busSpot(index, false);
    for (const other of practiceSeats(7)) {
      const [x,,z] = other.position;
      if (index === 0 || index === 3) assert.ok(z !== seat.position[2] || x > .4, "window passenger has room to stand");
      for (let tick = 0; tick <= 108; tick++) {
        const path = busStride(seat, standingSpots[index], tick / 108);
        assert.ok(Math.hypot(path.x - x, path.z - z) > .475, "practice passengers leave the path clear");
      }
    }
  }
});

test("garage and practice passengers request full hero variants and leave no people when assets are missing", async t => {
  const dom = new JSDOM("", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  let vite, root;
  t.after(async () => {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, value] of previous) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  });
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom",
    logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    define: { __VILLAGER_MODEL_URL__: "null", __VILLAGER_PORTRAIT_URL__: "null", __ROOK_MODEL_URL__: "null",
      __ROOK_PORTRAIT_URL__: "null" },
    plugins: [{ name: "observe-cabin", enforce: "pre", resolveId(id, from) {
      if (id === "virtual:passengers" || (id.endsWith("/HubCharacter") && from?.endsWith("/BusCabin.tsx")))
        return "\0passengers";
      if (id.endsWith("/useAssetGLTF") && from?.endsWith("/HubCharacter.tsx")) return "\0missing-hero";
    }, load(id) {
      if (id === "\0missing-hero") return "export const useAssetGLTF=()=>({scene:null});useAssetGLTF.clear=()=>{}";
      if (id === "\0passengers") return `
        import { createElement } from "react";
        import { HubCharacter as Actual } from "/src/game/hub/HubCharacter.tsx";
        export const requests = new Map();
        export function HubCharacter(props) {
          requests.set(props.actorId, props);
          return createElement(Actual,props);
        }
      `;
    } }],
  });
  const { requests } = await vite.ssrLoadModule("virtual:passengers");
  const { BusCabin } = await vite.ssrLoadModule("/src/vehicles/bus/BusCabin.tsx");
  const { heroVariant } = await vite.ssrLoadModule("/src/game/characters/heroVariants.ts");
  extend(THREE);
  root = createRoot(new EventTarget());
  await root.configure({ frameloop: "never", size: { width: 640, height: 360, top: 0, left: 0 },
    gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
  let store;
  await act(async () => { store = root.render(createElement(BusCabin, { preview: true })); });
  const { scene, advance, camera } = store.getState();
  const cast = [...requests.values()];
  assert.equal(cast.length, 5);
  assert.equal(cast.filter(p => p.bus.standing).length, 1);
  assert.deepEqual(cast[0].bus.position, busDriverSpot.position);
  assert.deepEqual(new Set(cast.map(p => p.look.character.id)), new Set(["jules-okafor", "mara-vega"]));
  assert.equal(new Set(cast.map(p => JSON.stringify(p.look.appearance))).size, 5);
  cast.forEach((p, i) => {
    assert.equal(p.heroOnly, true);
    assert.equal(p.garageSubject, true);
    assert.equal(p.look, heroVariant(i));
    assert.ok(!p.allowLocalAssetFiles);
  });
  const handles = scene.getObjectByName("city-bus-handholds");
  assert.equal(handles.count, standingSpots.length * 4);
  const standing = cast.find(p => p.bus.standing);
  for (const previewStanding of [false, true]) {
    await act(async () => { root.render(createElement(BusCabin, { preview: true, previewStanding })); });
    const same = requests.get(standing.actorId);
    assert.equal(same.look, standing.look, "one hero keeps the same appearance");
    assert.deepEqual(same.bus.position, busSpot(0, previewStanding).position);
    const occupied = new Set([...requests.values()].map(p => p.bus.position.join(",")));
    assert.equal(occupied.size, 5, "the review rider never lands on another passenger");
  }
  let disposed = 0;
  for (const item of [handles.geometry, handles.material]) item.addEventListener("dispose", () => disposed++);
  requests.clear();
  await act(async () => { root.render(createElement(BusCabin, { count: 7 })); });
  assert.equal(requests.size, 7);
  for (const p of requests.values()) assert.equal(p.garageSubject, false);
  scene.traverse(part => { if (part.isMesh) assert.equal(part, handles); });
  camera.position.z = 70;
  await act(async () => advance(1, false));
  assert.equal(scene.getObjectByName("city-bus-guest"), undefined);
  await act(async () => { root.render(null); });
  assert.equal(disposed, 2);
});

test("both leased hero rigs stay on the moving deck, grip the rail or wheel and reset between postures", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { prepareBusHero } = await server.ssrLoadModule("/src/vehicles/bus/busHero.ts");
    const layout = await server.ssrLoadModule("/src/vehicles/bus/busLayout.ts");
    const hull = new Group(), spotRoot = new Group();
    hull.add(spotRoot);
    for (const sex of ["female", "male"]) {
      const data = await readFile("tests/fixtures/villager-" + sex + "-rig.json", "utf8");
      const { scene: hero } = await new GLTFLoader().parseAsync(data, "");
      const initial = hero.position.clone(), rest = new Map();
      hero.traverse(joint => rest.set(joint, joint.quaternion.clone()));
      spotRoot.add(hero);
      const at = name => spotRoot.worldToLocal(hero.getObjectByName(name).getWorldPosition(new Vector3()));
      const poses = layout.standingSpots.flatMap((standing, i) => [layout.busSpot(i, false), standing]);
      for (const scale of [1, .64]) for (const spot of [...poses, layout.busDriverSpot]) {
        hull.scale.setScalar(scale);
        spotRoot.position.fromArray(spot.position);
        const ankle = at("foot_l").y;
        const rig = prepareBusHero(hero, spot);
        assert.ok(rig);
        for (let frame = 0; frame < 6; frame++) {
          hull.position.set(1200 + 5 * frame, 10 + frame, -250 - 3 * frame);
          hull.rotation.set(.03 * frame, .7 * frame, -.07 * frame);
          const hip = at("pelvis");
          if (spot.standing) assert.ok(hip.y > .90 && hip.y < 1);
          else assert.ok(Math.abs(hip.y - .10) < .001);
          assert.ok(Math.abs(spot.position[1] + at("head").y + .064 - spot.eye[1]) < .1);
          for (const side of ["l", "r"]) {
            const palm = at("hand_" + side).lerp(at("middle_01_" + side), .72);
            const grip = new Vector3(...(side === "l" ? spot.left : spot.right));
            assert.ok(grip.distanceTo(palm) < .002, sex + " palm missed by " + grip.distanceTo(palm));
            const sole = at("foot_" + side).y - ankle + spot.position[1];
            assert.ok(Math.abs(sole - spot.floor) < .009, "feet on the floor");
            const knee = at("calf_" + side);
            assert.ok(spot.standing ? knee.y > .45 : knee.z > .36, "distinct leg pose");
          }
        }
        rig.stop();
        assert.ok(hero.position.equals(initial));
        for (const [joint, q] of rest) assert.ok(joint.quaternion.equals(q), "restore " + joint.name);
      }
      spotRoot.remove(hero);
    }
  } finally { await server.close(); }
});
