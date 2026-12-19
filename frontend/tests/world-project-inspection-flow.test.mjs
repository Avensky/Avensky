import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

test("project overview opens exact drafts and keeps inspection and archive actions separate", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const database = createProjectIndexedDB();
  const requests = [];
  const fetchCatalog = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    requests.push(path);
    if (path === "/world-builder/catalog.json") return { ok: true, json: async () => ({ maps: [
      { map_id: "binational_practice", file: "binational_practice_colliders.json", name: "San Diego–Baja", desc: "Regional fixture" },
      { map_id: "road_precision", file: "road_precision_colliders.json", name: "Road precision", desc: "Archived fixture" },
    ] }) };
    throw Error("Unexpected request in project navigation fixture: " + path);
  };
  class OffscreenObserver { observe() {} unobserve() {} disconnect() {} }
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, indexedDB: database.factory,
    IntersectionObserver: OffscreenObserver, fetch: fetchCatalog,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest("[hidden],[inert]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)];
  };
  let vite, root;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const flush = () => act(async () => { await tick(); });
  try {
    const { createRoot } = await import("react-dom/client");
    // Exercise the real project panel, editor and storage in the staging UI.
    // Only the inspection renderer is replaced: GPU output belongs to the
    // model preview tests and device review, not this navigation contract.
    vite = await createServer({
      configFile: false, mode: "staging", appType: "custom", logLevel: "error",
      server: { middlewareMode: true, hmr: false, ws: false },
      // SSR loads only the modules requested below; unrelated standalone HTML
      // previews have separate virtual bundles and need no dependency scan.
      optimizeDeps: { noDiscovery: true, entries: [] },
      esbuild: { jsx: "automatic" }, resolve: { dedupe: ["react", "react-dom", "three"] },
      define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "project-inspection-fixture", paths: {} }) },
      plugins: [{
        name: "project-inspection-render-boundary", enforce: "pre",
        resolveId(source, importer) {
          if (source.endsWith("/StagingModelLibrary") && importer?.includes("/worldBuilder/panels/")) return "\0project-inspection-boundary";
        },
        load(id) {
          if (id === "\0project-inspection-boundary") return `
            import { createElement as h } from "react";
            export default function InspectionBoundary({ embedded, initialPieceId, onClose }) {
              return h("section", { "data-inspection-fixture": "", "data-embedded": String(embedded), "data-initial-item": initialPieceId ?? "" },
                h("h2", null, "Inspect items"),
                h("button", { id: "inspection-close", onClick: onClose }, "Back to My world"));
            }`;
        },
      }],
    });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { WorldBuilderPanel } = await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const { useWorldProjectStore: projects, persistWorldProject, readWorldProject } = await load("worldBuilder/state/worldProjectStore.ts");
    const { makeWorldProject, worldProjectStorageKey } = await load("worldBuilder/state/worldProjectStorage.ts");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useBuilderStore: builder } = await load("worldBuilder/state/builderStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { emptyLayout, addPiece } = await load("worldBuilder/document/layoutDocument.ts");
    const actions = await load("worldBuilder/state/builderActions.ts");
    const source = (mapId, x, revision) => ({
      schema_version: 2, map_id: mapId, source_revision: revision,
      coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
      cell: [200, 200], surface: { road_y: 0 },
      layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
      visuals: [], roads: [], buildings: [],
      authored_layout: { ...addPiece(emptyLayout(mapId), "wall", [x, 0, 5]), base: "replace", repeat: false },
    });
    const currentA = makeWorldProject({ name: "Quay draft", source: source("binational_practice", 11, "quay-source") },
      { id: "inspection-current-a", savedWorldId: 87 });
    const currentB = makeWorldProject({ name: "Hill draft", source: source("binational_practice", 22, "hill-source") },
      { id: "inspection-current-b" });
    const archived = makeWorldProject({ name: "Old road lab", source: source("road_precision", 33, "road-source") },
      { id: "inspection-archived", savedWorldId: 88 });
    actions.configureBuilderMapSources([]);
    ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
    for (const record of [currentA, currentB, archived]) await persistWorldProject(record);
    await actions.openWorldProject(currentA.project.id);
    assert.equal(await actions.returnToWorldProjects(), true);
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(WorldBuilderPanel)));
    await flush();

    const accessibleName = element => {
      if (element.hasAttribute("aria-label")) return element.getAttribute("aria-label");
      const copy = element.cloneNode(true);
      for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
      return copy.textContent.replace(/\s+/g, " ").trim();
    };
    const named = (name, within = document) => [...within.querySelectorAll('[role="button"],[role="tab"],button')]
      .find(element => accessibleName(element) === name);
    const tab = name => [...document.querySelectorAll('[role="tab"]')].find(element => accessibleName(element) === name);
    const click = async name => {
      const control = typeof name === "string" ? named(name) : name;
      assert.ok(control, "expected control: " + name);
      assert.notEqual(control.getAttribute("aria-disabled"), "true");
      assert.equal(control.closest("[hidden],[inert]"), null);
      await act(async () => { control.focus(); control.click(); });
      await flush();
    };
    const waitFor = async predicate => {
      const deadline = Date.now() + 10_000;
      while (!predicate() && Date.now() < deadline) await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
      assert.ok(predicate(), "the requested project view completed");
    };
    const heading = () => document.querySelector(".ww-panel-heading h2")?.textContent;
    const recordBytes = () => JSON.stringify([...database.records].sort(([a], [b]) => a.localeCompare(b)));
    const snapshot = () => ({
      activeProjectId: projects.getState().activeProjectId, activeMapId: projects.getState().activeMapId,
      activeSavedWorldId: projects.getState().activeSavedWorldId, view: projects.getState().view,
      doc: layout.getState().doc, saved: layout.getState().saved, source: builder.getState().doc,
      undo: layout.getState().past, redo: layout.getState().future, records: recordBytes(),
    });
    const unchanged = before => assert.deepEqual(snapshot(), before, "browsing preserves the exact active document, history, identities and saved records");
    const backToOverview = async () => {
      await click("Back one world editing level");
      await waitFor(() => heading() === "My world");
    };

    await t.test("one project click opens the requested same-map draft and its saved-world identity", async () => {
      assert.equal(heading(), "My world");
      assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map(accessibleName), ["My world", "Inspect items", "Districts", "Archive"]);
      for (const control of document.querySelectorAll('[role="tab"]')) {
        assert.ok(control.id && !/\s/.test(control.id), "tab IDs remain valid when labels contain spaces");
      }
      assert.equal(document.querySelector('[role="tabpanel"]').getAttribute("aria-labelledby"), tab("My world").id);
      assert.ok(named("Open Quay draft"));
      assert.ok(named("Open Hill draft"));
      assert.equal(named("Open Old road lab"), undefined, "legacy drafts do not appear in My world");
      await click("Open Hill draft");
      await waitFor(() => projects.getState().view === "editor");
      assert.equal(projects.getState().activeProjectId, currentB.project.id);
      assert.equal(projects.getState().activeSavedWorldId, null);
      assert.equal(layout.getState().doc.objects[0].position[0], 22);
      assert.equal(builder.getState().doc.source_revision, "hill-source");
      await backToOverview();
      await click("Open Quay draft");
      await waitFor(() => projects.getState().view === "editor");
      assert.equal(projects.getState().activeProjectId, currentA.project.id);
      assert.equal(projects.getState().activeSavedWorldId, 87);
      assert.equal(layout.getState().doc.objects[0].position[0], 11);
      assert.equal(builder.getState().doc.source_revision, "quay-source");
      assert.equal((await readWorldProject(currentB.project.id)).document.authored_layout.objects[0].position[0], 22);
      await backToOverview();
    });

    await t.test("inspection tab and mall shortcut are read-only and restore an accessible return target", async () => {
      const before = snapshot();
      await click(tab("Inspect items"));
      await waitFor(() => document.querySelector("[data-inspection-fixture]"));
      assert.equal(document.querySelector("[data-inspection-fixture]").dataset.embedded, "true");
      assert.equal(document.querySelector("[data-inspection-fixture]").dataset.initialItem, "");
      assert.equal(document.querySelector('[role="tabpanel"]').getAttribute("aria-labelledby"), tab("Inspect items").id);
      unchanged(before);
      await click(document.getElementById("inspection-close"));
      await waitFor(() => document.activeElement === tab("My world"));
      assert.equal(heading(), "My world");
      unchanged(before);

      await click("Inspect shopping mall");
      await waitFor(() => document.querySelector("[data-inspection-fixture]"));
      assert.equal(document.querySelector("[data-inspection-fixture]").dataset.initialItem, "prefab-shopping-mall-galleria");
      unchanged(before);
      await act(async () => document.getElementById("inspection-close").dispatchEvent(new dom.window.KeyboardEvent("keydown", {
        key: "Escape", code: "Escape", bubbles: true, cancelable: true,
      })));
      await waitFor(() => document.activeElement === document.getElementById("world-inspect-mall"));
      assert.equal(heading(), "My world");
      unchanged(before);
    });

    await t.test("Archive preserves saved drafts and deletion confirmation protects current-region records", async () => {
      const before = snapshot();
      await click(tab("Archive"));
      assert.equal(heading(), "Archived maps");
      assert.ok(named("Open Old road lab"));
      assert.equal(named("Open Quay draft"), undefined);
      assert.equal(named("Open Hill draft"), undefined);
      assert.equal(named("Map templates").getAttribute("aria-expanded"), "false");
      unchanged(before);
      await click("Open Old road lab");
      await waitFor(() => projects.getState().view === "editor");
      assert.equal(projects.getState().activeProjectId, archived.project.id);
      assert.equal(projects.getState().activeSavedWorldId, 88);
      assert.equal(builder.getState().doc.source_revision, "road-source");
      await backToOverview();
      await click("Open Quay draft");
      await waitFor(() => projects.getState().view === "editor");
      await backToOverview();

      const current = snapshot();
      await click("Details for Quay draft");
      await click("Delete Device Draft");
      assert.equal(heading(), "Delete draft?");
      await waitFor(() => document.activeElement === document.getElementById("world-keep-draft"));
      unchanged(current);
      await click("Keep Draft");
      assert.equal(heading(), "Draft details");
      unchanged(current);
      await click("Back to My world");
      await click(tab("Archive"));
      await click("Delete old drafts");
      assert.equal(heading(), "Delete old drafts?");
      await waitFor(() => document.activeElement === document.getElementById("world-keep-old-drafts"));
      unchanged(current);
      await click("Keep drafts");
      assert.equal(heading(), "Archived maps");
      unchanged(current);
      const kept = [currentA, currentB].map(record => JSON.stringify(database.records.get(worldProjectStorageKey(record.project.id))));
      await click("Delete old drafts");
      await click("Delete archived drafts");
      await waitFor(() => heading() === "Archived maps" && projects.getState().projects.length === 2);
      assert.equal(projects.getState().activeProjectId, currentA.project.id);
      assert.equal(projects.getState().activeSavedWorldId, 87);
      assert.deepEqual(projects.getState().projects.map(project => project.id).sort(), [currentA.project.id, currentB.project.id].sort());
      for (const [index, record] of [currentA, currentB].entries()) {
        assert.equal(JSON.stringify(database.records.get(worldProjectStorageKey(record.project.id))), kept[index]);
      }
      await assert.rejects(readWorldProject(archived.project.id), /no longer saved/);
      assert.equal(layout.getState().doc, current.doc);
      assert.equal(builder.getState().doc, current.source);
      assert.equal(requests.some(path => path !== "/world-builder/catalog.json"), false, "local archive management never calls a shared-world API");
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
