import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import {
  emptyLayout, layoutJSON, parseLayoutText, updatePiece,
} from "../src/worldBuilder/document/layoutDocument.ts";
import {
  LOFT_INTERIOR_13, detailedLoftPlacements, loftInterior13Assets,
  loftInterior13Role, missingLoftInterior13Assets,
} from "../src/worldBuilder/models/loftInterior13.ts";
import { placeSceneKit, sceneTemplate } from "../src/worldBuilder/generation/sceneKits.ts";

const blank = () => emptyLayout("loft_interior_13_review");
const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test("the measured loft places separate furnishings at their authored floor levels", () => {
  const template = sceneTemplate(blank(), LOFT_INTERIOR_13);
  assert.ok(template.objects.length >= 10, "the loft must not become a single frozen visual model");
  const source = structuredClone(template.objects);
  const authoredYaw = id => source.find(o => o.id === id).yaw;
  near(authoredYaw("loft13-sofa-a"), -90, .00001);
  near(Math.abs(authoredYaw("loft13-sofa-b")), 180, .00001);
  near(authoredYaw("loft13-dining-chair-3"), 90, .00001);
  const first = placeSceneKit(blank(), LOFT_INTERIOR_13, null, [30, 8, -20], 90);
  assert.equal(first.layout.repeat, false);
  assert.equal(first.layout.ground, false);
  const second = placeSceneKit(first.layout, LOFT_INTERIOR_13, null, [-30, 2, 20], -90);
  assert.equal(new Set(second.layout.objects.map(o => o.id)).size, second.layout.objects.length);
  for (const [index, original] of source.entries()) {
    const placed = first.layout.objects[index];
    assert.equal(placed.id, first.groupId + "-" + original.id);
    near(placed.position[0], 30 + original.position[2]);
    near(placed.position[1], 8 + original.position[1]);
    near(placed.position[2], -20 - original.position[0]);
    assert.deepEqual(placed.model, original.model);
    assert.equal(placed.locked, false);
    assert.ok(placed.model.source_sha256.match(/^[a-f0-9]{64}$/));
  }
  assert.deepEqual(parseLayoutText(layoutJSON(second.layout)), second.layout);
  assert.deepEqual(sceneTemplate(blank(), LOFT_INTERIOR_13).objects, source, "placement leaves the reusable source unchanged");

  const furniture = first.layout.objects.find(o => /sofa|armchair/i.test(o.name));
  assert.ok(furniture);
  const moved = updatePiece(first.layout, furniture.id, { position: [34, furniture.position[1], -18], yaw: 45 });
  assert.deepEqual(parseLayoutText(layoutJSON(moved)), moved);
  assert.deepEqual(moved.objects.filter(o => o.id !== furniture.id), first.layout.objects.filter(o => o.id !== furniture.id));
});

test("all nearby loft pieces draw together without taking the street prefab budget", () => {
  const room = sceneTemplate(blank(), LOFT_INTERIOR_13).objects.map((o, i) => ({ id: o.id, asset: o.model.asset, distance: i / 2 }));
  const candidates = [{ id: "closer-garage", asset: "selection_garage", distance: 0 }, ...room];
  assert.deepEqual(new Set(detailedLoftPlacements(candidates, "auto")), new Set(room.map(o => o.id)));
  assert.deepEqual(detailedLoftPlacements(candidates, "low"), []);
  const distant = { id: "departing-chair", asset: room[0].asset, distance: 45 };
  assert.deepEqual(detailedLoftPlacements([distant], "high"), []);
  assert.deepEqual(detailedLoftPlacements([distant], "high", new Set([distant.id])), [distant.id]);
  assert.deepEqual(detailedLoftPlacements([{ ...distant, distance: 51 }], "high", new Set([distant.id])), []);
  assert.equal(detailedLoftPlacements(Array.from({ length: 100 }, (_, i) => ({ ...room[0], id: "repeated-" + i, distance: i / 10 })), "high").length, 48);
});

test("uninstalled loft art is unavailable and shell masks follow explicit exported roles", () => {
  assert.equal(missingLoftInterior13Assets(() => false).length, loftInterior13Assets.length);
  assert.deepEqual(missingLoftInterior13Assets(() => true), []);
  const missing = loftInterior13Assets[0];
  assert.deepEqual(missingLoftInterior13Assets(url => url !== missing.lods[0].url).map(a => a.id), [missing.id]);
  for (const role of ["floor", "walls", "roof", "details"]) assert.equal(loftInterior13Role(role), role);
  for (const unrelated of [undefined, "roof-detail", "door", 1, {}]) assert.equal(loftInterior13Role(unrelated), "details");
});

test("the real editor saves and reopens a moved loft sofa, and unavailable staging art blocks placement", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  const server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    esbuild: { jsx: "automatic" }, optimizeDeps: { noDiscovery: true },
    // This fixture exercises controls and persistence, not styling or images.
    plugins: [{ name: "loft-controls-without-css", enforce: "pre", load: id => id.endsWith(".css") ? "" : undefined }],
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "without-loft", paths: {} }) },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
  });
  let root;
  try {
    const { useLayoutStore: layout, layoutStorageKey } = await server.ssrLoadModule("/src/worldBuilder/state/layoutStore.ts");
    await layout.getState().initialize(blank().map_id, blank());
    layout.getState().commit(placeSceneKit(blank(), LOFT_INTERIOR_13, null, [0, 0, 0]).layout);
    const sofa = layout.getState().doc.objects.find(o => /sofa/i.test(o.name));
    assert.ok(sofa);
    layout.getState().select(sofa.id);
    layout.getState().update({ position: [sofa.position[0] + .8, sofa.position[1], sofa.position[2] - .4], yaw: 30 });
    const edited = structuredClone(layout.getState().doc);
    assert.equal(await layout.getState().save(), true);
    assert.deepEqual(parseLayoutText(localStorage.getItem(layoutStorageKey(edited.map_id))), edited);
    layout.setState({ doc: null, saved: null, selected: null });
    await layout.getState().initialize(edited.map_id, blank());
    assert.deepEqual(layout.getState().doc, edited, "reopening restores the saved furniture transform and model revision");

    const { SceneKitPlacement } = await server.ssrLoadModule("/src/worldBuilder/panels/SceneKitPlacement.tsx");
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(SceneKitPlacement, { base: edited, parentId: null, enter: () => {} })));
    const select = document.querySelector("select");
    await act(async () => { select.value = LOFT_INTERIOR_13; select.dispatchEvent(new Event("change", { bubbles: true })); });
    assert.match(document.body.textContent, /Loft Interior 13 is awaiting its model pack/);
    const preview = [...document.querySelectorAll('[role="button"]')].find(button => button.textContent === "Preview on plan");
    assert.equal(preview?.getAttribute("aria-disabled"), "true", "missing installed assets must prevent an apparent usable placement");
    await act(async () => preview.click());
    assert.deepEqual(layout.getState().doc, edited);
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close(); dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
