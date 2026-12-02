import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { addPiece, emptyLayout, layoutJSON } from "../src/worldBuilder/document/layoutDocument.ts";
import { parseMapDocument } from "../src/worldBuilder/document/mapDocument.ts";
import {
  listStoredWorldProjects, makeWorldProject, readStoredWorldProject,
  removeStoredWorldProject, updateWorldProjectDocument, worldProjectStorageKey,
  writeStoredWorldProject,
} from "../src/worldBuilder/state/worldProjectStorage.ts";

function source(mapId = "coastal_district") {
  const layout = { ...addPiece(emptyLayout(mapId), "wall", [5, 0, 5]), base: "replace", repeat: false };
  layout.spawns = [
    { id: "spawn-red-start", team: "red", position: [-5, 0, 0], yaw: 90 },
    { id: "spawn-blue-start", team: "blue", position: [5, 0, 0], yaw: -90 },
  ];
  return parseMapDocument({
    schema_version: 2, map_id: mapId,
    coordinate_system: { units: "meters", up_axis: "y", forward_axis: "-z" },
    cell: [200, 200], surface: { road_y: 0 },
    layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
    visuals: [],
    roads: [{ id: "source_road", kind: "road", visual: "", collider: "box", pos: [0, 0, -0.2], rot: [0, 0, 0, 1], half_extents: [10, 10, 0.2] }],
    buildings: [], authored_layout: layout,
    source_revision: "installed-revision-kept-verbatim",
    metadata: { quest_anchor: "workshop-quay", source_signature: "sha256:original-source" },
  });
}

class MemoryStorage {
  values = new Map();
  failWrites = false;
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) {
    if (this.failWrites) throw new DOMException("Storage quota exceeded", "QuotaExceededError");
    this.values.set(key, String(value));
  }
  removeItem(key) { this.values.delete(key); }
}

test("same-map projects have independent atomic documents and retain source metadata", () => {
  const storage = new MemoryStorage(), base = source();
  const a = writeStoredWorldProject(makeWorldProject({ name: "Bay West", source: base }), storage);
  const b = writeStoredWorldProject(makeWorldProject({ name: "Bay East", source: base }), storage);
  assert.notEqual(a.project.id, b.project.id);
  assert.equal(a.project.mapId, b.project.mapId);
  assert.equal(listStoredWorldProjects(storage).length, 2);
  const edited = addPiece(a.document.authored_layout, "wall", [15, 0, 10]);
  writeStoredWorldProject(updateWorldProjectDocument(a, { ...a.document, source_revision: "edited-source" }, edited), storage);
  const reopened = readStoredWorldProject(a.project.id, storage);
  assert.equal(reopened.document.authored_layout.objects.length, 2);
  assert.equal(reopened.document.source_revision, "edited-source");
  assert.deepEqual(reopened.document.metadata, base.metadata);
  assert.equal(readStoredWorldProject(b.project.id, storage).document.authored_layout.objects.length, 1);
  const before = storage.getItem(worldProjectStorageKey(a.project.id));
  storage.failWrites = true;
  assert.throws(() => writeStoredWorldProject(updateWorldProjectDocument(reopened, reopened.document,
    { ...edited, title: "A name that did not save" }), storage), /quota/i);
  assert.equal(storage.getItem(worldProjectStorageKey(a.project.id)), before, "failed save retains source and layout together");
  storage.failWrites = false;
  assert.throws(() => updateWorldProjectDocument(reopened, source("harbor_loop"), edited), /different map/);
  storage.setItem(worldProjectStorageKey("broken-project"), "{broken");
  assert.equal(listStoredWorldProjects(storage).length, 2, "a corrupt record leaves other projects discoverable");
  removeStoredWorldProject(a.project.id, storage);
  assert.equal(readStoredWorldProject(b.project.id, storage).project.name, "Bay East");
  assert.equal(storage.getItem(worldProjectStorageKey("broken-project")), "{broken", "listing never erases damaged work");
});

