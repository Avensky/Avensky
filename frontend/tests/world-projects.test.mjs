import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";
import { addPiece, emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { parseMapDocument, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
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

async function withEditor(run, database = createProjectIndexedDB()) {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
    indexedDB: database.factory, IS_REACT_ACT_ENVIRONMENT: true })) {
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
    await run({ load, builder, layout, projects, actions, ui, navigation, builderStorageKey, layoutStorageKey, dom, database });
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
    assert.equal(await layout.getState().save(), true);
    assert.equal(await builder.getState().save(), true);
    const northHistory = layout.getState().past;
    const second = await actions.createWorldProject({ name: "South Bay", source: base });
    assert.equal(layout.getState().doc.objects.length, 1, "new projects never inherit same-map legacy or active objects");
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [-30, 0, 0]));
    assert.equal(await actions.returnToWorldProjects(), true);
    assert.equal(projects.useWorldProjectStore.getState().view, "projects");
    const scene = builder.getState().doc;
    assert.ok(scene, "returning to projects retains the loaded source and editor session");
    navigation.setState({ scopeId: "stale-scope" });
    await actions.openWorldProject(first.id);
    assert.equal(navigation.getState().scopeId, null);
    assert.equal(builder.getState().doc.source_revision, "north-revised");
    assert.equal(layout.getState().past, northHistory, "in-session undo history stays with project identity");
    assert.equal(layout.getState().doc.title, "North Bay");
    await layout.getState().initialize(base.map_id, base.authored_layout);
    assert.equal(layout.getState().doc.objects.length, 2, "source-effect initialization cannot replace the active same-map project");
    layout.getState().undo();
    builder.getState().undo();
    assert.equal(layout.getState().doc, startingLayout);
    assert.equal(builder.getState().doc.source_revision, base.source_revision);
    await actions.renameWorldProject(first.id, "North Cove");
    assert.equal(layout.getState().doc.title, "North Cove");
    await actions.openWorldProject(second.id);
    assert.equal(layout.getState().doc.objects.length, 2);
    assert.equal(layout.getState().doc.objects.at(-1).position[0], -30);
    await actions.removeWorldProject(first.id);
    assert.deepEqual((await projects.listWorldProjects()).map(project => project.id), [second.id]);
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), legacySource);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), legacyLayout);
    const saved = await projects.readWorldProject(second.id);
    assert.equal(saved.document.authored_layout.title, "South Bay");
    assert.deepEqual(saved.document.metadata, base.metadata);
    await actions.removeWorldProject(second.id);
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
    await actions.renameWorldProject(first.id, "My renamed district");
    const again = await actions.importLegacyWorldProject(base.map_id);
    assert.equal(again.id, first.id);
    assert.equal(again.name, "My renamed district");
    assert.deepEqual((await projects.readWorldProject(first.id)).document.metadata, base.metadata);
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), sourceBefore);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), layoutBefore);
    const other = source("harbor_loop");
    actions.configureBuilderMapSources([other]);
    localStorage.setItem(layoutStorageKey(other.map_id), layoutJSON({ ...other.authored_layout, title: "Layout only" }));
    await actions.migrateLegacyWorldProjects();
    assert.equal((await projects.listWorldProjects()).length, 2);
    assert.ok((await projects.listWorldProjects()).some(project => project.name === "Layout only"));
    await actions.removeWorldProject(first.id);
    await actions.migrateLegacyWorldProjects();
    assert.equal((await projects.listWorldProjects()).length, 1, "automatic migration cannot resurrect a deleted draft");
    assert.equal(localStorage.getItem(builderStorageKey(base.map_id)), sourceBefore);
    assert.equal(localStorage.getItem(layoutStorageKey(base.map_id)), layoutBefore);
    const recovered = await actions.importLegacyWorldProject(base.map_id);
    assert.equal(recovered.name, "My original district", "explicit import can still recover the untouched legacy copy");
  });
});

