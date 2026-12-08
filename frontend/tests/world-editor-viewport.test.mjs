import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { applyEditorViewport, editorFrameSubjects, editorProjectionFraming, uncoveredEditorViewport } from "../src/worldBuilder/scene/editorViewport.ts";

test("framing a distant beach keeps unrelated spawns and objects outside its camera bounds", () => {
  const beach = {id:"beach", position:[2000,2,40]}, road = {id:"road", position:[20,2,-80]};
  const start = {id:"start", position:[-2000,2,0]}, doc = {objects:[beach,road], spawns:[start]};
  assert.deepEqual(editorFrameSubjects(doc,true,beach.id,null), {objects:[beach],spawns:[]});
  assert.deepEqual(editorFrameSubjects(doc,true,null,start.id), {objects:[],spawns:[start]});
  assert.deepEqual(editorFrameSubjects(doc,false,beach.id,null), doc);
});

const intersects = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const frames = [
  { width: 844, height: 390, header: { x: 0, y: 0, width: 844, height: 44 },
    crumbs: { x: 8, y: 50, width: 534, height: 44 }, tools: { x: 8, y: 318, width: 534, height: 44 },
    panel: { x: 572.375, y: 48, width: 261.625, height: 319 }, dock: { x: 780, y: 48, width: 54, height: 44 } },
  { width: 390, height: 844, header: { x: 0, y: 0, width: 390, height: 88 },
    crumbs: { x: 8, y: 98, width: 312, height: 44 }, tools: { x: 8, y: 312.90625, width: 372, height: 44 },
    panel: { x: 10, y: 362.90625, width: 370, height: 456.09375 }, dock: { x: 326, y: 96, width: 54, height: 44 } },
  { width: 320, height: 568, header: { x: 0, y: 0, width: 320, height: 88 },
    crumbs: { x: 8, y: 98, width: 242, height: 44 }, tools: { x: 8, y: 211.265625, width: 302, height: 44 },
    panel: { x: 10, y: 261.265625, width: 300, height: 281.734375 }, dock: { x: 256, y: 96, width: 54, height: 44 } },
];
const bounds = { min: [-404, -.25, -337], max: [-356, .12, -307] };
const target = [-380, -.065, -322], position = [-305.12, 74.815, -241.36];
const framing = editorProjectionFraming(bounds, position, target);
const makeCamera = (width, height) => {
  const camera = new PerspectiveCamera(42, width / height, 1, 3000);
  camera.position.fromArray(position); camera.lookAt(new Vector3(...target)); camera.updateMatrixWorld();
  return camera;
};
const project = (camera, point, width, height) => {
  const projected = new Vector3(...point).project(camera);
  return [(projected.x + 1) * width / 2, (1 - projected.y) * height / 2];
};
const same = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-7, label);

test("selected workshop geometry fits the uncovered landscape and portrait editing stage", () => {
  for (const frame of frames) {
    const { width, height, header, crumbs, tools, panel, dock } = frame;
    const blockers = [header, crumbs, tools, panel, dock];
    const stage = uncoveredEditorViewport({ x: 8, y: 8, width: width - 18, height: height - 16 }, blockers);
    assert.ok(stage.width >= 200 && stage.height >= 45, "the actual stage remains usable");
    assert.ok(blockers.every(rect => !intersects(stage, rect)), "the stage excludes every painted control");
    if (width < height) assert.ok(stage.y + stage.height < panel.y, "portrait framing stays above the inspector");
    else assert.ok(stage.x + stage.width < panel.x, "landscape framing stays beside the inspector");
    const camera = makeCamera(width, height), before = camera.position.toArray();
    applyEditorViewport(camera, width, height, stage, framing);
    assert.deepEqual(camera.position.toArray(), before, "lens framing cannot move the orbit rig");
    const center = project(camera, target, width, height);
    same(center[0], stage.x + stage.width / 2, "focus horizontal center");
    same(center[1], stage.y + stage.height / 2, "focus vertical center");
    for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) for (const z of [bounds.min[2], bounds.max[2]]) {
      const point = project(camera, [x, y, z], width, height);
      assert.ok(point[0] > stage.x && point[0] < stage.x + stage.width && point[1] > stage.y && point[1] < stage.y + stage.height,
        `${width}×${height}: selected geometry must clear the panel, breadcrumbs and camera tools`);
    }
  }
});

