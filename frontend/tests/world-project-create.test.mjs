import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h, StrictMode } from "react";
import { createServer } from "vite";

test("the standalone project picker saves drafts independently of WebGL and previews its chosen template", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  let installedSource;
  const additionalMaps = [];
  const extraSources = new Map();
  const requests = [];
  const fetchTemplate = async url => {
    const path = new URL(String(url), "http://localhost/").pathname;
    requests.push(path);
    if (path === "/world-builder/catalog.json") return { ok: true, json: async () => ({ maps: [
      { map_id: "harbor_loop", file: "harbor_loop_colliders.json", name: "Harbor Loop", desc: "Harbor test area" },
      { map_id: "plain_test", file: "plain_test_colliders.json", name: "Plain Test", desc: "Open ground" },
      ...additionalMaps,
    ] }) };
    if (path === "/world-builder/plain_test_colliders.json") return {
      ok: true, json: async () => structuredClone(installedSource), text: async () => JSON.stringify(installedSource),
    };
    if (extraSources.has(path)) {
      const source = extraSources.get(path);
      return {ok: true, json: async () => structuredClone(source), text: async () => JSON.stringify(source)};
    }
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
  dom.window.WebGL2RenderingContext = class {};
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.closest("[hidden]") ? [] : [new dom.window.DOMRect(0, 0, 120, 60)];
  };
  let vite, root;
  try {
    const { createRoot } = await import("react-dom/client");
    // Record WebGL requests and simulate a driver failure while exercising the
    // actual standalone picker, editor and device storage.
    vite = await createServer({
      appType: "custom", logLevel: "error",
      server: { middlewareMode: true, hmr: false, ws: false },
      plugins: [{
        name: "world-project-canvas-probe", enforce: "pre",
        resolveId(source, importer) {
          if (source.endsWith("/FullCanvas") && importer?.includes("/worldBuilder/")) return "\0world-project-canvas";
        },
        load(id) {
          if (id === "\0world-project-canvas")
            return `window.canvasLoaded = true;
              export function FullCanvas() {
                window.canvasAttempts++;
                throw Error("WebGL unavailable in fixture");
              }`;
        },
      }],
    });
    const load = path => vite.ssrLoadModule("/src/" + path);
    window.canvasLoaded = false;
    window.canvasAttempts = 0;
    const { StandaloneWorldBuilder } = await load("worldBuilder/panels/StandaloneWorldBuilder.tsx");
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
    const caughtErrors = [];
    root = createRoot(document.getElementById("root"), {
      onCaughtError: error => caughtErrors.push(error.message),
    });
    await act(async () => root.render(h(StrictMode, null, h(StandaloneWorldBuilder))));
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
    const waitFor = async predicate => {
      const deadline = Date.now() + 20_000;
      while (!predicate() && Date.now() < deadline) {
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
      }
      assert.ok(predicate(), "standalone editor reached the requested view");
    };
    const create = () => {
      const form = document.querySelector("form");
      return click(named("Create update draft", form) ?? named("Create local draft", form));
    };
    const backToProjects = async () => {
      await act(async () => { assert.equal(await actions.returnToWorldProjects(), true); });
      await waitFor(() => named("Create update draft"));
    };
    const archivedTemplate = async name => {
      await click(named("Archive"));
      if (named("Map templates").getAttribute("aria-expanded") !== "true") await click(named("Map templates"));
      await click(named(name));
    };
    await waitFor(() => named("Create update draft"));
    let firstId;
    await t.test("Harbor creates in the ordinary namespace, and quota/security failures retain the form and older drafts", async () => {
      assert.equal(window.canvasLoaded, false, "the picker does not load the 3D canvas");
      await archivedTemplate("Harbor Loop");
      assert.equal(document.querySelector("form input").labels[0].textContent, "Draft name");
      assert.equal(window.canvasLoaded, false, "the naming form does not load the 3D canvas");
      await type("Kept Harbor"); await create();
      firstId = projects.getState().activeProjectId;
      await waitFor(() => document.querySelector('svg[aria-label="Map plan"]'));
      assert.ok(window.canvasAttempts > 0, "the editor tried its 3D view before recovering in Plan");
      assert.deepEqual(caughtErrors, ["WebGL unavailable in fixture"]);
      delete window.WebGL2RenderingContext;
      const previousAttempts = window.canvasAttempts;
      assert.equal(projects.getState().view, "editor");
      assert.equal(layout.getState().doc.map_id, "harbor_loop");
      assert.ok(localStorage.getItem("avenlab-world-project-v1:" + firstId), "normal application storage owns the draft");
      await backToProjects(); await archivedTemplate("Harbor Loop"); await type("Retry Harbor");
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
      await waitFor(() => document.querySelector('svg[aria-label="Map plan"]'));
      assert.equal(window.canvasAttempts, previousAttempts, "devices without WebGL open directly in Plan");
      assert.equal(layout.getState().doc.title, "Retry Harbor");
      assert.notEqual(projects.getState().activeProjectId, firstId);
      assert.equal(projects.getState().projects.length, 2);
      assert.equal((await readWorldProject(firstId)).project.name, "Kept Harbor");
    });
    await t.test("an installed template gets its own preview and opens independently of Harbor", async () => {
      await backToProjects(); await archivedTemplate("Plain Test");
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
    await t.test("new drafts prefer the regional map, keep custom names and preserve earlier canal drafts", async () => {
      const { refreshInstalledWorlds } = await load("store/selection/worldCatalog.ts");
      const entries = [
        ["binational_practice", "San Diego–Baja Regional Practice"], ["mini_san_diego", "Mini San Diego"],
        ["harbor_canal_fleet", "Harbor Canal · fleet"], ["harbor_canal_blue", "Harbor Canal · blue"],
        ["harbor_canal_red", "Harbor Canal · red"], ["harbor_canal_fleet_classic", "Harbor Fleet Classic"],
        ["road_precision", "Road precision test"], ["road_jump_lab", "Road & Jump Lab"], ["workshop_yard", "Workshop Yard"],
      ];
      for (const [id, name] of entries) {
        additionalMaps.push({map_id:id, name, desc:name, file:id+"_colliders.json"});
        extraSources.set("/world-builder/"+id+"_colliders.json", {...installedSource, map_id:id,
          authored_layout:{...installedSource.authored_layout,map_id:id,title:name}});
      }
      await backToProjects();
      await act(async () => { await refreshInstalledWorlds(); });
      assert.equal(named("San Diego–Baja Regional Practice"),undefined);
      assert.equal(named("Harbor Canal · fleet"),undefined);
      assert.equal(named("Mini San Diego"),undefined);
      assert.equal(named("Road precision test"),undefined);
      await click(named("Archive"));
      assert.equal(named("Map templates").getAttribute("aria-expanded"),"false");
      assert.equal(named("Harbor Canal · fleet"),undefined,"archived templates begin collapsed");
      await click(named("Map templates"));
      for (const [id,name] of entries) assert.equal(Boolean(named(name)),![
        "harbor_canal_blue", "harbor_canal_red", "harbor_canal_fleet_classic",
      ].includes(id));
      await click(named("My world")); await click(named("Create update draft"));
      const field = document.querySelector("form select"), input=document.querySelector("form input");
      const choose = async id => { await act(async () => {field.value=id; field.dispatchEvent(new dom.window.Event("change",{bubbles:true}));}); };
      assert.equal(field.value,"binational_practice");
      assert.equal(input.value,"San Diego–Baja Regional Practice");
      assert.deepEqual([...field.options].map(o=>o.value),["binational_practice"]);
      assert.ok(document.querySelector('form [aria-label="Environment portrait: San Diego–Baja Regional Practice"]'));
      await click(named("Show archived templates"));
      assert.ok([...field.options].some(o=>o.value==="road_precision"));
      assert.ok(![...field.options].some(o=>o.value==="harbor_canal_blue"));
      await choose("mini_san_diego"); assert.equal(input.value,"Mini San Diego");
      await type("Club fieldwork"); await choose("binational_practice"); assert.equal(input.value,"Club fieldwork");
      await create(); assert.equal(layout.getState().doc.map_id,"binational_practice");
      assert.equal(layout.getState().doc.title,"Club fieldwork");
      const old = extraSources.get("/world-builder/harbor_canal_blue_colliders.json");
      await act(async()=>{await actions.createWorldProject({name:"Old blue marina",source:old,template:"installed"});});
      await backToProjects(); await click(named("Archive")); await click(named("Open Old blue marina"));
      assert.equal(layout.getState().doc.map_id,"harbor_canal_blue");
      assert.equal(layout.getState().doc.title,"Old blue marina");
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