async function withEditor(run) {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const load = path => server.ssrLoadModule('/src/' + path);
    const { useBuilderStore: builder, builderStorageKey } = await load("worldBuilder/state/builderStore.ts");
    const { useLayoutStore: layout, layoutStorageKey } = await load("worldBuilder/state/layoutStore.ts");
    const projects = await load("worldBuilder/state/worldProjectStore.ts");
    const actions = await load("worldBuilder/state/builderActions.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useWorldEditorNavigation: navigation } = await load("worldBuilder/state/worldEditorNavigation.ts");
    ui.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
    await run({ load, builder, layout, projects, actions, ui, navigation, builderStorageKey, layoutStorageKey, dom });
  } finally {
    await server.close(); dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test("create, switch, rename and remove preserve independent source/layout histories for the same map", async () => {
  await withEditor(async ({ actions, projects, builder, layout, navigation, builderStorageKey, layoutStorageKey }) => {
    const base = source();
    localStorage.setItem(builderStorageKey(base.map_id), JSON.stringify(base));
    localStorage.setItem(layoutStorageKey(base.map_id), layoutJSON({ ...base.authored_layout, title: "Old map draft" }));
    const legacySource = localStorage.getItem(builderStorageKey(base.map_id));
    const legacyLayout = localStorage.getItem(layoutStorageKey(base.map_id));
    const first = await actions.createWorldProject({ name: "North Bay", source: base });
    const startingLayout = layout.getState().doc;
    layout.getState().commit(addPiece(startingLayout, "wall", [30, 0, 0]));
    builder.getState().commit({ ...builder.getState().doc, source_revision: "north-revised" });
    assert.equal(layout.getState().save(), true);
    builder.getState().save();
    const northHistory = layout.getState().past;
    const second = await actions.createWorldProject({ name: "South Bay", source: base });
    assert.equal(layout.getState().doc.objects.length, 1, "new projects never inherit same-map legacy or active objects");
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [-30, 0, 0]));
    assert.equal(actions.returnToWorldProjects(), true);
    assert.equal(projects.useWorldProjectStore.getState().view, "projects");
    const scene = builder.getState().doc;
    assert.ok(scene, "returning to projects retains the loaded source and editor session");
    navigation.setState({ scopeId: "stale-scope" });
    await actions.openWorldProject(first.id);
    assert.equal(navigation.getState().scopeId, null);
    assert.equal(builder.getState().doc.source_revision, "north-revised");
    assert.equal(layout.getState().past, northHistory, "in-session undo history stays with project identity");
    assert.equal(layout.getState().doc.title, "North Bay");
    layout.getState().initialize(base.map_id, base.authored_layout);
    assert.equal(layout.getState().doc.objects.length, 2, "source-effect initialization cannot replace the active same-map project");
    layout.getState().undo();
    builder.getState().undo();
    assert.equal(layout.getState().doc, startingLayout);
    assert.equal(builder.getState().doc.source_revision, base.source_revision);
    actions.renameWorldProject(first.id, "North Cove");
    assert.equal(layout.getState().doc.title, "North Cove");
    await actions.openWorldProject(second.id);
    assert.equal(layout.getState().doc.objects.length, 2);
    assert.equal(layout.getState().doc.objects.at(-1).position[0], -30);
    actions.removeWorldProject(first.id);
    assert.deepEqual(projects.listWorldProjects().map(project => project.id), [second.id]);
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), legacySource);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), legacyLayout);
    const saved = projects.readWorldProject(second.id);
    assert.equal(saved.document.authored_layout.title, "South Bay");
    assert.deepEqual(saved.document.metadata, base.metadata);
    actions.removeWorldProject(second.id);
    assert.equal(builder.getState().doc, null);
    assert.equal(layout.getState().doc, null);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, null);
  });
});