test("a fresh editor session reopens the persisted project without depending on map draft slots", async () => {
  let id;
  const database = createProjectIndexedDB();
  await withEditor(async ({ actions, layout, builder }) => {
    const project = await actions.createWorldProject({ name: "Reloaded harbor", source: source() });
    id = project.id;
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [36, 0, 12]));
    builder.getState().commit({ ...builder.getState().doc, source_revision: "reload-revision" });
    assert.equal(await actions.saveActiveWorldProject(), true);
    assert.equal(localStorage.length, 0, "named projects do not consume legacy map storage");
  }, database);
  await withEditor(async ({ actions, projects, layout, builder }) => {
    assert.equal((await projects.listWorldProjects())[0].id, id);
    await actions.openWorldProject(id);
    assert.equal(layout.getState().doc.objects.at(-1).position[0], 36);
    assert.equal(layout.getState().doc.title, "Reloaded harbor");
    assert.equal(builder.getState().doc.source_revision, "reload-revision");
    assert.equal(builder.getState().doc.metadata.source_signature, "sha256:original-source");
    assert.equal(layout.getState().saved, layout.getState().doc);
    assert.equal(builder.getState().saved, builder.getState().doc);
  }, database);
});

test("a failed browser save keeps the current project open and does not mark unsaved changes clean", async () => {
  await withEditor(async ({ actions, projects, layout, database }) => {
    const project = await actions.createWorldProject({ name: "Quota draft", source: source() });
    const before = await projects.readWorldProject(project.id);
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [45, 0, 0]));
    database.failNextWrite();
    assert.equal(await actions.returnToWorldProjects(), false);
    assert.equal(projects.useWorldProjectStore.getState().view, "editor");
    assert.notEqual(layout.getState().saved, layout.getState().doc);
    database.failNextWrite();
    await assert.rejects(actions.createWorldProject({ name: "Cannot switch", source: source() }), /storage|quota/i);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, project.id);
    assert.deepEqual(await projects.readWorldProject(project.id), before);
  });
});

test("individual stores wait for commit, preserve newer edits, and restore through undo", async () => {
  await withEditor(async ({ actions, projects, builder, layout, database }) => {
    const project = await actions.createWorldProject({ name: "Pending store saves", source: source() });
    const savedSource = builder.getState().saved, savedLayout = layout.getState().saved;
    builder.getState().commit({ ...builder.getState().doc, source_revision: "first-source-edit" });
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [15, 0, 0]));
    const sourceToSave = builder.getState().doc, layoutToSave = layout.getState().doc;

    database.holdWrites();
    const savingLayout = layout.getState().save(), savingSource = builder.getState().save();
    await database.waitForPendingWrite();
    assert.equal(layout.getState().saved, savedLayout, "request success alone cannot mark the layout saved");
    assert.equal(builder.getState().saved, savedSource);
    builder.getState().commit({ ...builder.getState().doc, source_revision: "newer-source-edit" });
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [25, 0, 0]));
    const newerSource = builder.getState().doc, newerLayout = layout.getState().doc;
    database.releaseWrites();
    assert.deepEqual(await Promise.all([savingLayout, savingSource]), [true, true]);
    assert.equal(builder.getState().saved, sourceToSave);
    assert.equal(layout.getState().saved, layoutToSave);
    assert.equal(builder.getState().doc, newerSource);
    assert.equal(layout.getState().doc, newerLayout);
    assert.match(layout.getState().status, /newer edits.*unsaved/i);
    const record = await projects.readWorldProject(project.id);
    assert.equal(record.document.source_revision, "first-source-edit");
    assert.equal(record.document.authored_layout.objects.length, layoutToSave.objects.length,
      "overlapping source-only and layout-only saves retain both captured documents");

    database.failNextWrite();
    assert.equal(await layout.getState().save(), false);
    assert.equal(layout.getState().saved, layoutToSave);
    database.failNextWrite();
    assert.equal(await builder.getState().save(), false);
    assert.equal(builder.getState().saved, sourceToSave);

    await Promise.all([builder.getState().restore(), layout.getState().restore()]);
    assert.equal(builder.getState().doc.source_revision, "first-source-edit");
    assert.equal(layout.getState().doc.objects.length, layoutToSave.objects.length);
    assert.equal(builder.getState().saved, builder.getState().doc);
    assert.equal(layout.getState().saved, layout.getState().doc);
    builder.getState().undo(); layout.getState().undo();
    assert.equal(builder.getState().doc, newerSource);
    assert.equal(layout.getState().doc, newerLayout, "restoring keeps the draft available through Undo");

    const other = await projects.persistWorldProject(makeWorldProject({ name: "Other selection", source: source() }));
    database.holdWrites();
    const oldLayoutSave = layout.getState().save(), oldSourceSave = builder.getState().save();
    await database.waitForPendingWrite();
    projects.activateWorldProject(other.project);
    builder.getState().load(other.document, "Other project", true);
    const otherLayout = other.document.authored_layout;
    layout.setState({ doc: otherLayout, saved: otherLayout, projectId: other.project.id, past: [], future: [] });
    database.releaseWrites();
    assert.deepEqual(await Promise.all([oldLayoutSave, oldSourceSave]), [true, true]);
    assert.equal(builder.getState().doc, other.document);
    assert.equal(builder.getState().saved, other.document);
    assert.equal(layout.getState().doc, otherLayout);
    assert.equal(layout.getState().saved, otherLayout, "completion from the prior project cannot mark the new selection");
    const oldRecord = await projects.readWorldProject(project.id);
    assert.equal(oldRecord.document.source_revision, newerSource.source_revision);
    assert.equal(oldRecord.document.authored_layout.objects.length, newerLayout.objects.length);
  });
});

