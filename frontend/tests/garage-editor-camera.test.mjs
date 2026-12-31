import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { Children, act, createElement, isValidElement } from "react";
import { createRoot } from "react-dom/client";
import { PerspectiveCamera, Vector3 } from "three";
import { createServer } from "vite";

test("garage entry is unselected and an edit keeps its displayed lens through a drag", async t => {
  const vite = await createServer({ appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/" + path + ".ts");
  const { useGarageEditor: editor, openGarageRoom, selectGarageProp } = await load("worldBuilder/garage/garageEditorState");
  const { garageRoomEditorCamera, garageEditorDisplayedCamera } = await load("game/preview/garageRoomEditorCamera");
  const { usePersonalGarage: personal } = await load("store/social/personalGarage");
  const { DEFAULT_GARAGE_LAYOUT, GARAGE_FLOOR_BOUNDS, garagePropFootprint } = await load("game/preview/garageServiceLayout");

  selectGarageProp("toolbox");
  openGarageRoom();
  assert.deepEqual(editor.getState(), { page: "room", selected: null, cameraProp: null });
  // Pointer picking changes the selection without changing the camera destination.
  selectGarageProp("jack", false);
  assert.equal(editor.getState().selected, "jack");
  assert.equal(editor.getState().cameraProp, null);
  selectGarageProp("jack");
  assert.equal(editor.getState().cameraProp, "jack");
  selectGarageProp("toolbox", false);
  assert.equal(editor.getState().cameraProp, "jack");
  openGarageRoom();

  for (const [width, height] of [[1280, 720], [844, 390], [390, 844], [320, 568]]) {
    const camera = new PerspectiveCamera(50, width / height, .05, 150);
    const overview = garageRoomEditorCamera(null);
    overview.frame(camera, width, height);
    camera.updateMatrixWorld();
    assert.equal(garageEditorDisplayedCamera(), camera);
    assert.ok(camera.position.x > GARAGE_FLOOR_BOUNDS.minX && camera.position.x < GARAGE_FLOOR_BOUNDS.maxX);
    assert.ok(camera.position.z > GARAGE_FLOOR_BOUNDS.minZ && camera.position.z < GARAGE_FLOOR_BOUNDS.maxZ);
    assert.ok(camera.position.y > 0 && camera.position.y < 4.98, "overview stays below the authored garage ceiling");
    if (width > height) {
      // The overview exposes the six installed furnishings in the uncovered scene.
      for (const [id, pose] of Object.entries(DEFAULT_GARAGE_LAYOUT)) {
        const { x, z } = garagePropFootprint(id, pose);
        const point = new Vector3(x, .5, z).project(camera);
        assert.ok(point.x > -1 && point.x < .36 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1,
          `${id} is visible beside the landscape inspector at ${width}×${height}`);
      }
    }
    const overviewPosition = camera.position.clone(), overviewRotation = camera.quaternion.clone();
    personal.setState({ layout: { ...DEFAULT_GARAGE_LAYOUT, desk: { ...DEFAULT_GARAGE_LAYOUT.desk, x: 6.5 } } });
    overview.frame(camera, width, height);
    assert.ok(camera.position.equals(overviewPosition));
    assert.ok(camera.quaternion.equals(overviewRotation), "a changed furnishing does not choose the overview's framing");

    const shot = garageRoomEditorCamera("toolbox");
    shot.frame(camera, width, height);
    const heldPosition = camera.position.clone(), heldRotation = camera.quaternion.clone();
    personal.setState({ layout: { ...DEFAULT_GARAGE_LAYOUT,
      toolbox: { ...DEFAULT_GARAGE_LAYOUT.toolbox, x: DEFAULT_GARAGE_LAYOUT.toolbox.x - .5 } } });
    shot.orbit(camera, 0, 0);
    assert.ok(camera.position.equals(heldPosition));
    assert.ok(camera.quaternion.equals(heldRotation), "drag updates leave the selected item's lens frozen");
    const extra = "shop-1001-1";
    personal.setState({ layout: { ...DEFAULT_GARAGE_LAYOUT, extras: { [extra]: { x: 7, z: 3.5, yaw: 0 } } } });
    garageRoomEditorCamera(extra).frame(camera, width, height);
    camera.updateMatrixWorld();
    const tire = new Vector3(7, .34, 3.5).project(camera);
    assert.ok(tire.x > -1 && tire.x < 0 && Math.abs(tire.z) < 1);
    if (width < height) assert.ok(tire.y > .25 && tire.y < .8, "tire stays above the inspector, left of the plan");
    personal.setState({ layout: DEFAULT_GARAGE_LAYOUT });
  }
});

test("the unselected room owns the existing preview and releases roster controls until Back", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual: true });
  const globals = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  let vite, root;
  try {
    vite = await createServer({ appType: "custom", logLevel: "error",
      server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { RosterGaragePreview } = await load("game/preview/RosterGaragePreview.tsx");
    const { useGarageEditor: editor, openGarageRoom, selectGarageProp } = await load("worldBuilder/garage/garageEditorState.ts");
    const { readRosterSticks } = await load("game/preview/rosterStickControls.ts");
    const runtime = globalThis.__avenskyGarage;
    const contains = (node, name) => isValidElement(node) &&
      (node.type.name === name || Children.toArray(node.props.children).some(child => contains(child, name)));
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(createElement(RosterGaragePreview, { mode: "main", choice: { id: "mara" } })));
    assert.ok(contains(runtime.preview.contents, "RosterActor"));
    assert.ok(contains(runtime.preview.contents, "GarageMenuMarkers"));
    assert.equal(readRosterSticks(0, 0, 0, 0), true);
    await act(async () => openGarageRoom());
    assert.equal(globalThis.__avenskyGarage, runtime, "entry reuses the same garage runtime");
    assert.ok(contains(runtime.preview.room, "GarageRoom"), "the shared room owns the furnishings during editing");
    assert.equal(contains(runtime.preview.contents, "RosterActor"), false);
    assert.equal(contains(runtime.preview.contents, "GarageMenuMarkers"), false);
    assert.equal(readRosterSticks(0, 0, 0, 0), false, "Overview owns input even without an object selection");
    const overview = runtime.preview.shot;
    await act(async () => selectGarageProp("toolbox", false));
    assert.equal(runtime.preview.shot, overview, "a pointer gesture does not replace the active camera shot");
    await act(async () => selectGarageProp("toolbox"));
    assert.notEqual(runtime.preview.shot, overview);
    await act(async () => editor.setState({ page: null }));
    assert.ok(contains(runtime.preview.contents, "RosterActor"));
    assert.ok(contains(runtime.preview.contents, "GarageMenuMarkers"));
    assert.equal(readRosterSticks(0, 0, 0, 0), true);
  } finally {
    await act(async () => root?.unmount());
    await vite?.close();
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});