test("legacy migration is a non-destructive, idempotent copy and supports layout-only browser drafts", async () => {
  await withEditor(async ({ actions, projects, builderStorageKey, layoutStorageKey }) => {
    const base = source();
    const oldLayout = { ...base.authored_layout, title: "My original district" };
    localStorage.setItem(builderStorageKey(base.map_id), JSON.stringify(base));
    localStorage.setItem(layoutStorageKey(base.map_id), layoutJSON(oldLayout));
    const sourceBefore = localStorage.getItem(builderStorageKey(base.map_id));
    const layoutBefore = localStorage.getItem(layoutStorageKey(base.map_id));
    const first = await actions.importLegacyWorldProject(base.map_id);
    actions.renameWorldProject(first.id, "My renamed district");
    const again = await actions.importLegacyWorldProject(base.map_id);
    assert.equal(again.id, first.id);
    assert.equal(again.name, "My renamed district");
    assert.deepEqual(projects.readWorldProject(first.id).document.metadata, base.metadata);
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), sourceBefore);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), layoutBefore);
    const other = source("harbor_loop");
    actions.configureBuilderMapSources([other]);
    localStorage.setItem(layoutStorageKey(other.map_id), layoutJSON({ ...other.authored_layout, title: "Layout only" }));
    await actions.migrateLegacyWorldProjects();
    assert.equal(projects.listWorldProjects().length, 2);
    assert.ok(projects.listWorldProjects().some(project => project.name === "Layout only"));
    actions.removeWorldProject(first.id);
    await actions.migrateLegacyWorldProjects();
    assert.equal(projects.listWorldProjects().length, 1, "automatic migration cannot resurrect a deleted draft");
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), sourceBefore);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), layoutBefore);
    const recovered = await actions.importLegacyWorldProject(base.map_id);
    assert.equal(recovered.name, "My original district", "explicit import can still recover the untouched legacy copy");
  });
});

test("a fresh editor session reopens the persisted project without depending on map draft slots", async () => {
  let id, entries;
  await withEditor(async ({ actions, layout, builder }) => {
    const project = await actions.createWorldProject({ name: "Reloaded harbor", source: source() });
    id = project.id;
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [36, 0, 12]));
    builder.getState().commit({ ...builder.getState().doc, source_revision: "reload-revision" });
    assert.equal(actions.saveActiveWorldProject(), true);
    entries = Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index);
      return [key, localStorage.getItem(key)];
    });
  });
  await withEditor(async ({ actions, projects, layout, builder }) => {
    for (const [key, value] of entries) localStorage.setItem(key, value);
    assert.equal(projects.listWorldProjects()[0].id, id);
    await actions.openWorldProject(id);
    assert.equal(layout.getState().doc.objects.at(-1).position[0], 36);
    assert.equal(layout.getState().doc.title, "Reloaded harbor");
    assert.equal(builder.getState().doc.source_revision, "reload-revision");
    assert.equal(builder.getState().doc.metadata.source_signature, "sha256:original-source");
    assert.equal(layout.getState().saved, layout.getState().doc);
    assert.equal(builder.getState().saved, builder.getState().doc);
  });
});

test("a failed browser save keeps the current project open and does not mark unsaved changes clean", async () => {
  await withEditor(async ({ actions, projects, layout, dom }) => {
    const project = await actions.createWorldProject({ name: "Quota draft", source: source() });
    const before = projects.readWorldProject(project.id);
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [45, 0, 0]));
    const proto = dom.window.Storage.prototype, original = proto.setItem;
    proto.setItem = () => { throw new DOMException("Storage quota exceeded", "QuotaExceededError"); };
    try {
      assert.equal(actions.returnToWorldProjects(), false);
      assert.equal(projects.useWorldProjectStore.getState().view, "editor");
      assert.notEqual(layout.getState().saved, layout.getState().doc);
      await assert.rejects(actions.createWorldProject({ name: "Cannot switch", source: source() }), /quota/i);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId, project.id);
      assert.deepEqual(projects.readWorldProject(project.id), before);
    } finally { proto.setItem = original; }
  });
});