test("late project reads cannot overwrite edits, a reselected project, or a newer layout initialization", async () => {
  await withEditor(async ({ actions, projects, builder, layout }) => {
    const base = source();
    const project = await actions.createWorldProject({ name: "Read race", source: base });
    let restoringSource = builder.getState().restore(), restoringLayout = layout.getState().restore();
    builder.getState().commit({ ...builder.getState().doc, source_revision: "edit-after-restore" });
    layout.getState().commit(addPiece(layout.getState().doc, "wall", [35, 0, 0]));
    const editedSource = builder.getState().doc, editedLayout = layout.getState().doc;
    await Promise.all([restoringSource, restoringLayout]);
    assert.equal(builder.getState().doc, editedSource);
    assert.equal(layout.getState().doc, editedLayout);

    const sourceHistory = builder.getState().past, layoutHistory = layout.getState().past;
    restoringSource = builder.getState().restore(); restoringLayout = layout.getState().restore();
    projects.activateWorldProject(null);
    projects.activateWorldProject(project);
    await Promise.all([restoringSource, restoringLayout]);
    assert.equal(builder.getState().doc, editedSource, "returning to the same ID cannot revive a stale restore");
    assert.equal(layout.getState().doc, editedLayout);
    assert.equal(builder.getState().past, sourceHistory);
    assert.equal(layout.getState().past, layoutHistory);

    layout.setState({ doc: null, projectId: null, saved: null });
    const initializingProject = layout.getState().initialize(base.map_id, base.authored_layout);
    projects.activateWorldProject(null);
    const next = source("harbor_loop");
    const initializingLegacy = layout.getState().initialize(next.map_id, next.authored_layout);
    const newerLayout = layout.getState().doc;
    assert.equal(newerLayout.map_id, next.map_id, "legacy initialization still updates synchronously");
    await Promise.all([initializingProject, initializingLegacy]);
    assert.equal(layout.getState().doc, newerLayout);
    assert.equal(layout.getState().projectId, null);
  });
});

test("saved-world loading retains server identity and save destination resets when a local project is opened", async () => {
  await withEditor(async ({ actions, projects, load, ui, layout }) => {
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
    assert.equal((await projects.listWorldProjects())[0].kind, "saved-world-draft");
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
      await act(async () => { await actions.removeWorldProject("saved-world-42"); });
      assert.equal(requests.length, count, "removing the local cache does not delete or modify server authority");

      await act(async () => social.setState({ view: { ...social.getState().view, main_world_id: 42 } }));
      const destination = document.querySelector("select");
      assert.match(destination.options[1].text, /Owned coast.*shared town/);
      await act(async () => {
        destination.value = "42";
        destination.dispatchEvent(new window.Event("change", { bubbles: true }));
      });
      const button = label => [...document.querySelectorAll("button")].find(b => b.textContent === label);
      assert.equal(button("SAVE WORLD & TEST DRIVE").disabled, true, "an independent draft cannot replace the town");
      const { applyEditorDraft } = await load("game/alpha/applyEditorDraft.ts");
      await assert.rejects(applyEditorDraft(42), /load the shared town/i);
      assert.equal(requests.length, count);
      await act(async () => button("Load shared town").click());
      assert.equal(requests.at(-1).action, "editor_document_get");
      assert.equal(requests.at(-1).world_id, 42);
      assert.equal(projects.useWorldProjectStore.getState().activeSavedWorldId, 42);
      assert.ok((await projects.listWorldProjects()).some(project => project.id === next.id));
      assert.equal(button("SAVE WORLD & TEST DRIVE").disabled, false);
      const readyLayout = layout.getState().doc, sent = requests.length;
      await act(async () => layout.setState({doc:{...readyLayout,objects:[...readyLayout.objects,
        {id:"unavailable-mall",model:{asset:"shopping-mall-galleria"}}]}}));
      assert.equal(button("SAVE WORLD & TEST DRIVE").disabled,true);
      await assert.rejects(applyEditorDraft(42), /mall.*not ready/i);
      assert.equal(requests.length,sent,"an unavailable private collider cannot send an apply request");
    } finally { await act(async () => root.unmount()); }
  });
});

