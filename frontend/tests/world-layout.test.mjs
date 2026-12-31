import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import {
  addPiece,
  duplicatePiece,
  emptyLayout,
  exampleLayout,
  footprint,
  layoutJSON,
  parseLayout,
  parseLayoutText,
  partTransform,
  removePiece,
  updatePiece,
} from "../src/worldBuilder/document/layoutDocument.ts";
import {
  parseMapDocument,
  mapExport,
} from "../src/worldBuilder/document/mapDocument.ts";
const source = JSON.parse(
  readFileSync(
    new URL(
      "../../avenlab-server/src/assets/blocks/streaming_endless_city_colliders.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

test("layouts preserve explicit compound shapes and runtime Y-up transforms through server export", () => {
  const doc = exampleLayout(source.map_id, source.surface.road_y),
    garage = doc.objects.find((o) => o.piece === "garage"),
    ramp = doc.objects.find((o) => o.piece === "ramp");
  assert.equal(garage.parts.length, 7);
  assert.equal(ramp.parts[0].shape, "wedge");
  assert.deepEqual(parseLayoutText(layoutJSON(doc)), doc);
  const exported = JSON.parse(
    mapExport({ ...parseMapDocument(source), authored_layout: doc }),
  );
  assert.deepEqual(exported.authored_layout, doc);
  assert.deepEqual(exported.team_spawns, source.team_spawns);
  assert.deepEqual(exported.visuals, source.visuals);
  const transform = partTransform(
    { ...ramp, position: [10, 2, 20], yaw: 90 },
    { shape: "box", position: [0, 0.5, -0.5], size: [1, 1, 1] },
  );
  assert.deepEqual(transform.position.map(Math.round), [2, 4, 20]);
  assert.deepEqual(transform.size, ramp.size);
  const corners = footprint({ ...ramp, position: [10, 2, 20], yaw: 90 });
  assert.ok(Math.abs(Math.min(...corners.map((p) => p[0])) - 2) < 1e-6);
  assert.ok(Math.abs(Math.max(...corners.map((p) => p[1])) - 24) < 1e-6);
});
test("invalid imports cannot replace a layout; locked pieces cannot be edited or deleted", () => {
  const doc = addPiece(emptyLayout("test"), "wall", [1, 0, 2]),
    id = doc.objects[0].id,
    before = layoutJSON(doc);
  const locked = updatePiece(doc, id, { locked: true });
  assert.throws(
    () => updatePiece(locked, id, { position: [2, 0, 0] }),
    /Unlock/,
  );
  assert.throws(() => removePiece(locked, id), /Unlock/);
  assert.equal(duplicatePiece(locked, id, 0.5).objects.at(-1).locked, false);
  assert.equal(layoutJSON(doc), before);
  for (const mutate of [
    (d) => d.objects.push(d.objects[0]),
    (d) => (d.objects[0].size[0] = 0),
    (d) => (d.objects[0].position[1] = Infinity),
    (d) => (d.objects[0].parts[0].shape = "mesh"),
    (d) => (d.base = "unknown"),
  ]) {
    const d = structuredClone(doc);
    mutate(d);
    assert.throws(() => parseLayout(d));
  }
  assert.throws(() => parseLayout(doc, "another"), /different map/);
  assert.throws(
    () => parseLayoutText(" ".repeat(8 * 1024 * 1024 + 1)),
    /8 MiB/,
  );
});

test("layout UI places, edits, locks, undoes, saves and routes controller actions without touching the live world", async () => {
  const dom = new JSDOM('<div id="root"></div>', {
      url: "http://localhost/",
      pretendToBeVisual: true,
    }),
    old = new Map();
  const installed = JSON.parse(readFileSync(new URL("../src/store/selection/generated/maps.json", import.meta.url)));
  const requests = [];
  class OffscreenObserver { observe() {} unobserve() {} disconnect() {} }
  const fetchCatalog = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    requests.push(path);
    if (path === "/world-builder/catalog.json") return { ok: true, json: async () => ({
      maps: installed.map(map => ({ map_id: map.id, file: map.id + "_colliders.json", name: map.name, desc: map.desc })),
    }) };
    throw Error("Unexpected request in local editor test: " + path);
  };
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    IntersectionObserver: OffscreenObserver,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    fetch: fetchCatalog,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  document.hasFocus = () => true;
  // Keep real portrait components, but do not start a GLB renderer in JSDOM.
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  // JSDOM has no layout engine; model visible controls for controller routing.
  dom.window.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  const server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { useBuilderStore: builder } = await load(
        "worldBuilder/state/builderStore.ts",
      ),
      { useLayoutStore: layout } = await load(
        "worldBuilder/state/layoutStore.ts",
      );
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"),
      { useWorldStore: world } = await load("store/world/worldStore.ts"),
      { canDrive, routeMenuAction } = await load("controls/inputRouting.ts");
    const { useWorldProjectStore: projects } = await load("worldBuilder/state/worldProjectStore.ts");
    const { configureBuilderMapSources, switchBuilderWorld } = await load("worldBuilder/state/builderActions.ts");
    const { refreshInstalledWorlds } = await load("store/selection/worldCatalog.ts");
    const { WorldBuilderPanel } = await load(
      "worldBuilder/panels/WorldBuilderPanel.tsx",
    );
    ui.setState({
      screen: "world_builder",
      overlay: null,
      isModeLoading: false,
    });
    projects.setState({ view: "editor" });
    await refreshInstalledWorlds();
    configureBuilderMapSources([parseMapDocument({ ...source, authored_layout: emptyLayout(source.map_id) })]);
    await switchBuilderWorld(source.map_id);
    assert.equal(builder.getState().doc.map_id, source.map_id);
    const live = { map_id: "live" };
    world.setState({ map: live });
    root = createRoot(document.getElementById("root"));
    await act(async () =>
      root.render(h(WorldBuilderPanel, { planOnly: true })),
    );
    const button = (text, within = document) =>
        [...within.querySelectorAll('[role="button"],[role="tab"],button')].find(
          (b) => (b.getAttribute("aria-label") ?? b.textContent.replace(/\s+/g, " ").trim()) === text,
        ),
      by = (label) => document.querySelector(`[aria-label="${label}"]`);
    const click = async (node) => {
      assert.ok(node, "the expected editor control is present");
      await act(async () => node.click());
    };
    const route = action => act(async () => routeMenuAction(action));
    const details = async () => { await click(button("Test")); await click(button("Detailed Tools")); };
    const startDoc = layout.getState().doc;
    await click(button("Build"));
    await click(button("Scene Kits"));
    await click(button("Pick on plan"));
    const scenePlan = by("Map plan");
    const [left, top, width, height] = scenePlan.getAttribute("viewBox").split(" ").map(Number);
    scenePlan.getBoundingClientRect = () => ({ left: 0, top: 0, width, height });
    await act(async () => scenePlan.dispatchEvent(new window.MouseEvent("pointerdown", {
      bubbles: true, cancelable: true, button: 0, clientX: 24 - left, clientY: -18 - top,
    })));
    await click(button("Preview on plan"));
    assert.equal(layout.getState().doc, startDoc);
    assert.ok(by("Scene placement preview"));
    await click(button("Adjust placement"));
    assert.ok(!by("Scene placement preview"));
    await click(button("Preview on plan"));
    await click(button("Place scene"));
    const group = layout.getState().doc.groups.at(-1);
    assert.equal(group.name, "Fountain garden");
    assert.equal(group.objectIds.length, 8);
    assert.equal(layout.getState().doc.objects[0].position[0], 24);
    assert.equal(layout.getState().doc.objects[0].position[2], -18);
    await click(by("Undo")); assert.deepEqual(layout.getState().doc, startDoc);
    await click(by("Redo")); assert.equal(layout.getState().doc.groups.at(-1).id, group.id);
    await click(button("Build"));
    await click(button("Scene Kits"));
    const scenes = document.querySelector(".ww-route select");
    await act(async () => { scenes.value = "group:" + group.id; scenes.dispatchEvent(new window.Event("change", { bubbles: true })); });
    await click(button("Preview on plan"));
    await click(button("Place copy"));
    assert.equal(layout.getState().doc.objects.length, 16);
    await click(by("Undo"));
    await click(by("Undo"));
    const revision=layout.getState().cameraRevision;
    await click(by("Fit current area"));assert.equal(layout.getState().cameraRevision,revision+1);
    await details();
    await click(by("Pan view"));assert.equal(layout.getState().navigation,"pan");
    await click(by("Move tool"));assert.equal(layout.getState().navigation,"orbit");assert.equal(layout.getState().tool,"translate");
    await click(by("Select tool"));
    await click(button("Connect"));
    await click(button("Bridges"));
    await click(button("Stone bridge · 120 m"));
    await click(button("Place Here"));
    assert.equal(layout.getState().doc.objects.length, 1);
    assert.equal(layout.getState().doc.objects[0].piece, "kit-stone_bridge_120m");
    assert.equal(layout.getState().doc.objects[0].position[1], source.surface.road_y);
    assert.equal(canDrive(), false);
    await click(button("Done"));
    const id = layout.getState().selected;
    assert.ok(id);
    await details();
    const input = by("Position X");
    await act(async () => {
      input.focus();
      input.value = "8.5";
      input.blur();
    });
    assert.equal(layout.getState().doc.objects[0].position[0], 8.5);
    const lock = [...document.querySelectorAll("label")].find(label => label.textContent.includes("Lock this piece"))?.querySelector("input");
    await click(lock);
    assert.equal(layout.getState().doc.objects[0].locked, true);
    assert.equal(by("Position X").disabled, true);
    assert.equal(button("Delete").disabled, true);
    await click(lock);
    assert.equal(layout.getState().doc.objects[0].locked, false);
    await click(button("Duplicate"));
    assert.equal(layout.getState().doc.objects.length, 2);
    await click(by("Undo"));
    assert.equal(layout.getState().doc.objects.length, 1);
    await click(by("Redo"));
    assert.equal(layout.getState().doc.objects.length, 2);
    assert.ok(document.querySelector("#world-inspector"));
    await click(by("Save"));
    await route("back");
    assert.equal(document.querySelector("#world-inspector"), null);
    assert.equal(ui.getState().screen, "world_builder");
    assert.equal(
      JSON.parse(localStorage.getItem(`avenlab-layout-v1:${source.map_id}`))
        .objects.length,
      2,
    );
    const selected = layout.getState().selected;
    for (const tab of ["Items", "Shop", "Build"]) {
      await route("previous_tab");
      assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, tab);
      assert.equal(layout.getState().selected, selected, "shoulder navigation changes sections without selecting another object");
    }
    await details();
    await click(button("scene"));
    const original = layout.getState().doc.objects.find(object => object.id === id);
    const sceneItem = [...document.querySelectorAll(".le-scene-list button")].find(element => element.querySelector("span:nth-of-type(2)")?.textContent === original.name);
    await click(sceneItem);
    assert.equal(layout.getState().selected, id, "the scene list selects the original placed object");
    const beforeNudge = layout
      .getState()
      .doc.objects.find((o) => o.id === layout.getState().selected).position[0];
    await act(async () => {
      by("Increase Position X").focus();
      routeMenuAction("activate");
    });
    assert.equal(
      layout
        .getState()
        .doc.objects.find((o) => o.id === layout.getState().selected)
        .position[0],
      beforeNudge + 0.5,
    );
    await click(button("snapping"));
    await act(async () => {
      by("Grid snap").focus();
      routeMenuAction("right");
    });
    assert.equal(layout.getState().snap, 1);
    await act(async () => routeMenuAction("left"));
    assert.equal(layout.getState().snap, 0.5);
    await click(button("selection"));
    await act(async () => {
      button("Duplicate").focus();
      routeMenuAction("activate");
    });
    assert.equal(layout.getState().doc.objects.length, 3);
    assert.equal(world.getState().map, live);
    await route("back");
    assert.equal(document.querySelector("#world-inspector"), null);
    await route("back");
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, "World");
    await route("back");
    assert.equal(projects.getState().view, "projects", "Back returns to projects before leaving authoring");
    assert.equal(world.getState().map, live);
    await route("back");
    assert.equal(ui.getState().screen, "main");
    assert.equal(world.getState().map, live);
    assert.ok(requests.every(path => path === "/world-builder/catalog.json"), "local editing never requests a live physics update");
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, value] of old) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  }
});
