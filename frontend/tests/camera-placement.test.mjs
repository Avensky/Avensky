import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { PerspectiveCamera, Vector3 } from "three";
import { BASE_CAMERA, applyCameraFraming, boundedCameraValue, cameraValue,
  normalizeCameraPlacement } from "../src/components/camera/cameraPlacement.ts";

const close = (actual, expected, label, tolerance = 1e-10) =>
  assert(Math.abs(actual - expected) < tolerance, `${label}: ${actual} != ${expected}`);
const screen = (point, camera) => {
  const ndc = point.clone().project(camera);
  return { x: (ndc.x + 1) / 2, y: (1 - ndc.y) / 2, depth: ndc.z };
};
const cameraAtSeat = (aspect = 844 / 390) => {
  const camera = new PerspectiveCamera(72, aspect, .05, 1000);
  camera.position.set(12, 1.4, -30);
  camera.lookAt(12, 1.4, -40);
  camera.updateMatrixWorld(true);
  return camera;
};

test("camera profiles preserve old seat/aim data while bounding malformed imported values", () => {
  const old = Object.freeze({ x: .36, y: 1.04, z: -.1, yaw: -8, pitch: 12, fov: 75, duration: 4 });
  assert.equal(cameraValue(old, "roll"), 0);
  assert.equal(cameraValue(old, "frameX"), 0);
  assert.deepEqual(normalizeCameraPlacement(old), { ...old, roll: 0, frameX: 0, frameY: 0 });
  assert.deepEqual(normalizeCameraPlacement(null), { ...BASE_CAMERA, roll: 0, frameX: 0, frameY: 0 });
  const imported = { x: NaN, y: Infinity, z: -Infinity, yaw: 900, pitch: -900,
    roll: 90, fov: 1, frameX: -1000, frameY: 1000, duration: 0 };
  const normalized = normalizeCameraPlacement(imported, old);
  assert.deepEqual(normalized, { ...old, yaw: 180, pitch: -80, roll: 45,
    fov: 30, frameX: -45, frameY: 35, duration: 1 });
  assert(Object.values(normalized).every(Number.isFinite), "invalid imports cannot enter camera matrices");
  assert(Number.isNaN(imported.x), "normalization does not edit the source profile");
  assert.equal(boundedCameraValue("fov", NaN, 75), 75);
  assert.equal(boundedCameraValue("fov", Infinity, 500), 110);
  assert.equal(boundedCameraValue("x", -999), -4);
});

test("off-axis framing moves the same cabin geometry left/up without moving the seated eye", () => {
  const camera = cameraAtSeat();
  const position = camera.position.clone(), rotation = camera.quaternion.clone();
  const direction = camera.getWorldDirection(new Vector3());
  // A wheel, vent and distant world point must move by the same screen fraction.
  // Translating the camera instead would create depth-dependent parallax.
  const points = [new Vector3(-.2, -.22, -.65), new Vector3(.25, -.1, -1.2), new Vector3(1, 2, -40)]
    .map(point => point.add(position));
  const before = points.map(point => screen(point, camera));
  applyCameraFraming(camera, 18, 12);
  points.forEach((point, index) => {
    const after = screen(point, camera);
    close(after.x - before[index].x, -.18, "horizontal viewport shift");
    close(after.y - before[index].y, -.12, "vertical viewport shift");
    close(after.depth, before[index].depth, "framing retains depth");
  });
  assert(camera.position.equals(position), "framing never moves the seat");
  assert(camera.quaternion.equals(rotation), "framing never rotates the driver's head");
  assert(camera.getWorldDirection(new Vector3()).equals(direction));
  assert.equal(camera.fov, 72);
});