test("late or rejected saved-world responses cannot replace the newly selected local project", async () => {
  await withEditor(async ({ actions, projects, load, layout }) => {
    const client = await load("net/socialClient.ts"), requests = [], waiters = [];
    const nextRequest = () => new Promise(resolve => waiters.push(resolve));
    client.setSocialConnection({ readyState: 1, send: body => {
      const message = JSON.parse(body); requests.push(message); waiters.shift()?.(message);
    } });
    await actions.createWorldProject({ name: "Before remote load", source: source() });
    const firstRequest = nextRequest();
    const pending = actions.loadSavedWorldDraft(42, "coastal_district");
    await firstRequest;
    const selected = await actions.createWorldProject({ name: "New selection", source: source() });
    client.receiveSocialResult({ request_id: requests[0].request_id, ok: true, data: { document: source() } });
    await pending;
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, selected.id);
    assert.equal(layout.getState().doc.title, "New selection");
    assert.ok((await projects.listWorldProjects()).every(project => project.kind === "local-draft"));
    const secondRequest = nextRequest();
    const rejected = actions.loadSavedWorldDraft(99, "coastal_district");
    await secondRequest;
    client.receiveSocialResult({ request_id: requests.at(-1).request_id, ok: false, message: "You cannot edit this saved world." });
    await assert.rejects(rejected, /cannot edit/);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId, selected.id);
    assert.ok((await projects.listWorldProjects()).every(project => project.kind === "local-draft"));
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

test("retired Fleet projects preserve hosted identity, old layout-only slots and independent Fleet work", async () => {
  const classic = "harbor_canal_fleet_classic", fleet = "harbor_canal_fleet";
  await withEditor(async ({ actions, projects, builder, layout, layoutStorageKey }) => {
    const base = source(classic);
    assert.deepEqual(parseMapText(JSON.stringify(base), fleet).authored_layout.objects, base.authored_layout.objects);
    assert.equal(parseLayoutText(layoutJSON(base.authored_layout), fleet).map_id, fleet);
    const record = {
      format: "avensky-world-project", version: 1,
      project: { id: "saved-world-42", savedWorldId: 42, kind: "saved-world-draft", name: "Private docks",
        mapId: classic, createdAt: 1, updatedAt: 2 },
      document: { ...base, metadata: { original_note: classic, vehicle: "brz" } },
    };
    localStorage.setItem(worldProjectStorageKey(record.project.id), JSON.stringify(record));
    const current = await actions.createWorldProject({ name: "Independent Fleet", source: source(fleet) });
    await actions.openWorldProject(record.project.id);
    assert.equal(projects.useWorldProjectStore.getState().activeSavedWorldId, 42);
    assert.equal(builder.getState().doc.map_id, fleet);
    assert.deepEqual(builder.getState().doc.metadata, record.document.metadata);
    assert.deepEqual(layout.getState().doc.objects, base.authored_layout.objects);
    assert.equal(layout.getState().doc.map_id, fleet);

    actions.configureBuilderMapSources([source(fleet)]);
    const bytes = layoutJSON({ ...base.authored_layout, title: "Original narrow quay" });
    localStorage.setItem(layoutStorageKey(classic), bytes);
    const migrated = await actions.importLegacyWorldProject(classic);
    assert.equal(migrated.mapId, fleet);
    assert.equal(migrated.legacyMapId, classic);
    assert.equal((await actions.importLegacyWorldProject(classic)).id, migrated.id);
    assert.deepEqual((await projects.readWorldProject(migrated.id)).document.authored_layout.objects, base.authored_layout.objects);
    assert.equal((await projects.readWorldProject(current.id)).project.name, "Independent Fleet");
    await actions.removeWorldProject(migrated.id);
    await actions.migrateLegacyWorldProjects();
    assert.equal(localStorage.getItem(layoutStorageKey(classic)), bytes);
    assert.equal((await projects.listWorldProjects()).length, 2);
  });
});

test("street access rejection, retry and undo preserve a named project after reopening", async () => {
  await withEditor(async ({ load, actions, projects, layout, builder, dom }) => {
    const base = source();
    base.authored_layout.objects[0].position = [15, 0, 0];
    const project = await actions.createWorldProject({ name: "Street access", source: base });
    const id = project.id;
    const before = await projects.readWorldProject(id);
    const { doc, past, future } = layout.getState();
    const { SceneKitPlacement } = await load("worldBuilder/panels/SceneKitPlacement.tsx");
    const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
    // The editor state and storage are under test. JSDOM has no canvas renderer.
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
    const root = createRoot(document.getElementById("root"));
    const entered = [];
    const button = name => {
      const control = [...document.querySelectorAll('[role="button"]')].find(b => b.textContent.trim() === name);
      assert.ok(control, name);
      return control;
    };
    const press = name => act(async () => button(name).click());
    try {
      await act(async () => root.render(h(SceneKitPlacement, {
        base: doc, parentId: null, enter: group => entered.push(group),
      })));
      const menu = document.querySelector(".ww-scene-kit select");
      await act(async () => {
        menu.value = "street-access-2";
        menu.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const expectConflict = async conflict => {
        await press("Preview on plan");
        assert.match(document.querySelector('[role="alert"]')?.textContent ?? "", conflict);
        assert.equal(useValleyPreview.getState().preview, null);
        assert.equal(layout.getState().doc, doc);
        assert.equal(layout.getState().past, past);
        assert.equal(layout.getState().future, future);
        assert.deepEqual(await projects.readWorldProject(id), before);
      };
      await expectConflict(/entrance/i);

      const focused = () => document.activeElement.closest('[role="button"]')?.textContent.trim();
      const coordinates = () => [...document.querySelectorAll(".ww-scene-kit input")].map(field => field.value);
      const original = coordinates();
      await press("Pick on plan");
      assert.equal(focused(), "Cancel site selection");
      const back = new Event("avenlab:cancel-authoring", { cancelable: true });
      const lateSite = () => new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [177, 233] });
      const lateAfterBack = lateSite();
      await act(async () => { window.dispatchEvent(back); window.dispatchEvent(lateAfterBack); });
      assert.equal(lateAfterBack.defaultPrevented, false, "a cancelled picker consumed the next map tap");
      assert.equal(back.defaultPrevented, true);
      assert.equal(focused(), "Pick on plan");
      assert.deepEqual(coordinates(), original);
      await press("Pick on plan");
      const lateAfterCancel = lateSite();
      await act(async () => { button("Cancel site selection").click(); window.dispatchEvent(lateAfterCancel); });
      assert.equal(lateAfterCancel.defaultPrevented, false);
      assert.equal(focused(), "Pick on plan");
      assert.deepEqual(coordinates(), original);
      // With the site at z = 12 the wall starts at x = 9, outside the entrance.
      // Shift the street one metre to leave only the bike track obstructed.
      for (const [x, conflict] of [[3, /sidewalk/i], [2, /bike track/i]]) {
        await press("Pick on plan");
        const blocked = new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [x, 12] });
        await act(async () => { window.dispatchEvent(blocked); });
        assert.equal(focused(), "Preview on plan");
        await expectConflict(conflict);
      }
      await press("Pick on plan");
      const site = new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [-30, 12] });
      const duplicateSite = lateSite();
      await act(async () => { window.dispatchEvent(site); window.dispatchEvent(duplicateSite); });
      assert.equal(site.defaultPrevented, true);
      assert.equal(duplicateSite.defaultPrevented, false);
      assert.equal(focused(), "Preview on plan");
      const fields = document.querySelectorAll(".ww-scene-kit input");
      assert.deepEqual([fields[0].value, fields[2].value], ["-30", "12"]);

      layout.setState({ cursor: [-45, 0, 0] });
      await press("Use editor cursor");
      await press("Preview on plan");
      assert.equal(document.activeElement.textContent.trim(), "Adjust placement");
      const cancel = new Event("avenlab:cancel-authoring", { cancelable: true });
      await act(async () => {
        const place = button("Place scene");
        window.dispatchEvent(cancel);
        place.click();
      });
      assert.equal(cancel.defaultPrevented, true);
      assert.deepEqual(entered, [], "a queued confirm after Back must not place the street");
      assert.equal(focused(), "Preview on plan");
      await press("Preview on plan");
      await act(async () => {
        const place = button("Place scene");
        button("Adjust placement").click();
        place.click();
      });
      assert.deepEqual(entered, [], "a queued confirm after Adjust must not place the street");
      assert.equal(focused(), "Preview on plan");
      assert.equal(useValleyPreview.getState().preview, null);
      assert.equal(layout.getState().past, past);
      assert.equal(layout.getState().doc, doc);
      assert.deepEqual(entered, []);

      await press("Preview on plan");
      const preview = useValleyPreview.getState().preview;
      assert.equal(preview.addedPieces.length, 15);
      assert.equal(layout.getState().doc, doc);
      await press("Place scene");
      assert.deepEqual(entered, [preview.groupId]);
      assert.equal(layout.getState().past.length, past.length + 1);
      assert.equal(layout.getState().doc.objects.length, doc.objects.length + 15);
    } finally {
      await act(async () => root.unmount());
    }
    assert.equal(useValleyPreview.getState().preview, null);
    layout.getState().undo();
    assert.equal(layout.getState().doc, doc);
    assert.equal(await actions.saveActiveWorldProject(), true);
    assert.deepEqual((await projects.readWorldProject(id)).document, before.document);
    layout.getState().redo();
    const savedLayout = layoutJSON(layout.getState().doc);
    assert.equal(await actions.saveActiveWorldProject(), true);
    assert.equal(layoutJSON((await projects.readWorldProject(id)).document.authored_layout), savedLayout);
    assert.equal(await actions.returnToWorldProjects(), true);
    await actions.openWorldProject(id);
    const reopened = layout.getState().doc;
    assert.equal(reopened, layout.getState().saved);
    assert.equal(layoutJSON(reopened), savedLayout);
    assert.equal(reopened.objects.filter(o => o.piece === "parking-bay").length, 8);
    assert.deepEqual(reopened.groups.at(-1).objectIds, reopened.objects.slice(1).map(o => o.id));
    assert.equal(builder.getState().doc.source_revision, "installed-revision-kept-verbatim");
  });
});

