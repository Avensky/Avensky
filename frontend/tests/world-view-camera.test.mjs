import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { applyEditorViewport, editorProjectionFraming } from "../src/worldBuilder/scene/editorViewport.ts";
import { createWorldViewPublisher, dollyWorldCamera, pinchPlanView, readWorldCameraCommand, useWorldViewCamera,
  worldCameraValue, worldCameraViewSpan, worldViewSnapshot, worldViewStops, worldZoomFraction, worldZoomValue,
  zoomPlanView } from "../src/worldBuilder/scene/worldViewCamera.ts";

const close = (a, b, label = "values agree") => assert.ok(Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a), Math.abs(b)), label);

test("continuous view commands are finite, logarithmic and retain legacy camera controls", () => {
  for (const command of ["in", "out", "left", "right"]) assert.equal(readWorldCameraCommand(command), command);
  for (const command of [null, {}, "zoom", { type: "zoom-to", zoom: NaN }, { type: "zoom-to", zoom: Infinity },
    { type: "zoom-to", zoom: "0.5" }]) assert.equal(readWorldCameraCommand(command), null);
  assert.deepEqual(readWorldCameraCommand({ type: "zoom-to", zoom: 9 }), { type: "zoom-to", zoom: 1 });
  for (const [min, max] of [[3, 1800], [10, 64000]]) {
    for (const zoom of [0, .13, .5, .91, 1]) close(worldZoomFraction(worldZoomValue(zoom, min, max), min, max), zoom);
    close(worldZoomValue(.5, min, max), Math.sqrt(min * max), "midpoint has the geometric mean scale");
    assert.equal(worldCameraValue("in", min, min, max), min);
    assert.equal(worldCameraValue("out", max, min, max), max);
    const stops = worldViewStops(min, max);
    assert.deepEqual(stops.map(stop => stop.label), ["Overview", "Area", "Site", "Close"]);
    for (const stop of stops) assert.ok(stop.value >= min - 1e-7 && stop.value <= max + 1e-7);
  }
  assert.equal(worldZoomValue(.5, 0, 100), null);
  assert.equal(worldZoomValue(.5, 20, 10), null);
  assert.equal(worldCameraValue({ type: "zoom-to", zoom: Infinity }, 50, 3, 100), null);
});

test("zoom-to dollies a rotated view without moving its target, lens or authored data", () => {
  const target = [120, 8, -70], initial = [150, 48, -20];
  const camera = new PerspectiveCamera(42, 844 / 390, 1, 3000);
  camera.position.fromArray(initial); camera.lookAt(new Vector3(...target)); camera.updateMatrixWorld();
  const bounds = { min: [110, 0, -80], max: [130, 16, -60] };
  const framing = editorProjectionFraming(bounds, initial, target);
  const viewport = { x: 8, y: 98, width: 510, height: 210 };
  applyEditorViewport(camera, 844, 390, viewport, framing);
  const lens = camera.zoom, orientation = camera.quaternion.toArray(), beforeTarget = [...target];
  const direction = new Vector3(...initial).sub(new Vector3(...target)).normalize();
  const next = dollyWorldCamera(camera.position.toArray(), target, { type: "zoom-to", zoom: .75 }, 3, 1800);
  assert.ok(next); camera.position.fromArray(next);
  close(camera.position.distanceTo(new Vector3(...target)), worldZoomValue(.75, 3, 1800));
  close(new Vector3(...next).sub(new Vector3(...target)).normalize().dot(direction), 1, "viewing ray stays fixed");
  assert.deepEqual(target, beforeTarget);
  assert.deepEqual(camera.quaternion.toArray(), orientation);
  assert.equal(camera.zoom, lens, "viewport owns the projection lens");
  const position = camera.position.toArray();
  applyEditorViewport(camera, 844, 390, { x: 8, y: 98, width: 820, height: 210 }, framing);
  assert.deepEqual(camera.position.toArray(), position, "hiding tools cannot undo dolly");
  assert.equal(dollyWorldCamera(target, target, "in", 3, 1800), null);
});

