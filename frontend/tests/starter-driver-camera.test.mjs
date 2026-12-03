import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { starterDriverCameraPreset, starterDriverModel, translateSourceCamera } from "../src/utils/starterDriverCamera.ts";

const near = (actual, expected) => actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${actual} != ${expected}`));
test("starter Driver defaults use the authored side/eye and all existing starter aliases", () => {
  for (const vehicle of ["brz", " Subaru_BRZ ", "frs", "fr-s", "scion-frs", "SCION_FR-S", "gt86", "toyota-gt86"]) {
    assert.equal(starterDriverModel(vehicle), "brz");
    const preset = starterDriverCameraPreset("FIRST_PERSON", vehicle);
    near(preset.offset, [.03, .98, -.10]); near(preset.targetOffset, [.03, .98 - Math.tan(8 * Math.PI / 180) * 20.10, 20]);
  }
  for (const vehicle of ["ae86", " Toyota_AE86 "]) {
    assert.equal(starterDriverModel(vehicle), "ae86");
    const preset = starterDriverCameraPreset("FIRST_PERSON", vehicle);
    near(preset.offset, [-.397, 1.05, .08]); near(preset.targetOffset, [-.397, 1.01, 20]);
  }
});

test("saved body-local profiles and other vehicle/views bypass the authored starter default", () => {
  assert.equal(starterDriverCameraPreset("FIRST_PERSON", "brz", true), undefined);
  assert.equal(starterDriverCameraPreset("FIRST_PERSON", "toyota-ae86", true), undefined);
  for (const mode of ["DEFAULT", "BIRDS_EYE", "GALLERY"]) assert.equal(starterDriverCameraPreset(mode, "brz"), undefined);
  for (const vehicle of ["camaro", "mini", "tank", "hawaii-rescue", "unknown", null])
    assert.equal(starterDriverCameraPreset("FIRST_PERSON", vehicle), undefined);
});

test("default cockpit framing keeps the physical steering center left and reachable in both phone orientations", () => {
  for (const [width, height] of [[390, 844], [844, 390], [1280, 720], [568, 320]]) {
    const preset = starterDriverCameraPreset("FIRST_PERSON", "brz", false, { aspect: width / height, fov: 75 });
    const camera = new PerspectiveCamera(75, width / height, .05, 100);
    camera.position.fromArray(preset.offset); camera.lookAt(new Vector3(...preset.targetOffset));
    camera.updateWorldMatrix(true, false);
    const wheel = new Vector3(.36, .686, .252).project(camera);
    const screenX = (wheel.x + 1) / 2, screenY = (1 - wheel.y) / 2;
    assert.ok(screenX >= .12 && screenX <= .31, `wheel should stay within left thumb reach at ${width}x${height}: ${screenX}`);
    assert.ok(screenY >= .7 && screenY < 1, `wheel center must remain onscreen: ${screenY}`);
    assert.ok(wheel.z > -1 && wheel.z < 1);
    if (width > height) {
      const upperConsole = new Vector3(.001, .794, .379).project(camera);
      assert.ok(Math.abs(upperConsole.x) < .15, "flush center gauges stay near the screen center");
      assert.ok(upperConsole.y > -1 && upperConsole.y < .2, "upper console remains below the road");
    }
  }
});

test("source conversion translates both points using caller-owned tuples", () => {
  const preset = starterDriverCameraPreset("FIRST_PERSON", "brz"), outPosition = [0, 0, 0], outTarget = [0, 0, 0];
  const position = [...preset.offset], target = [...preset.targetOffset];
  for (let frame = 0; frame < 200; frame++) translateSourceCamera(preset.offset, preset.targetOffset,
    { x: .12, y: -.855, z: -.04 }, outPosition, outTarget);
  near(outPosition, [.15, .125, -.14]); near(outTarget, [.15, .98 - Math.tan(8 * Math.PI / 180) * 20.10 - .855, 19.96]);
  assert.deepEqual(preset.offset, position); assert.deepEqual(preset.targetOffset, target);
});

test("production PlayerCameraControls applies current visual alignment before body rotation only for source defaults", { timeout: 10000 }, async () => {
  const key = "__starterDriverCameraFixture";
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .7);
  const fixture = {
    camera: new PerspectiveCamera(), frames: [], reports: {},
    pose: { id: "driver", team: "red", vehicle_id: "brz", position: [4, 2, -3], rotation: rotation.toArray(),
      collider: { nominal_wheel_center_y: -.5, wheel_radius: .33 } },
  };
  globalThis[key] = fixture;
  const virtual = "\0starter-driver-camera:";
  const mocks = {
    fiber: `const f=globalThis.${key}; export const useFrame=cb=>f.frames.push(cb); export const useThree=()=>({camera:f.camera,gl:{domElement:{}}});`,
    cameraGround: "export const cameraGround=()=>-100;",
    worldStore: "export const useWorldStore={getState:()=>({map:null})};",
    combatStore: "export const useCombatStore={getState:()=>({scope:false})};",
    uiStore: "export const useUIStore={getState:()=>({screen:'sandbox',overlay:null})};",
    networkStore: `export const useNetworkStore={getState:()=>({getMe:()=>globalThis.${key}.pose})};`,
    preferencesStore: "export const usePreferencesStore=select=>select({reducedMotion:true,cameraSensitivity:1});",
    usePhysicsInterpolator: `export const useVehiclePhysicsInterpolator=()=>({getInterpolated:()=>globalThis.${key}.pose});`,
    visualAlignmentStore: `export const useVisualAlignmentStore={getState:()=>({reports:globalThis.${key}.reports})};`,
  };
  const server = await createServer({ configFile: false, root: fileURLToPath(new URL("..", import.meta.url)),
    appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{ name: "starter-driver-camera-fixture", enforce: "pre",
      // Vite can externalize bare packages before resolveId sees them. Rewrite
      // this subject's hook import to an explicit virtual module first so the
      // frame fixture never calls the actual Canvas-context hooks during SSR.
      transform(source, id) {
        if (!id.split("?")[0].endsWith("/src/components/PlayerCameraControls.tsx")) return;
        return { code: source.replace(/from\s+["']@react-three\/fiber["']/g, 'from "virtual:starter-driver-camera-fiber"'), map: null };
      },
      resolveId(id) { const name = id === "virtual:starter-driver-camera-fiber" ? "fiber" : id.split("/").at(-1).replace(/\.ts$/, ""); if (Object.hasOwn(mocks, name)) return virtual + name; },
      load(id) { if (id.startsWith(virtual)) return mocks[id.slice(virtual.length)]; },
    }],
  });
  try {
    const { PlayerCameraControls } = await server.ssrLoadModule("/src/components/PlayerCameraControls.tsx");
    const { modelOffset } = await server.ssrLoadModule("/src/vehicles/tools/roadLamps.ts");
    const mount = (preset, sourceModelOffset) => {
      fixture.frames = []; fixture.camera = new PerspectiveCamera();
      renderToStaticMarkup(createElement(PlayerCameraControls, { playerId: "driver", ...preset, sourceModelOffset }));
      assert.equal(fixture.frames.length, 1);
      return () => fixture.frames[0]({}, 1);
    };
    const expected = (point, translation = [0, 0, 0]) => new Vector3(...point).add(new Vector3(...translation))
      .applyQuaternion(new Quaternion().fromArray(fixture.pose.rotation)).add(new Vector3(...fixture.pose.position)).toArray();
    const direction = (point, target, translation) => new Vector3(...expected(target, translation)).sub(new Vector3(...expected(point, translation))).normalize();
    const preset = starterDriverCameraPreset("FIRST_PERSON", "brz");
    fixture.reports.driver = { model: "brz", offset: [.12, -.855, -.04] };
    const frame = mount(preset, true); frame();
    near(fixture.camera.position.toArray(), expected(preset.offset, fixture.reports.driver.offset));
    near(fixture.camera.getWorldDirection(new Vector3()).toArray(), direction(preset.offset, preset.targetOffset, fixture.reports.driver.offset).toArray());
    fixture.pose.position = [7, 3, -1]; fixture.pose.rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -1.1).toArray();
    frame(); near(fixture.camera.position.toArray(), expected(preset.offset, fixture.reports.driver.offset));

    // Missing reports use the canonical source floor, including alias IDs.
    delete fixture.reports.driver; fixture.pose.vehicle_id = "SCION_FR-S";
    const carOffset = modelOffset(fixture.pose, new Vector3()).toArray();
    near(carOffset, [0, -.5 - .33 - (-.00211), 0]);
    mount(preset, true)(); near(fixture.camera.position.toArray(), expected(preset.offset, carOffset));
    fixture.reports.driver = { model: "SCION_FR-S", offset: [.07, -.71, .03] };
    mount(preset, true)(); near(fixture.camera.position.toArray(), expected(preset.offset, [.07, -.71, .03]));

    // Existing saved profiles are already body-local; even a nonzero report
    // cannot move their eye or yaw/pitch target when the flag is absent.
    const custom = { offset: [.72, .18, -.27], targetOffset: [1.1, .37, 20] };
    fixture.reports.driver.offset = [9, 8, 7];
    mount(custom, false)(); near(fixture.camera.position.toArray(), expected(custom.offset));
    near(fixture.camera.getWorldDirection(new Vector3()).toArray(), direction(custom.offset, custom.targetOffset, [0, 0, 0]).toArray());
  } finally { await server.close(); delete globalThis[key]; }
});