test("street access cannot apply a stale preview while another project on the same map opens", async () => {
  await withEditor(async ({ load, actions, projects, layout, dom }) => {
    const base = source();
    base.authored_layout.groups = [
      { id: "district", name: "Harbor", kind: "district", parentId: null, objectIds: [] },
      ...["west", "east"].map(id => ({ id, name: id, kind: "block", parentId: "district", objectIds: [] })),
    ];
    const first = await actions.createWorldProject({ name: "First", source: base });
    const other = await projects.persistWorldProject(makeWorldProject({ name: "Second", source: source() }));
    const { doc, past } = layout.getState();
    const { SceneKitPlacement } = await load("worldBuilder/panels/SceneKitPlacement.tsx");
    const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
    dom.window.HTMLCanvasElement.prototype.getContext = () => null;
    const root = createRoot(document.getElementById("root"));
    const entered = [];
    const button = name => [...document.querySelectorAll('[role="button"]')].find(b => b.textContent.trim() === name);
    try {
      layout.setState({ cursor: [-45, 0, 0] });
      const show = parentId => act(async () => root.render(h(SceneKitPlacement, {
        base: doc, parentId, enter: group => entered.push(group),
      })));
      await show("west");
      const menu = document.querySelector(".ww-scene-kit select");
      await act(async () => {
        menu.value = "street-access-2";
        menu.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await act(async () => button("Preview on plan").click());
      assert.ok(useValleyPreview.getState().preview);
      const place = button("Place scene");
      // Selection changes before the replacement layout arrives or React renders.
      await act(async () => {
        projects.activateWorldProject(other.project);
        place.click();
      });
      assert.deepEqual(entered, []);
      assert.equal(layout.getState().doc, doc);
      assert.equal(layout.getState().past, past);
      assert.equal(useValleyPreview.getState().preview, null);
      assert.equal(button("Place scene"), undefined);
      await act(async () => button("Preview on plan").click());
      assert.equal(useValleyPreview.getState().preview, null);
      await act(async () => projects.activateWorldProject(first));
      await act(async () => button("Pick on plan").click());
      await act(async () => {
        projects.activateWorldProject(other.project);
        const stalePick = new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [25, 75] });
        window.dispatchEvent(stalePick);
        assert.equal(stalePick.defaultPrevented, false, "ignore the previous project's pending pick before render");
      });
      const fields = document.querySelectorAll(".ww-scene-kit input");
      assert.deepEqual([fields[0].value, fields[2].value], ["-45", "0"]);
      const latePick = new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [0, 0] });
      await act(async () => { window.dispatchEvent(latePick); });
      assert.equal(latePick.defaultPrevented, false);
      assert.equal(button("Cancel site selection"), undefined);
      await act(async () => projects.activateWorldProject(first));
      await act(async () => button("Preview on plan").click());
      assert.ok(useValleyPreview.getState().preview, "a fresh review is available on return");
      await show("east");
      assert.equal(useValleyPreview.getState().preview, null, "changing block clears the review");
      await act(async () => button("Pick on plan").click());
      await show("west");
      const oldAnchor = new CustomEvent("avenlab:pick-scene-site", { cancelable: true, detail: [0, 0] });
      await act(async () => { window.dispatchEvent(oldAnchor); });
      assert.equal(oldAnchor.defaultPrevented, false, "discard the previous block's pending site pick");
      await act(async () => button("Preview on plan").click());
      await act(async () => button("Place scene").click());
      const groups = layout.getState().doc.groups;
      assert.deepEqual(groups.filter(group => group.parentId === "west").map(group => group.id), entered);
      assert.equal(entered.length, 1);
      assert.equal(groups.some(group => group.parentId === "east"), false);
      assert.equal(layout.getState().past.length, past.length + 1);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

test("district link review belongs to the selected named project", async () => {
  await withEditor(async ({ load, actions, projects, layout }) => {
    const { landscapeRoad } = await load("worldBuilder/generation/lakeAster.ts");
    const base = source();
    const roads = [[-90,-50],[50,90]].map(([a,b],i) =>
      landscapeRoad([[a,5,0],[b,5,0]], "street-"+i, () => "District street"));
    base.authored_layout.objects = roads.flat();
    base.authored_layout.groups = roads.map((pieces,i) => ({
      id: "district-"+i, name: "District "+i, kind: "district", parentId: null,
      objectIds: pieces.map(o => o.id),
    }));
    const first = await actions.createWorldProject({ name: "First", source: base });
    const secondSource = structuredClone(base);
    for (const group of secondSource.authored_layout.groups) group.id = "new-"+group.id;
    const other = await projects.persistWorldProject(makeWorldProject({ name: "Second", source: secondSource }));
    const { doc, past } = layout.getState();
    const { ConnectDistricts } = await load("worldBuilder/panels/DistrictTools.tsx");
    const { useValleyPreview } = await load("worldBuilder/state/excavationPreview.ts");
    const root = createRoot(document.getElementById("root"));
    const entered = [];
    const button = label => [...document.querySelectorAll('[role="button"]')].find(b => b.textContent.trim() === label);
    try {
      await act(async () => root.render(h(ConnectDistricts, { base: doc, enter: id => entered.push(id) })));
      await act(async () => button("Preview road link").click());
      const apply = button("Add road link");
      assert.ok(apply, document.body.textContent);
      await act(async () => {
        projects.activateWorldProject(other.project);
        apply.click();
      });
      assert.deepEqual(entered, []);
      assert.equal(layout.getState().past, past);
      assert.equal(layout.getState().doc, doc);
      assert.equal(useValleyPreview.getState().preview, null);
      await act(async () => button("Preview road link").click());
      assert.equal(useValleyPreview.getState().preview, null);
      await act(async () => projects.activateWorldProject(first));
      await act(async () => button("Preview road link").click());
      const previousApply = button("Add road link");
      await act(async () => {
        projects.activateWorldProject(other.project);
        projects.activateWorldProject(first);
        previousApply.click();
      });
      assert.deepEqual(entered, []);
      assert.equal(layout.getState().past, past);
      assert.equal(useValleyPreview.getState().preview, null);
      await act(async () => button("Preview road link").click());
      const fresh = useValleyPreview.getState().preview;
      await act(async () => button("Add road link").click());
      assert.deepEqual(entered, [fresh.id]);
      assert.equal(layout.getState().past.length, past.length+1);
      layout.getState().undo();
      assert.equal(layout.getState().doc, doc);
      await act(async () => actions.openWorldProject(other.project.id));
      const secondDoc = layout.getState().doc;
      await act(async () => root.render(h(ConnectDistricts, { base: secondDoc, enter: id => entered.push(id) })));
      await act(async () => button("Preview road link").click());
      const newReview = useValleyPreview.getState().preview;
      assert.ok(newReview, document.body.textContent);
      assert.equal(newReview.base, secondDoc);
      assert.deepEqual([newReview.from,newReview.to], ["new-district-0","new-district-1"]);
      assert.equal(layout.getState().doc, secondDoc);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

test("Junction Block saves snapped placement and reopens both directed trips", async () => {
  const { blockId, junctionBlockLayout, emptyJunctionBlock } = await import("./fixtures/junctionBlock.mjs");
  const storage = new MemoryStorage();
  const base = source();
  base.cell = [2048, 2048];
  base.authored_layout = emptyJunctionBlock();
  const project = writeStoredWorldProject(makeWorldProject({ name: "Junction Block", source: base }), storage);
  const placed = parseLayoutText(junctionBlockLayout());
  writeStoredWorldProject(updateWorldProjectDocument(project, base, placed), storage);
  const reopened = readStoredWorldProject(project.project.id, storage);
  const doc = reopened.document.authored_layout;
  assert.equal(layoutJSON(doc), layoutJSON(placed));
  assert.equal(reopened.document.source_revision, base.source_revision);
  const circle = doc.groups.find(g => g.id === "scene-circle-t-1");
  const access = doc.groups.find(g => g.id === "scene-street-access-2-1");
  assert.equal(circle.parentId, blockId);
  assert.equal(access.parentId, blockId);
  const owned = doc.objects.filter(o => access.objectIds.includes(o.id));
  assert.equal(owned.filter(o => o.piece === "parking-bay").length, 8);
  const bay = owned.find(o => o.id === "scene-street-access-2-1-7");
  assert.equal(bay.name, "Visitor parking · N1");
  assert.ok(Math.hypot(bay.position[0] - 112.01, bay.position[1] - 4.008, bay.position[2] - 487.9) < .001);

  const { buildDrivingMap } = await import("../src/navigation/lanes/drivingLanes.ts");
  const { lanePath } = await import("../src/navigation/lanes/laneRoute.ts");
  const graph = buildDrivingMap(doc.objects);
  const east = "scene-circle-t-1-7", south = "scene-circle-t-1-34", street = "scene-street-access-2-1-1";
  assert.ok(circle.objectIds.includes(east) && circle.objectIds.includes(south));
  assert.ok(access.objectIds.includes(street));
  const lane = (road, match) => {
    const index = graph.lanes.findIndex(l => l.road === road && match(l));
    assert.ok(index >= 0, road);
    return { lane: index, t: .5 };
  };
  const trips = [
    [lane(east, l => l.end.x < l.start.x), lane(street, l => l.end.z < l.start.z)],
    [lane(street, l => l.end.z > l.start.z), lane(east, l => l.end.x > l.start.x)],
  ];
  for (const [from, to] of trips) {
    const path = lanePath(graph, from, to);
    assert.ok(path, "no directed route after reopening");
    const roads = path.map(index => graph.lanes[index].road);
    assert.ok(roads.includes(south));
    assert.ok(roads.some(id => doc.objects.find(o => o.id === id)?.name.startsWith("Circulating lane")));
  }
});