test("live span uses the real perspective lens and distinguishes plan width from camera altitude", () => {
  const camera = new PerspectiveCamera(60, 2, 1, 3000);
  camera.zoom = .5;
  close(worldCameraViewSpan(camera, 100), 2 * 100 * Math.tan(Math.PI / 6) / .5 * 2);
  const span = worldCameraViewSpan(camera, 100); camera.zoom *= 2;
  close(worldCameraViewSpan(camera, 100), span / 2);
  assert.equal(worldCameraViewSpan({ fov: 42, zoom: 0, aspect: 1 }, 100), 0);
  const cameraView = worldViewSnapshot("3d", 100, 3, 1800, [30, 20, 40], [30, 120, 40], 200);
  assert.equal(cameraView.height, 100);
  const plan = worldViewSnapshot("plan", 500, 10, 6000, [0, 8, 0], null, 800);
  assert.equal(plan.height, null); assert.equal(plan.span, 800); assert.equal(plan.value, 500);
  assert.equal(worldViewSnapshot("3d", Infinity, 3, 1800, [0, 0, 0], null, 200), null);
});

test("view publication coalesces motion, flushes final state and releases stale owners without idle timers", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let value = 500, reads = 0;
  const make = () => { reads++; return worldViewSnapshot("plan", value, 10, 6000, [0, 0, 0], null, value); };
  const samples = [];
  const unsubscribe = useWorldViewCamera.subscribe(state => samples.push(state.view?.value ?? null));
  const publisher = createWorldViewPublisher(make);
  publisher.change(true); assert.deepEqual(samples, [500]);
  value = 400; publisher.change(); value = 300; publisher.change();
  t.mock.timers.tick(99); assert.deepEqual(samples, [500]);
  t.mock.timers.tick(1); assert.deepEqual(samples, [500, 300], "one trailing sample contains the latest movement");
  value = 200; publisher.change(); value = 150; publisher.change(true);
  assert.deepEqual(samples, [500, 300, 150], "gesture end flushes the final camera state");
  const idleReads = reads; t.mock.timers.tick(1000); assert.equal(reads, idleReads, "no work remains while idle");
  publisher.change(); const unchangedReads = reads; t.mock.timers.tick(1000);
  assert.equal(reads, unchangedReads, "an unchanged rendered frame starts no timer");
  const next = createWorldViewPublisher(() => worldViewSnapshot("plan", 80, 10, 6000, [0, 0, 0], null, 80));
  next.change(true); publisher.dispose();
  assert.equal(useWorldViewCamera.getState().view.value, 80, "old scene cleanup cannot clear the new view");
  next.dispose(); assert.equal(useWorldViewCamera.getState().view, null);
  unsubscribe();
});

test("plan pinch follows the midpoint through SVG letterboxing and preserves aspect at either bound", () => {
  const view = { x: -100, z: -100, width: 200, depth: 200 };
  const sample = { view, points: [{ x: 300, y: 230 }, { x: 500, y: 230 }], rect: { left: 20, top: 30, width: 800, height: 400 } };
  const next = pinchPlanView(sample, [{ x: 260, y: 250 }, { x: 660, y: 250 }], 10, 6000);
  close(next.width, 100); close(next.depth, 100);
  const pointAt = (bounds, x, y) => {
    const { rect } = sample, scale = Math.min(rect.width / bounds.width, rect.height / bounds.depth);
    return [bounds.x + (x - rect.left - (rect.width - bounds.width * scale) / 2) / scale,
      bounds.z + (y - rect.top - (rect.height - bounds.depth * scale) / 2) / scale];
  };
  const before = pointAt(view, 400, 230), after = pointAt(next, 460, 250);
  before.forEach((n, i) => close(n, after[i], "finger midpoint retains the same world anchor"));
  const rectangular = { x: 3, z: 6, width: 200, depth: 100 };
  for (const width of [1, 1e9]) {
    const zoomed = zoomPlanView(rectangular, width, 10, 6000);
    close(zoomed.depth / zoomed.width, .5);
    close(zoomed.x + zoomed.width / 2, rectangular.x + rectangular.width / 2);
    close(zoomed.z + zoomed.depth / 2, rectangular.z + rectangular.depth / 2);
  }
  assert.equal(pinchPlanView(sample, [{ x: 0, y: 0 }, { x: 0, y: 0 }], 10, 6000), view);
});
