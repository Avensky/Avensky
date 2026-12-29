import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

test("Regression for the new street controls inside the existing project UI", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const database = createProjectIndexedDB();
  let installedSource, templateText;
  const fetchTemplate = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    if (path === "/world-builder/catalog.json") return { ok: true, json: async () => ({ maps: [
      { map_id: "async_test", file: "async_test_colliders.json", name: "Async Test", desc: "Small persistence fixture" },
    ] }) };
    if (path === "/world-builder/async_test_colliders.json") return {
      ok: true, json: async () => structuredClone(installedSource),
      text: () => templateText ?? Promise.resolve(JSON.stringify(installedSource)),
    };
    throw Error("Unexpected request: " + path);
  };
  class OffscreenObserver { observe() {} unobserve() {} disconnect() {} }
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, indexedDB: database.factory,
    IntersectionObserver: OffscreenObserver, fetch: fetchTemplate,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest("[hidden]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)];
  };
  let vite, root;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const flush = () => act(async () => { await tick(); });
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { WorldBuilderPanel } = await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const { useWorldProjectStore: projects, readWorldProject } = await load("worldBuilder/state/worldProjectStore.ts");
    const { worldProjectStorageKey } = await load("worldBuilder/state/worldProjectStorage.ts");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { emptyLayout, addPiece } = await load("worldBuilder/document/layoutDocument.ts");
    const actions = await load("worldBuilder/state/builderActions.ts");
    installedSource = {
      schema_version: 2, map_id: "async_test",
      coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
      cell: [200, 200], surface: { road_y: 0 },
      layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
      visuals: [], roads: [], buildings: [],
      authored_layout: { ...addPiece(emptyLayout("async_test"), "wall", [5, 0, 5]), base: "replace", repeat: false },
    };
    actions.configureBuilderMapSources([]);
    ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
    const initial = await actions.createWorldProject({ name: "Before rename", source: installedSource, template: "installed" });
    assert.equal(await actions.returnToWorldProjects(), true);
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(WorldBuilderPanel)));
    await flush();
    const named = (name, within = document) => [...within.querySelectorAll('[role="button"],[role="tab"],button')]
      .find(element => (element.getAttribute("aria-label") ?? element.textContent.replace(/\s+/g, " ").trim()) === name);
    const click = async name => {
      const element = typeof name === "string" ? named(name) : name;
      assert.ok(element, "expected control: " + name);
      await act(async () => element.click());
    };
    const typeName = async value => {
      const input = document.querySelector(".ww-field input");
      assert.ok(input);
      await act(async () => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(input, value);
        input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      });
    };
    const heading = () => document.querySelector(".ww-panel-heading h2")?.textContent;
    const persisted = id => database.records.get(worldProjectStorageKey(id));
    const release = error => act(async () => { database.releaseWrites(error); await tick(); });
    const quota = () => new DOMException("Transaction aborted after the write request succeeded", "QuotaExceededError");

    await t.test("World Editor builds and reopens streets with no external game connection",async()=>{
      const waitFor=async ready=>{
        const end=Date.now()+30000;
        while(!ready() && Date.now()<end)await act(async()=>await new Promise(resolve=>setTimeout(resolve,40)));
        assert.ok(ready(),document.body.textContent.slice(-1400));
      };
      if(!named("Real streets · Barrio Logan"))await click("My world");
      await click("Real streets · Barrio Logan");
      await waitFor(()=>named("Build editable streets"));
      assert.match(document.body.textContent,/16 junctions/);
      assert.match(document.body.textContent,/12.22 km/);
      await click("Start on bridge");
      assert.equal(document.querySelectorAll(".ww-real-streets select").length,8);
      await click("Build editable streets");
      await waitFor(()=>projects.getState().view==="editor");
      const id=projects.getState().activeProjectId;
      const stored=persisted(id);
      assert.notEqual(id,initial.id);
      assert.ok(persisted(initial.id).document);
      assert.ok(stored.document);
      assert.equal(stored.project.name,"Barrio Logan and Coronado Bridge");
      assert.ok(JSON.stringify(stored.document).includes("bridge-pier"));
      await act(async()=>{await actions.returnToWorldProjects();});
      await act(async()=>{await actions.openWorldProject(id);});
      assert.equal(projects.getState().activeProjectId,id);
      assert.equal(projects.getState().view,"editor");
      console.log("Reopened the new street draft and preserved the existing draft.");
    });
  } finally {
    database.releaseWrites();
    await act(async () => { root?.unmount(); await tick(); });
    await vite?.close(); dom.window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});
