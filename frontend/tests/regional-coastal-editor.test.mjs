import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";

test("coastal route editor preserves drafts and applies only the original verified course", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const database = createProjectIndexedDB(), previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage, indexedDB: database.factory, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  const vite = await createServer({ appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false } });
  let root;
  try {
    const load = path => vite.ssrLoadModule("/src/" + path);
    const route = await load("worldBuilder/state/coastalRoutePilot.ts");
    const { map, report } = await route.prepareCoastalRoutePilot();
    const sealedBefore = JSON.stringify(map);
    const actions = await load("worldBuilder/state/builderActions.ts");
    const { useWorldProjectStore: projects, readWorldProject, activateWorldProject } = await load("worldBuilder/state/worldProjectStore.ts");
    const { useBuilderStore: builder } = await load("worldBuilder/state/builderStore.ts");
    const { useLayoutStore: layout } = await load("worldBuilder/state/layoutStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useWorldCatalog: catalog } = await load("store/selection/worldCatalog.ts");
    const { useAlphaStore: alpha } = await load("store/alpha/alphaStore.ts");
    const { useSelectionStore: selection } = await load("store/selection/selectionStore.ts");
    const client = await load("net/socialClient.ts"), requests = [];
    let deferApply = false, rejectApply = false;
    client.setSocialConnection({ readyState: 1, send: body => {
      const message = JSON.parse(body); requests.push(message);
      if (deferApply) return;
      queueMicrotask(() => client.receiveSocialResult({ request_id: message.request_id,
        ok: !(rejectApply && message.action === "editor_apply"), message: "Route was rejected.",
        data: message.action === "editor_document_get" ? { document: map } : {} }));
    }});
    social.setState({ view: { maps: [map.map_id], worlds: [], alpha: { active: null } } });
    catalog.setState({ installed: [{ id: map.map_id, name: "Installed route test" }],
      maps: [{ id: map.map_id, name: "Installed route test" }], ready: true });
    ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
    const original = await actions.createWorldProject({ name: "Owner's existing draft", source: route.editableCoastalRoute(map) });
    const originalDocument = JSON.stringify((await readWorldProject(original.id)).document);

    await t.test("preview explains original-course drive and editable-copy testing", async () => {
      const { createRoot } = await import("react-dom/client");
      const { CoastalRoutePilot } = await load("worldBuilder/panels/CoastalRoutePilot.tsx");
      root = createRoot(document.getElementById("root"));
      const selected = [];
      await act(async () => root.render(h(CoastalRoutePilot, { action: async (mode, source) => selected.push({ mode, source }) })));
      assert.match(document.body.textContent, /Drive uses the original course/);
      assert.match(document.body.textContent, /Test & Save to drive your edits/);
      assert.match(document.body.textContent, new RegExp(report.maxGradePercent.toFixed(1).replace(".", "\\.") + "%"));
      const button = label => [...document.querySelectorAll('[role="button"],button')]
        .find(control => control.textContent.trim() === label);
      await act(async () => button("Create editable draft").click());
      await act(async () => button("Drive verified route").click());
      assert.deepEqual(selected.map(value => value.mode), ["draft", "drive"]);
      assert.ok(selected.every(value => value.source === map));
      await act(async () => root.unmount()); root = null;
    });

    let pilotId;
    await t.test("setup preserves the source draft and uses existing editor admission", async () => {
      await route.driveVerifiedCoastalRoute(map);
      pilotId = projects.getState().activeProjectId;
      assert.notEqual(pilotId, original.id);
      assert.equal(builder.getState().doc.regional_manifest, undefined);
      assert.equal((await readWorldProject(pilotId)).document.regional_manifest, undefined);
      assert.equal(JSON.stringify((await readWorldProject(original.id)).document), originalDocument);
      assert.equal(ui.getState().screen, "mode_select");
      assert.equal(alpha.getState().mode, "editor");
      assert.equal(selection.getState().getSelectedMap().id, map.map_id);
      assert.equal(requests.length, 0, "setup cannot apply without an admitted editor slot");
      assert.equal(route.resumeCoastalRoutePilot(pilotId), false);
      social.setState({ view: { maps: [map.map_id], worlds: [], alpha: { active: { mode: "editor" } } } });
      ui.setState({ screen: "sandbox", overlay: "world_builder" });
      assert.equal(route.resumeCoastalRoutePilot(pilotId), true);
      assert.equal(route.resumeCoastalRoutePilot(pilotId), false, "the setup return is consumed once");
    });

    await t.test("verified drive reuses an untouched local copy and never targets a saved world", async () => {
      await route.driveVerifiedCoastalRoute(map);
      assert.equal(projects.getState().activeProjectId, pilotId);
      assert.equal(projects.getState().projects.length, 2, "retrying an unchanged route does not duplicate projects");
      const request = requests.at(-1);
      assert.equal(request.action, "editor_apply");
      assert.equal(request.world_id, undefined);
      assert.equal(JSON.stringify(request.document), sealedBefore);
      assert.equal(builder.getState().doc.regional_manifest, undefined);
      assert.equal(ui.getState().overlay, null);
    });

    await t.test("editing the local copy cannot invalidate the sealed preset", async () => {
      ui.setState({ screen: "sandbox", overlay: "world_builder" });
      layout.getState().commit({ ...layout.getState().doc, title: "Owner's coastal revision" });
      const { applyEditorDraft } = await load("game/alpha/applyEditorDraft.ts");
      await applyEditorDraft();
      assert.equal(requests.at(-1).document.regional_manifest, undefined);
      assert.equal(requests.at(-1).document.authored_layout.title, "Owner's coastal revision");
      assert.equal(JSON.stringify(map), sealedBefore);
      await route.driveVerifiedCoastalRoute(map);
      assert.notEqual(projects.getState().activeProjectId, pilotId, "an edited copy is retained before opening the original course");
      assert.equal((await readWorldProject(pilotId)).document.authored_layout.title, "Owner's coastal revision");
      assert.equal(JSON.stringify(requests.at(-1).document), sealedBefore);
    });

    await t.test("a late apply response cannot close a newer project", async () => {
      ui.setState({ screen: "sandbox", overlay: "world_builder" });
      deferApply = true;
      const before = requests.length;
      const driving = route.driveVerifiedCoastalRoute(map);
      for (let i = 0; requests.length === before && i < 30; i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(requests.length, before + 1);
      const pending = requests.at(-1);
      const newer = await actions.createWorldProject({ name: "Another owner draft", source: route.editableCoastalRoute(map) });
      client.receiveSocialResult({ request_id: pending.request_id, ok: true, data: {} });
      await driving;
      assert.equal(projects.getState().activeProjectId, newer.id);
      assert.equal(ui.getState().overlay, "world_builder");
      assert.equal(JSON.stringify(map), sealedBefore);
    });

    await t.test("a rejected verified drive stays visible after opening its local project", async () => {
      deferApply = false; rejectApply = true;
      const previousProject = projects.getState().activeProjectId;
      await assert.rejects(route.driveVerifiedCoastalRoute(map), /Route was rejected/);
      assert.notEqual(projects.getState().activeProjectId, previousProject);
      assert.equal(layout.getState().status, "Route was rejected.");
      assert.equal(ui.getState().overlay, "world_builder");
      assert.equal(builder.getState().doc.regional_manifest, undefined);
      rejectApply = false;
    });

    await t.test("reopening after a refresh and importing the preset produce editable copies", async () => {
      deferApply = false;
      const { useWorldStore: world } = await load("store/world/worldStore.ts");
      const { coastalRouteForAuthoring } = await load("worldBuilder/document/coastalRouteDraft.ts");
      activateWorldProject(null);
      builder.setState({ doc: null, saved: null, projectId: null, past: [], future: [] });
      layout.setState({ doc: null, saved: null, projectId: null, past: [], future: [] });
      world.setState({ map: { map_id: map.map_id, chunks: [], collider_chunks: [] } });
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
      await actions.openWorldBuilder();
      assert.equal(requests.at(-1).action, "editor_document_get");
      assert.equal(builder.getState().doc.map_id, map.map_id);
      assert.equal(builder.getState().doc.regional_manifest, undefined);
      assert.equal(JSON.stringify(map), sealedBefore, "opening the editor leaves the verified runtime source unchanged");
      builder.getState().commit(map);
      assert.equal(builder.getState().doc.regional_manifest, undefined, "the existing JSON import/commit path also creates an editable copy");
      const other = { ...map, regional_manifest: { ...map.regional_manifest, world_id: "other-regional-world" } };
      assert.equal(coastalRouteForAuthoring(other), other, "unrelated regional worlds retain their manifest and identity");
    });
    client.setSocialConnection(null);
  } finally {
    if (root) await act(async () => root.unmount());
    await vite.close(); dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
