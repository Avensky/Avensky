import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

test("project UI waits for durable writes and keeps failed work recoverable", async t => {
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

    await t.test("rename holds the details page through commit and preserves input after abort", async () => {
      await click("Archive");
      await click("Details for Before rename");
      await typeName("Renamed after commit");
      const saved = layout.getState().saved;
      database.holdWrites();
      await click("Save Name");
      await database.waitForPendingWrite();
      assert.equal(heading(), "Draft details");
      assert.equal(document.querySelector(".ww-project-panel").getAttribute("aria-busy"), "true");
      assert.equal(document.querySelector(".ww-project-scroll").hasAttribute("inert"), true);
      assert.match(document.querySelector(".ww-panel-status").textContent, /Saving name/);
      assert.equal(persisted(initial.id).project.name, "Before rename");
      assert.equal(layout.getState().saved, saved, "a successful write request has not committed the snapshot yet");
      await click("Save Name");
      await release(quota());
      assert.equal(heading(), "Draft details");
      assert.equal(document.querySelector(".ww-field input").value, "Renamed after commit");
      assert.equal(document.querySelector(".ww-project-panel").getAttribute("aria-busy"), "false");
      assert.match(document.querySelector(".ww-panel-status").textContent, /Device storage is full/);
      assert.equal((await readWorldProject(initial.id)).project.name, "Before rename", "repeated activation did not queue a second save after the abort");
      database.holdWrites();
      await click("Save Name");
      await database.waitForPendingWrite();
      assert.equal(heading(), "Draft details");
      await release();
      assert.equal(heading(), "Archived maps");
      assert.equal((await readWorldProject(initial.id)).project.name, "Renamed after commit");
      assert.ok(named("Open Renamed after commit"));
    });

    await t.test("delete stays on its confirmation until commit and a failed delete keeps the draft", async () => {
      await click("Details for Renamed after commit");
      await click("Delete Device Draft");
      database.holdWrites();
      await click("Delete Draft");
      await database.waitForPendingWrite();
      assert.equal(heading(), "Delete draft?");
      assert.equal(projects.getState().projects.length, 1);
      assert.ok(persisted(initial.id).document);
      await release(quota());
      assert.equal(heading(), "Delete draft?");
      assert.equal(projects.getState().projects.length, 1);
      assert.ok(named("Keep Draft"));
      assert.match(document.querySelector(".ww-panel-status").textContent, /Device storage is full/);
      database.holdWrites();
      await click("Delete Draft");
      await database.waitForPendingWrite();
      await release();
      assert.equal(heading(), "Archived maps");
      assert.equal(projects.getState().projects.length, 0);
      assert.equal(projects.getState().activeProjectId, null);
      await assert.rejects(readWorldProject(initial.id), /no longer saved/);
    });

    let editing;
    await t.test("Save stays pending through commit and cannot mark a newer edit as saved", async () => {
      await act(async () => { editing = await actions.createWorldProject({ name: "Save baseline", source: installedSource, template: "installed" }); });
      await flush();
      const baseline = layout.getState().saved;
      await act(async () => layout.getState().commit({ ...layout.getState().doc, title: "First snapshot" }, "Layout updated."));
      const first = layout.getState().doc;
      database.holdWrites();
      await click("Save");
      await database.waitForPendingWrite();
      assert.equal(named("Save").getAttribute("aria-disabled"), "true");
      assert.match(document.querySelector(".ww-panel-heading small").textContent, /SAVING DRAFT/);
      assert.equal(layout.getState().saved, baseline);
      assert.equal(persisted(editing.id).project.name, "Save baseline");
      await act(async () => layout.getState().commit({ ...layout.getState().doc, title: "Newer snapshot" }, "Layout updated."));
      const newer = layout.getState().doc;
      await release();
      assert.equal(layout.getState().saved, first);
      assert.equal(layout.getState().doc, newer);
      assert.equal((await readWorldProject(editing.id)).project.name, "First snapshot");
      assert.match(document.querySelector(".ww-panel-heading small").textContent, /EDITING/);
      assert.notEqual(named("Save").getAttribute("aria-disabled"), "true");
      await click("Save");
      await flush();
      assert.equal(layout.getState().saved, newer);
      assert.equal((await readWorldProject(editing.id)).project.name, "Newer snapshot");
    });

    await t.test("Back waits for a save and leaves a failed draft open for retry", async () => {
      const saved = layout.getState().saved;
      await act(async () => layout.getState().commit({ ...layout.getState().doc, title: "Retained on Back" }, "Layout updated."));
      const dirty = layout.getState().doc;
      database.holdWrites();
      await click("Back one world editing level");
      await database.waitForPendingWrite();
      assert.equal(projects.getState().view, "editor");
      assert.equal(document.querySelector(".ww-panel").getAttribute("aria-busy"), "true");
      assert.equal(document.querySelector(".ww-panel").hasAttribute("inert"), true);
      assert.equal(layout.getState().saved, saved);
      await act(async () => window.dispatchEvent(new dom.window.CustomEvent("avenlab:panel-action", { detail: "back" })));
      await release(quota());
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc, dirty);
      assert.equal(layout.getState().saved, saved);
      assert.equal(document.querySelector(".ww-panel").hasAttribute("inert"), false);
      assert.ok(named("Read editor update"));
      assert.equal((await readWorldProject(editing.id)).project.name, "Newer snapshot");
      database.holdWrites();
      await click("Back one world editing level");
      await database.waitForPendingWrite();
      assert.equal(projects.getState().view, "editor");
      await release();
      await flush();
      assert.equal(projects.getState().view, "projects");
      assert.equal(heading(), "My world");
      assert.equal((await readWorldProject(editing.id)).project.name, "Retained on Back");
    });

    await t.test("a template response after leaving the picker cannot start a fresh create", async () => {
      await click("Archive");
      await click("Map templates");
      await click("Async Test");
      await typeName("Late template");
      let finishTemplate;
      templateText = new Promise(resolve => { finishTemplate = resolve; });
      const before = projects.getState().projects.map(project => project.id);
      const selected = projects.getState().activeProjectId;
      await click(named("Create local draft", document.querySelector("form")));
      assert.equal(document.querySelector(".ww-project-panel").getAttribute("aria-busy"), "true");
      await act(async () => { root.render(null); ui.setState({ screen: "main", overlay: null }); });
      await act(async () => { finishTemplate(JSON.stringify(installedSource)); await tick(); });
      assert.deepEqual(projects.getState().projects.map(project => project.id), before);
      assert.equal(projects.getState().activeProjectId, selected);
      assert.equal(projects.getState().view, "projects");
      assert.equal(ui.getState().screen, "main");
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
