import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { brzDriverFrameX, starterDriverCameraPreset, starterDriverModel, translateSourceCamera } from "../src/utils/starterDriverCamera.ts";

import { applyCameraFraming } from "../src/components/camera/cameraPlacement.ts";
import { applyBrzWheelCenter, brzWheelLift } from "../src/vehicles/cockpit/brzWheelFit.ts";

const near = (actual, expected) => actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${actual} != ${expected}`));
test("starter Driver defaults use the authored side/eye and all existing starter aliases", () => {
  for (const vehicle of ["brz", " Subaru_BRZ ", "frs", "fr-s", "scion-frs", "SCION_FR-S", "gt86", "toyota-gt86"]) {
    assert.equal(starterDriverModel(vehicle), "brz");
    const preset = starterDriverCameraPreset("FIRST_PERSON", vehicle);
    near(preset.offset, [.36, 1.0289902855, -.1053619692]);
    const direction = new Vector3(...preset.targetOffset).sub(new Vector3(...preset.offset)).normalize();
    assert(Math.abs(Math.atan2(direction.x, direction.z)) < 1e-12);
    assert(Math.abs(Math.asin(direction.y) + 15 * Math.PI / 180) < 1e-12, 'yaw must retain the full 15-degree downward pitch');
  }
  for (const vehicle of ["ae86", " Toyota_AE86 "]) {
    assert.equal(starterDriverModel(vehicle), "ae86");
    const preset = starterDriverCameraPreset("FIRST_PERSON", vehicle);
    near(preset.offset, [-.397, 1.0489902855, -.0053619692]);
    near(preset.targetOffset, [-.397, preset.offset[1] - Math.tan(15 * Math.PI / 180) * (20 - preset.offset[2]), 20]);
  }
});

test("saved body-local profiles and other vehicle/views bypass the authored starter default", () => {
  assert.equal(starterDriverCameraPreset("FIRST_PERSON", "brz", true), undefined);
  assert.equal(starterDriverCameraPreset("FIRST_PERSON", "toyota-ae86", true), undefined);
  for (const mode of ["DEFAULT", "BIRDS_EYE", "GALLERY"]) assert.equal(starterDriverCameraPreset(mode, "brz"), undefined);
  for (const vehicle of ["camaro", "mini", "tank", "hawaii-rescue", "unknown", null])
    assert.equal(starterDriverCameraPreset("FIRST_PERSON", vehicle), undefined);
});

test("default cockpit framing stays in the actual driver's head in every phone orientation", () => {
  for (const [width, height] of [[390, 844], [844, 390], [1280, 720], [568, 320]]) {
    const preset = starterDriverCameraPreset("FIRST_PERSON", "brz");
    const camera = new PerspectiveCamera(75, width / height, .05, 100);
    camera.position.fromArray(preset.offset); camera.lookAt(new Vector3(...preset.targetOffset));
    camera.updateWorldMatrix(true, false);
    applyCameraFraming(camera, brzDriverFrameX(camera.aspect, camera.fov));
    const wheel = applyBrzWheelCenter(new Vector3(), brzWheelLift(preset.offset[1])).project(camera);
    const screenX = (wheel.x + 1) / 2, screenY = (1 - wheel.y) / 2;
    near(preset.offset, starterDriverCameraPreset("FIRST_PERSON", "brz").offset);
    assert.ok(screenX > .1 && screenX < .5, `physical steering remains reachable on the left at ${width}x${height}: ${screenX}`);
    assert.ok(screenY >= .7 && screenY < 1, `wheel center must remain onscreen: ${screenY}`);
    assert.ok(wheel.z > -1 && wheel.z < 1);
    if (width > height) {
      const upperConsole = new Vector3(.001, .794, .379).project(camera);
      assert.ok(upperConsole.x > wheel.x && upperConsole.x < 1, "real center console stays to the right of the wheel");
      assert.ok(upperConsole.y > -1 && upperConsole.y < .2, "upper console remains below the road");
    }
  }
});

test("source conversion translates both points using caller-owned tuples", () => {
  const preset = starterDriverCameraPreset("FIRST_PERSON", "brz"), outPosition = [0, 0, 0], outTarget = [0, 0, 0];
  const position = [...preset.offset], target = [...preset.targetOffset];
  for (let frame = 0; frame < 200; frame++) translateSourceCamera(preset.offset, preset.targetOffset,
    { x: .12, y: -.855, z: -.04 }, outPosition, outTarget);
  near(outPosition, preset.offset.map((value, i) => value + [.12, -.855, -.04][i]));
  near(outTarget, preset.targetOffset.map((value, i) => value + [.12, -.855, -.04][i]));
  assert.deepEqual(preset.offset, position); assert.deepEqual(preset.targetOffset, target);
});

test("production PlayerCameraControls applies current visual alignment before body rotation only for source defaults", { timeout: 10000 }, async () => {
  const key = "__starterDriverCameraFixture";
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .7);
  const fixture = {
    camera: new PerspectiveCamera(), clock: { elapsedTime: 0 }, frames: [], reports: {},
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
    const { publishDriverEye, readDriverEye } = await server.ssrLoadModule("/src/vehicles/drivers/driverEye.ts");
    const mount = (preset, sourceModelOffset, firstPerson = false) => {
      fixture.frames = []; fixture.camera = new PerspectiveCamera();
      renderToStaticMarkup(createElement(PlayerCameraControls, { playerId: "driver", ...preset, sourceModelOffset, firstPerson }));
      assert.equal(fixture.frames.length, 1);
      return () => {
        fixture.clock.elapsedTime += 1;
        fixture.frames[0]({ camera: fixture.camera, clock: fixture.clock }, 1);
      };
    };
    const expected = (point, translation = [0, 0, 0]) => new Vector3(...point).add(new Vector3(...translation))
      .applyQuaternion(new Quaternion().fromArray(fixture.pose.rotation)).add(new Vector3(...fixture.pose.position)).toArray();
    const direction = (point, target, translation) => new Vector3(...expected(target, translation)).sub(new Vector3(...expected(point, translation))).normalize();
    const preset = starterDriverCameraPreset("FIRST_PERSON", "brz");
    fixture.reports.driver = { model: "brz", offset: [.12, -.855, -.04] };
    const frame = mount(preset, true); frame();
    const projectedTarget = new Vector3(...expected(preset.targetOffset, fixture.reports.driver.offset)).project(fixture.camera);
    near([projectedTarget.x, projectedTarget.y], [0, 0]);
    near(new Vector3(0, 0, -1).transformDirection(fixture.camera.matrixWorld).toArray(),
      direction(preset.offset, preset.targetOffset, fixture.reports.driver.offset).toArray());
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

    // A taller selected hero replaces the fallback with its measured eyes.
    // Turning the chassis cannot change that eye within the car, and native
    // aliases resolve to the same seat. Saved/body-local and exterior views
    // must continue ignoring this actor-owned measurement.
    const eye = [.36, 1.0507184518, -.0849059655];
    const releaseEye = publishDriverEye("driver", "brz", eye);
    mount(preset, true, true)(); near(fixture.camera.position.toArray(), expected(eye, [.07, -.71, .03]));
    const shiftedTarget = preset.targetOffset.map((value, i) => value + eye[i] - preset.offset[i]);
    near(fixture.camera.getWorldDirection(new Vector3()).toArray(), direction(eye, shiftedTarget, [.07, -.71, .03]).toArray());
    mount(preset, true, false)(); near(fixture.camera.position.toArray(), expected(preset.offset, [.07, -.71, .03]));

    // Existing saved profiles are already body-local; even a nonzero report
    // cannot move their eye or yaw/pitch target when the flag is absent.
    const custom = { offset: [.72, .18, -.27], targetOffset: [1.1, .37, 20] };
    fixture.reports.driver.offset = [9, 8, 7];
    mount(custom, false, true)(); near(fixture.camera.position.toArray(), expected(custom.offset));
    near(fixture.camera.getWorldDirection(new Vector3()).toArray(), direction(custom.offset, custom.targetOffset, [0, 0, 0]).toArray());
    releaseEye(); assert.equal(readDriverEye("driver", "brz"), undefined);
  } finally { await server.close(); delete globalThis[key]; }
});