test("framing remains a viewport percentage across phone rotation, aspect changes and DPR", () => {
  const camera = cameraAtSeat();
  const point = camera.position.clone().add(new Vector3(0, 0, -3));
  for (const [width, height] of [[844, 390], [390, 844], [1920, 1080], [390, 844]]) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyCameraFraming(camera, 15, 10);
    const uv = screen(point, camera);
    close(camera.aspect, width / height, "resizing does not restore the old aspect");
    for (const dpr of [.5, 1, 2, 3]) {
      close(uv.x * width * dpr, .35 * width * dpr, "horizontal backing-store position", 1e-8);
      close(uv.y * height * dpr, .4 * height * dpr, "vertical backing-store position", 1e-8);
    }
    const matrix = camera.projectionMatrix.clone();
    applyCameraFraming(camera, 15, 10);
    assert(camera.projectionMatrix.equals(matrix), "repeating a frame does not accumulate a shift");
  }
});

test("clearing framing restores the ordinary lens and nonfinite framing cannot poison it", () => {
  const camera = cameraAtSeat();
  const ordinary = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone();
  applyCameraFraming(camera, 999, -999);
  const center = screen(camera.position.clone().add(new Vector3(0, 0, -3)), camera);
  close(center.x, .05, "horizontal shift is capped at 45 percent");
  close(center.y, .85, "vertical shift is capped at 35 percent");
  applyCameraFraming(camera);
  assert.equal(camera.view.enabled, false);
  assert(camera.projectionMatrix.equals(ordinary));
  assert(camera.projectionMatrixInverse.equals(inverse));
  applyCameraFraming(camera, -20, 15);
  applyCameraFraming(camera, NaN, Infinity);
  assert(camera.projectionMatrix.equals(ordinary), "invalid shifts return to a centered projection");
  assert(camera.projectionMatrix.elements.every(Number.isFinite));
  for (const aspect of [0, -1, NaN, Infinity]) {
    camera.aspect = aspect;
    applyCameraFraming(camera, 10, 10);
    assert(camera.projectionMatrix.equals(ordinary), "unavailable viewport size preserves the last valid lens");
  }
});