test("hiding panels, expanding camera tools, and safe-area insets change only the available lens", () => {
  const { width, height, header, crumbs, panel, dock } = frames[1];
  const area = { x: 24, y: 20, width: width - 48, height: height - 50 };
  const tools = { x: 24, y: 312, width: width - 48, height: 44 };
  const shown = uncoveredEditorViewport(area, [header, crumbs, panel, dock, tools]);
  const expanded = uncoveredEditorViewport(area, [header, crumbs, panel, dock, { ...tools, y: 265, height: 91 }]);
  const hidden = uncoveredEditorViewport(area, [header, crumbs, dock, { ...tools, y: 745 }]);
  assert.ok(expanded.height < shown.height, "expanded camera controls consume their measured area");
  assert.ok(hidden.height > shown.height * 2, "Hide opens the immersive stage");
  assert.ok(hidden.x >= 24 && hidden.x + hidden.width <= width - 24, "safe horizontal edges survive hiding the inspector");
  const camera = makeCamera(width, height);
  camera.position.sub(new Vector3(...target)).multiplyScalar(.7).applyAxisAngle(new Vector3(0, 1, 0), .24).add(new Vector3(...target));
  camera.lookAt(new Vector3(...target)); camera.updateMatrixWorld();
  const userPosition = camera.position.toArray(), userQuaternion = camera.quaternion.toArray();
  applyEditorViewport(camera, width, height, shown, framing);
  const zoom = camera.zoom, projection = camera.projectionMatrix.toArray();
  for (const stage of [hidden, expanded, shown]) {
    applyEditorViewport(camera, width, height, stage, framing);
    assert.deepEqual(camera.position.toArray(), userPosition, "panel changes preserve the user's dolly and orbit");
    assert.deepEqual(camera.quaternion.toArray(), userQuaternion, "panel changes preserve the user's viewing direction");
  }
  same(camera.zoom, zoom, "Show restores the same lens scale");
  camera.projectionMatrix.toArray().forEach((value, index) => same(value, projection[index], "Show restores the projection"));
  const bookmark = { position: userPosition, target, framing };
  const restored = makeCamera(width, height);
  restored.position.fromArray(bookmark.position); restored.lookAt(new Vector3(...bookmark.target)); restored.updateMatrixWorld();
  applyEditorViewport(restored, width, height, shown, bookmark.framing);
  const originalPoint = project(camera, bounds.min, width, height), restoredPoint = project(restored, bounds.min, width, height);
  originalPoint.forEach((value, index) => same(value, restoredPoint[index], "bookmark return preserves the user's zoom"));
});

test("orientation changes preserve the user's pose and zero-sized chrome cannot hide the stage", () => {
  const camera = makeCamera(390, 844), before = camera.position.toArray();
  for (const frame of [frames[1], frames[0], frames[2], frames[1]]) {
    const stage = uncoveredEditorViewport({ x: 8, y: 8, width: frame.width - 18, height: frame.height - 16 },
      [frame.header, frame.crumbs, frame.tools, frame.panel, frame.dock, { x: 0, y: 0, width: 0, height: 0 }]);
    applyEditorViewport(camera, frame.width, frame.height, stage, framing);
    assert.deepEqual(camera.position.toArray(), before);
    const center = project(camera, target, frame.width, frame.height);
    same(center[0], stage.x + stage.width / 2, "rotated viewport horizontal focus");
    same(center[1], stage.y + stage.height / 2, "rotated viewport vertical focus");
  }
});