test("saved-world loading retains server identity and save destination resets when a local project is opened", async () => {
  await withEditor(async ({ actions, projects, load, ui }) => {
    const base = source();
    const client = await load("net/socialClient.ts"), requests = [];
    let deferApply = false;
    client.setSocialConnection({ readyState: 1, send: body => {
      const message = JSON.parse(body); requests.push(message);
      if (deferApply && message.action === "editor_apply") return;
      queueMicrotask(() => client.receiveSocialResult({ request_id: message.request_id, ok: true,
        data: message.action === "editor_document_get" ? { document: base } : {} }));
    }});
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    social.setState({ view: { maps: [base.map_id], worlds: [{ id: 42, name: "Owned coast", map: base.map_id, can_edit: true }],
      alpha: { active: { mode: "editor" } } } });
    const { useWorldCatalog: catalog } = await load("store/selection/worldCatalog.ts");
    catalog.setState({ installed: [{ id: base.map_id, name: "Coast" }], maps: [{ id: base.map_id, name: "Coast" }], ready: true });
    ui.setState({ screen: "sandbox", overlay: "world_builder" });
    await actions.loadSavedWorldDraft(42, base.map_id);
    assert.equal(requests[0].action, "editor_document_get");
    assert.equal(requests[0].world_id, 42);
    assert.equal(projects.useWorldProjectStore.getState().activeSavedWorldId, 42);
    assert.equal(projects.listWorldProjects()[0].kind, "saved-world-draft");
    const { EditorTestAction } = await load("game/alpha/EditorTestAction.tsx");
    const root = createRoot(document.getElementById("root"));
    try {
      await act(async () => root.render(h(EditorTestAction)));
      assert.equal(document.querySelector("select").value, "42");
      const save = [...document.querySelectorAll("button")].find(button => button.textContent === "SAVE WORLD & TEST DRIVE");
      assert.equal(save.disabled, false, JSON.stringify(catalog.getState()));
      await act(async () => save.click());
      assert.equal(requests.at(-1).action, "editor_apply", document.body.textContent);
      assert.equal(requests.at(-1).world_id, 42, "the loaded server world remains the explicit save target");
      await act(async () => {
        ui.setState({ screen: "sandbox", overlay: "world_builder" });
        await actions.createWorldProject({ name: "Independent local coast", source: base });
      });
      assert.equal(document.querySelector("select").value, "", "a same-map local project cannot inherit another world's save destination");
      const testOnly = [...document.querySelectorAll("button")].find(button => button.textContent === "APPLY & TEST DRIVE");
      assert.ok(testOnly);
      deferApply = true;
      await act(async () => testOnly.click());
      const buildingRequest = requests.at(-1);
      assert.equal(buildingRequest.action, "editor_apply");
      assert.equal(buildingRequest.world_id, undefined);
      let next;
      await act(async () => { next = await actions.createWorldProject({ name: "Opened while testing", source: base }); });
      await act(async () => client.receiveSocialResult({ request_id: buildingRequest.request_id, ok: true, data: {} }));
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId, next.id);
      assert.equal(ui.getState().overlay, "world_builder", "a completed build cannot close a different project");
      const count = requests.length;
      await act(async () => actions.removeWorldProject("saved-world-42"));
      assert.equal(requests.length, count, "removing the local cache does not delete or modify server authority");
    } finally { await act(async () => root.unmount()); }
  });
});

test("late or rejected saved-world responses cannot replace the newly selected local project", async () => {
  await withEditor(async ({ actions, projects, load, layout }) => {
    const client = await load("net/socialClient.ts"), requests = [];
    client.setSocialConnection({ readyState: 1, send: body => requests.push(JSON.parse(body)) });
    await actions.createWorldProject({ name: "Before remote load", source: source() });
    const pending = actions.loadSavedWorldDraft(42, "coastal_district");
    const selected = await actions.createWorldProject({ name: "New selection", source: source() });
    client.receiveSocialResult({ request_id: requests[0].request_id, ok: true, data: { document: source() } });
    await pending;
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, selected.id);
    assert.equal(layout.getState().doc.title, "New selection");
    assert.ok(projects.listWorldProjects().every(project => project.kind === "local-draft"));
    const rejected = actions.loadSavedWorldDraft(99, "coastal_district");
    client.receiveSocialResult({ request_id: requests.at(-1).request_id, ok: false, message: "You cannot edit this saved world." });
    await assert.rejects(rejected, /cannot edit/);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, selected.id);
    assert.ok(projects.listWorldProjects().every(project => project.kind === "local-draft"));
  });
});

test("placement joins the active block in the same undo step", async () => {
  await withEditor(async ({ actions, layout, navigation }) => {
    const base = source(), authored = base.authored_layout;
    authored.groups = [
      { id: "district", name: "Harbor", kind: "district", parentId: null, objectIds: [] },
      { id: "block", name: "Workshop block", kind: "block", parentId: "district", objectIds: [] },
    ];
    await actions.createWorldProject({ name: "Scoped project", source: base });
    const before = layout.getState().doc;
    navigation.setState({ scopeId: "block" });
    layout.setState({ placing: "wall", magnet: false });
    layout.getState().place([25, 0, 25]);
    const placed = layout.getState().doc.objects.at(-1).id;
    assert.deepEqual(layout.getState().doc.groups.find(group => group.id === "block").objectIds, [placed]);
    assert.equal(layout.getState().past.length, 1);
    layout.getState().undo();
    assert.equal(layout.getState().doc, before, "one undo removes placement and its membership together");
  });
});