test("camera placement controls support precise range, step and keyboard edits without leaking navigation keys", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Event: dom.window.Event, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const { CameraPlacementControls } = await vite.ssrLoadModule("/src/components/camera/CameraPlacementControls.tsx");
    root = createRoot(document.getElementById("root"));
    let profile, updates, escaped, generation = 0, disabled, approach, steering;
    const render = () => root.render(h("div", { onKeyDown: event => escaped.push(event.key) },
      h(CameraPlacementControls, { key: generation, profile, disabled, approach, steering, mirrors:steering?["left","center","right"]:[],
        onChange: next => { updates.push(next); profile = next; render(); } })));
    const field = label => {
      const element = document.querySelector(`input[aria-label="${label}"]`);
      assert(element, label); return element;
    };
    const button = label => {
      const element = [...document.querySelectorAll("button")]
        .find(node => node.getAttribute("aria-label") === label || node.textContent === label);
      assert(element, label); return element;
    };
    const click = async label => act(async () => button(label).click());
    const key = async (label, value) => {
      const event = new dom.window.KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
      await act(async () => field(label).dispatchEvent(event));
      assert(event.defaultPrevented, "handled range keys suppress browser and camera navigation");
    };
    const slide = async (label, value) => act(async () => {
      const element = field(label);
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(element, String(value));
      element.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    t.beforeEach(async () => act(async () => {
      profile = { ...BASE_CAMERA }; updates = []; escaped = []; disabled = false; approach = false; steering = false; generation++;
      render();
    }));

    await t.test("a native range edit and step buttons update only the chosen field", async () => {
      const initial = { ...profile };
      assert.equal(field("Level / tilt").value, "0", "legacy profiles render optional fields as zero");
      assert.equal(field("Field of view").getAttribute("aria-valuetext"), "70 °");
      await slide("Field of view", 83);
      assert.deepEqual(profile, { ...initial, fov: 83 });
      await click("Increase field of view"); assert.equal(profile.fov, 84);
      await click("Decrease field of view"); assert.equal(profile.fov, 83);
      assert.equal(field("Field of view").getAttribute("aria-valuenow"), "83");
    });
    await t.test("field of view stays first and editable across the placement tabs", async () => {
      for (const tab of ["Position", "Framing", "Aim"]) {
        await click(tab);
        const fov = field("Field of view");
        assert.equal(document.querySelector("input"), fov);
        assert.equal(document.querySelectorAll('input[aria-label="Field of view"]').length, 1);
        await key("Field of view", "ArrowRight");
      }
      assert.equal(profile.fov, 73);
      await act(async () => { disabled = true; render(); });
      assert(field("Field of view").disabled);
      await click("Increase field of view");
      assert.equal(profile.fov, 73);
    });
    await t.test("keyboard edits respect angle steps and bounds without reaching the parent", async () => {
      await key("Look left / right", "ArrowRight"); assert.equal(profile.yaw, 1);
      await key("Look left / right", "ArrowLeft"); assert.equal(profile.yaw, 0);
      await key("Level / tilt", "ArrowUp"); assert.equal(profile.roll, .5);
      await key("Look up / down", "Home"); assert.equal(profile.pitch, -80);
      assert.equal(button("Decrease look up / down").disabled, true);
      await key("Look up / down", "End"); assert.equal(profile.pitch, 80);
      assert.equal(button("Increase look up / down").disabled, true);
      await key("Look up / down", "ArrowUp"); assert.equal(profile.pitch, 80);
      assert.deepEqual(escaped, []);
    });
    await t.test("position uses centimeter steps and approach duration is opt-in", async () => {
      await click("Position");
      assert.equal(document.querySelector('input[aria-label="Approach time"]'), null);
      await key("Eye left / right", "ArrowRight"); assert.equal(profile.x, -.31);
      await key("Eye height", "ArrowDown"); assert.equal(profile.y, .39);
      assert.equal(field("Eye height").getAttribute("aria-valuetext"), "0.39 m");
      await act(async () => { approach = true; render(); });
      await key("Approach time", "ArrowUp"); assert.equal(profile.duration, 4.25);
      assert.equal(field("Eye forward / back").value, String(BASE_CAMERA.z));
    });
    await t.test("BRZ wheel height is a separate physical trim with 1 mm steps", async () => {
      await click("Framing");
      assert.equal(document.querySelector('[aria-label="Steering wheel height"]'), null);
      await act(async () => { steering = true; render(); });
      assert.equal(field("Steering wheel height").getAttribute("aria-valuetext"), "0 mm");
      await slide("Steering wheel height", 12);
      await key("Steering wheel height", "ArrowDown");
      assert.deepEqual(profile, { ...BASE_CAMERA, wheelHeight: 11 });
      await key("Steering wheel height", "Home");
      assert.equal(profile.wheelHeight, -25);
      await key("Steering wheel height", "End");
      assert.equal(profile.wheelHeight, 25);
    });
    await t.test("mirror selectors change and reset only the chosen face", async () => {
      await act(async () => { steering = true; render(); });
      await click("Mirrors");
      await slide("Center mirror up / down", 4);
      await click("Left");
      await slide("Left mirror left / right", -8);
      await click("Right");
      await slide("Right mirror up / down", -5);
      await click("Reset this mirror");
      assert.deepEqual(profile,{...BASE_CAMERA,centerMirrorPitch:4,leftMirrorYaw:-8,rightMirrorPitch:0,rightMirrorYaw:0});
      await click("Framing");
      await slide("Steering wheel tilt", 5);
      assert.equal(profile.wheelTilt,5);
    });
    await t.test("framing remains separate from the eye position and disabled controls cannot edit", async () => {
      const eye = [profile.x, profile.y, profile.z];
      await click("Framing");
      await key("Frame left / right", "End"); assert.equal(profile.frameX, 45);
      await key("Frame up / down", "Home"); assert.equal(profile.frameY, -35);
      assert.deepEqual([profile.x, profile.y, profile.z], eye);
      await act(async () => { disabled = true; render(); });
      const count = updates.length;
      assert.equal(field("Frame left / right").disabled, true);
      await click("Decrease frame left / right");
      await key("Frame left / right", "ArrowLeft");
      assert.equal(updates.length, count);
      assert.equal(profile.frameX, 45);
      assert.deepEqual(escaped, []);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close(); dom.window.close();
    for (const [name, value] of previous) {
      if (value) Object.defineProperty(globalThis, name, value); else delete globalThis[name];
    }
  }
});
