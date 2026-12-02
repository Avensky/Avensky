import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h, StrictMode } from "react";
import { createServer } from "vite";

test("the actual project picker preserves failed creates, retries storage, and previews its chosen template", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  let installedSource;
  const requests = [];
  const fetchTemplate = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    requests.push(path);
    if (path === "/world-builder/catalog.json") return { ok: true, json: async () => ({ maps: [
      { map_id: "harbor_loop", file: "harbor_loop_colliders.json", name: "Harbor Loop", desc: "Harbor test area" },
      { map_id: "plain_test", file: "plain_test_colliders.json", name: "Plain Test", desc: "Open ground" },
    ] }) };
    if (path === "/world-builder/plain_test_colliders.json") return {
      ok: true, json: async () => structuredClone(installedSource), text: async () => JSON.stringify(installedSource),
    };
    throw Error("Unexpected request: " + path);
  };
  class OffscreenObserver { observe() {} unobserve() {} disconnect() {} }
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, IntersectionObserver: OffscreenObserver, fetch: fetchTemplate,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest("[hidden]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)];
  };
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { WorldBuilderPanel } = await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const { useWorldProjectStore: projects, readWorldProject } = await load("worldBuilder/state/worldProjectStore.ts");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { emptyLayout, addPiece } = await load("worldBuilder/document/layoutDocument.ts");
    const actions = await load("worldBuilder/state/builderActions.ts");
    // Exercise the production storage namespace and installed-template fetch;
    // no configurePreviewStorage or embedded Harbor source masks either path.
    actions.configureBuilderMapSources([]);
    installedSource = {
      schema_version: 2, map_id: "plain_test",
      coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
      cell: [200, 200], surface: { road_y: 0 },
      layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
      visuals: [], roads: [], buildings: [],
      authored_layout: { ...addPiece(emptyLayout("plain_test"), "wall", [5, 0, 5]), base: "replace", repeat: false },
    };
    ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(StrictMode, null, h(WorldBuilderPanel))));
    const named = (name, within = document) => [...within.querySelectorAll('[role="button"],[role="tab"],button')]
      .find(element => (element.getAttribute("aria-label") ?? element.textContent.replace(/\s+/g, " ").trim()) === name);
    const click = async element => {
      assert.ok(element, "the requested control exists");
      assert.notEqual(element.getAttribute("aria-disabled"), "true");
      await act(async () => element.click());
    };
    const type = async value => {
      const input = document.querySelector("form input");
      assert.ok(input);
      await act(async () => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(input, value);
        input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      });
    };
    const create = () => click(named("Create World", document.querySelector("form")));
    const backToProjects = () => act(async () => { assert.equal(await actions.returnToWorldProjects(), true); });
    let firstId;
    await t.test("Harbor creates in the ordinary namespace, and quota/security failures retain the form and older drafts", async () => {
      await click(named("Create World")); await type("Kept Harbor"); await create();
      firstId = projects.getState().activeProjectId;
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc.map_id, "harbor_loop");
      assert.ok(localStorage.getItem("avenlab-world-project-v1:" + firstId), "normal application storage owns the draft");
      await backToProjects(); await click(named("Create World")); await type("Retry Harbor");
      const saved = localStorage.getItem("avenlab-world-project-v1:" + firstId);
      const prototype = dom.window.Storage.prototype, original = prototype.setItem;
      try {
        for (const [name, message] of [["QuotaExceededError", /Device storage is full/], ["SecurityError", /browser is blocking device storage/]]) {
          prototype.setItem = () => { throw new dom.window.DOMException("Low-level browser message", name); };
          await create();
          assert.equal(projects.getState().view, "projects");
          assert.equal(projects.getState().projects.length, 1);
          assert.equal(document.querySelector("form input").value, "Retry Harbor");
          assert.match(document.querySelector(".ww-panel-status").textContent, message);
          assert.ok(localStorage.getItem("avenlab-world-project-v1:" + firstId) === saved, "failed creates leave older saved bytes unchanged");
        }
      } finally { prototype.setItem = original; }
      await create();
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc.title, "Retry Harbor");
      assert.notEqual(projects.getState().activeProjectId, firstId);
      assert.equal(projects.getState().projects.length, 2);
      assert.equal((await readWorldProject(firstId)).project.name, "Kept Harbor");
    });
    await t.test("an installed template gets its own preview and opens independently of Harbor", async () => {
      await backToProjects(); await click(named("Library")); await click(named("Plain Test"));
      const form = document.querySelector("form");
      assert.ok(form.querySelector('[aria-label="Environment portrait: Plain Test"]'));
      assert.equal(form.querySelector('img[src*="harbor-loop"]'), null);
      await type("Plain workspace"); await create();
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc.map_id, "plain_test");
      assert.equal(layout.getState().doc.title, "Plain workspace");
      assert.ok(requests.includes("/world-builder/plain_test_colliders.json"));
      await act(async () => actions.openWorldProject(firstId));
      assert.equal(layout.getState().doc.map_id, "harbor_loop");
      assert.equal(layout.getState().doc.title, "Kept Harbor");
      assert.equal(projects.getState().projects.length, 3);
    });
  } finally {
    await act(async () => root?.unmount());
    await vite?.close(); dom.window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});
