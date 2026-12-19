import { installedMapId } from "../../store/selection/worldCatalogCore";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { leaveInspection } from "../../store/presentation/inspectionActions";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { refreshInstalledWorlds, useWorldCatalog } from "../../store/selection/worldCatalog";
import { useWorldStore, type MapSnapshot } from "../../store/world/worldStore";
import type { DistrictSize } from "../generation/coastalDistrict";
import { coastalMap, COASTAL_MAP_ID } from "../generation/coastalMap";
import { initialMapLayout, parseLayout, parseLayoutText } from "../document/layoutDocument";
import {
  editableBoxes,
  mapExport,
  parseMapText,
  type MapDocument,
} from "../document/mapDocument";
import { sourceSpawns } from "../document/spawnDocument";
import {
  sectorAuthoringManifest,
  type AcceptedSectorEdit,
} from "../document/sectorEditTransaction";
import { builderStorageKey, useBuilderStore } from "./builderStore";
import { layoutStorageKey, useLayoutStore } from "./layoutStore";
import {
  activeWorldProjectId,
  activateWorldProject,
  persistWorldProject,
  updateWorldProject,
  forgetCommittedProject,
  useWorldProjectStore,
} from "./worldProjectStore";
import {
  listStoredWorldProjects,
  dismissLegacyWorldProject,
  legacyWorldProjectDismissed,
  makeWorldProject,
  readStoredWorldProject,
  removeStoredWorldProject,
  restoreLegacyWorldProjectMigration,
  updateWorldProjectDocument,
  updateWorldProjectSectorAcceptance,
  worldProjectName,
  type CreateWorldProjectInput,
  type StoredWorldProject,
} from "./worldProjectStorage";
import { useWorldEditorNavigation } from "./worldEditorNavigation";
import { worldProjectErrorMessage } from "./worldProjectErrors";
import {requestSocial} from '../../net/socialClient';
import {useSocialStore} from '../../store/social/socialStore';
let request = 0;
const bundledSources = new Map<string, MapDocument>();
type LayoutSession = Pick<
  ReturnType<typeof useLayoutStore.getState>,
  | "doc"
  | "projectId"
  | "saved"
  | "past"
  | "future"
  | "selected"
  | "cursor"
  | "placementYaw"
  | "focusedPlace"
  | "focus"
  | "selectedSpawn"
  | "placementLevel"
>;
type BuilderSession = Pick<ReturnType<typeof useBuilderStore.getState>,
  "saved" | "past" | "future" | "selected" | "bounds" | "view" | "preset" | "zoom">;
const sessions = new Map<
  string,
  { source: MapDocument; builder: BuilderSession; layout: LayoutSession }
>();
const migrations = new Map<string, Promise<unknown>>();
function orderedMigration<T>(mapId: string, task: () => Promise<T>): Promise<T> {
  const result = (migrations.get(mapId) ?? Promise.resolve()).catch(() => {}).then(task);
  migrations.set(mapId, result);
  void result.finally(() => { if (migrations.get(mapId) === result) migrations.delete(mapId); }).catch(() => {});
  return result;
}
const sessionKey = (mapId: string, projectId = activeWorldProjectId(mapId)) =>
  projectId ? `project:${projectId}` : `map:${mapId}`;
// Offline previews supply the same real fixtures without replacing global fetch.
export function configureBuilderMapSources(sources: MapDocument[]) {
  bundledSources.clear();
  for (const source of sources) bundledSources.set(source.map_id, source);
}
const editing = () => {
  const ui = useUIStore.getState();
  return ui.screen === "world_builder" || ui.overlay === "world_builder";
};
const navigationContext = () => ({
  screen: useUIStore.getState().screen,
  overlay: useUIStore.getState().overlay,
  revision: useWorldProjectStore.getState().selectionRevision,
});
const sameNavigationContext = (context: ReturnType<typeof navigationContext>) =>
  context.screen === useUIStore.getState().screen && context.overlay === useUIStore.getState().overlay &&
  context.revision === useWorldProjectStore.getState().selectionRevision;
function projectError(error: unknown) {
  const status = worldProjectErrorMessage(error, "Could not save this browser project.");
  useWorldProjectStore.setState({ status });
  useBuilderStore.setState({ status });
  useLayoutStore.setState({ status });
  return status;
}

/** Save both authoring stores in one project record; legacy map slots retain
 * their existing format and are never used by a named project. */
export async function saveActiveWorldProject() {
  const builder = useBuilderStore.getState(), layout = useLayoutStore.getState();
  if (!builder.doc || !layout.doc || builder.doc.map_id !== layout.doc.map_id) return false;
  const id = activeWorldProjectId(builder.doc.map_id);
  const revision = useWorldProjectStore.getState().selectionRevision;
  const source = builder.doc, authored = layout.doc;
  if (!id) {
    const savedSource = await builder.save();
    if (revision !== useWorldProjectStore.getState().selectionRevision) return false;
    return await layout.save() && savedSource;
  }
  try {
    await updateWorldProject(id, record => updateWorldProjectDocument(record, source, authored));
    if (revision !== useWorldProjectStore.getState().selectionRevision || activeWorldProjectId(source.map_id) !== id) return true;
    const status = useBuilderStore.getState().doc === source && useLayoutStore.getState().doc === authored
      ? "Project saved in this browser." : "New edits are waiting to save.";
    useBuilderStore.setState({ saved: source, status });
    useLayoutStore.setState({ saved: authored, status });
    return true;
  } catch (error) {
    if (revision === useWorldProjectStore.getState().selectionRevision) projectError(error);
    return false;
  }
}

const sameDocument = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function acceptedLayoutMatchesOpenProject(current: ReturnType<typeof useLayoutStore.getState>["doc"],
  accepted: AcceptedSectorEdit) {
  if (!current || current.map_id !== accepted.layout.map_id) return false;
  const nextLayout = parseLayout(accepted.layout, current.map_id);
  if (!sameDocument(current.groups, nextLayout.groups) ||
      !sameDocument(current.spawns, nextLayout.spawns) ||
      current.objects.length !== nextLayout.objects.length) return false;
  const replacements = new Set(accepted.receipt.object_ids);
  const next = new Map(nextLayout.objects.map(object => [object.id, object]));
  return next.size === nextLayout.objects.length && current.objects.every(object => {
    const updated = next.get(object.id);
    return !!updated && (replacements.has(object.id) || sameDocument(object, updated));
  });
}

/** Commit one already-validated bounded sector acceptance to the active browser
 * project. Persistence completes before either editor store advances, and a
 * project switch leaves the newly selected editor untouched. */
export async function saveActiveSectorAcceptance(accepted: AcceptedSectorEdit) {
  const builder = useBuilderStore.getState(), layout = useLayoutStore.getState();
  if (!builder.doc || !layout.doc || builder.doc.map_id !== layout.doc.map_id) return false;
  const id = activeWorldProjectId(builder.doc.map_id);
  if (!id || builder.projectId !== id || layout.projectId !== id) return false;
  const revision = useWorldProjectStore.getState().selectionRevision;
  const source = builder.doc, authored = layout.doc;
  try {
    const manifest = sectorAuthoringManifest(source.regional_manifest, source.map_id);
    if (!manifest || accepted.receipt.world_id !== manifest.world_id ||
        accepted.receipt.map_id !== source.map_id ||
        accepted.receipt.base_source_hash !== manifest.source_hash ||
        accepted.manifest.source_hash !== accepted.receipt.next_source_hash ||
        builder.saved !== source || layout.saved !== authored ||
        !acceptedLayoutMatchesOpenProject(authored, accepted)) {
      throw Error("Accepted sector edit does not match the saved active project.");
    }
    const saved = await updateWorldProject(id, record => {
      if (!sameDocument(record.document, source))
        throw Error("The saved project changed before the accepted sector edit committed.");
      return updateWorldProjectSectorAcceptance(record, source, accepted);
    });
    if (revision !== useWorldProjectStore.getState().selectionRevision ||
        activeWorldProjectId(source.map_id) !== id ||
        useBuilderStore.getState().doc !== source || useLayoutStore.getState().doc !== authored) return true;
    const nextSource = saved.document;
    const nextLayout = parseLayout(saved.document.authored_layout, saved.project.mapId);
    useBuilderStore.getState().commit(nextSource);
    useLayoutStore.getState().commit(nextLayout, "Accepted sector edit saved in this project.");
    const status = "Accepted sector edit saved in this browser project.";
    useBuilderStore.setState({ saved: useBuilderStore.getState().doc, status });
    useLayoutStore.setState({ saved: useLayoutStore.getState().doc, status });
    return true;
  } catch (error) {
    if (revision === useWorldProjectStore.getState().selectionRevision &&
        activeWorldProjectId(source.map_id) === id) projectError(error);
    return false;
  }
}

async function rememberWorld() {
  window.dispatchEvent(
    new Event("avenlab:cancel-authoring", { cancelable: true }),
  );
  const source = useBuilderStore.getState().doc,
    s = useLayoutStore.getState(), revision = useWorldProjectStore.getState().selectionRevision;
  if (!source || s.doc?.map_id !== source.map_id) return true;
  const key = sessionKey(source.map_id);
  if (activeWorldProjectId(source.map_id)) {
    if ((s.doc !== s.saved || source !== useBuilderStore.getState().saved) && !await saveActiveWorldProject()) return false;
  } else {
    if (s.doc !== s.saved && !await s.save()) return false;
    const builder = useBuilderStore.getState();
    if (builder.past.length && builder.doc !== builder.saved && !await builder.save()) return false;
  }
  const current = useLayoutStore.getState();
  const builder = useBuilderStore.getState();
  if (revision !== useWorldProjectStore.getState().selectionRevision) return false;
  if (source !== builder.doc || s.doc !== current.doc) {
    projectError(Error("The draft changed while saving. Save again before leaving this world."));
    return false;
  }
  sessions.set(key, {
    source,
    builder: {
      saved: builder.saved, past: builder.past, future: builder.future,
      selected: builder.selected, bounds: builder.bounds, view: builder.view,
      preset: builder.preset, zoom: builder.zoom,
    },
    layout: {
      doc: current.doc,
      projectId: current.projectId,
      saved: current.saved,
      past: current.past,
      future: current.future,
      selected: current.selected,
      cursor: current.cursor,
      placementYaw: current.placementYaw,
      focus: current.focus,
      focusedPlace: current.focusedPlace,
      selectedSpawn: current.selectedSpawn,
      placementLevel: current.placementLevel,
    },
  });
  return true;
}

function restoreProject(record: StoredWorldProject) {
  const cached = sessions.get(sessionKey(record.project.mapId, record.project.id));
  const doc = cached?.source ?? record.document;
  const layout = parseLayout(record.document.authored_layout, doc.map_id);
  activateWorldProject(record.project);
  useWorldEditorNavigation.getState().reset();
  useBuilderStore.getState().load(doc, `Local project · ${record.project.name}`, true);
  if (cached) useBuilderStore.setState(cached.builder);
  useBuilderStore.setState({ workspace: "layout", presentation: "workspace", loadingMap: null });
  useLayoutStore.setState({
    ...(cached?.layout ?? {
      doc: layout, saved: layout, past: [], future: [], selected: null,
      selectedSpawn: null, placementLevel: "ground", placementYaw: 0,
      cursor: [0, doc.surface.road_y, 0], focus: "layout", focusedPlace: null,
    }),
    projectId: record.project.id,
    placing: null, reference: false,
    cameraRevision: useLayoutStore.getState().cameraRevision + 1,
    status: "Project ready · saved in this browser.",
  });
  const selected = useWorldCatalog.getState().maps.findIndex(map => map.id === doc.map_id);
  if (selected >= 0) useSelectionStore.setState({ mapIndex: selected });
}

export async function createWorldProject(input: CreateWorldProjectInput) {
  const token = ++request;
  const context = navigationContext();
  const candidate = makeWorldProject(input);
  if (!await rememberWorld()) throw Error(useWorldProjectStore.getState().status);
  if (token !== request || !sameNavigationContext(context)) throw Error("A newer world selection replaced this action.");
  const record = await persistWorldProject(candidate);
  if (token === request && sameNavigationContext(context)) restoreProject(record);
  return record.project;
}

export async function openWorldProject(id: string) {
  const token = ++request;
  const context = navigationContext();
  if (!await rememberWorld()) throw Error(useWorldProjectStore.getState().status);
  if (token !== request || !sameNavigationContext(context)) return;
  const record = await readStoredWorldProject(id);
  if (token === request && sameNavigationContext(context)) restoreProject(record);
}

export async function returnToWorldProjects() {
  const token = ++request;
  const context = navigationContext();
  if (!await rememberWorld() || token !== request || !sameNavigationContext(context)) return false;
  useInputStore.getState().releaseControls();
  await useWorldProjectStore.getState().refresh();
  if (token !== request || !sameNavigationContext(context)) return false;
  useWorldProjectStore.setState({ view: "projects" });
  useBuilderStore.setState({ workspace: "layout", presentation: "workspace", loadingMap: null });
  return true;
}

export async function renameWorldProject(id: string, name: string) {
  const title = worldProjectName(name);
  if (useWorldProjectStore.getState().activeProjectId === id && useLayoutStore.getState().doc) {
    const layout = useLayoutStore.getState();
    layout.commit({ ...layout.doc!, title }, "World project renamed.");
    if (!await saveActiveWorldProject()) throw Error(useWorldProjectStore.getState().status);
    return (await readStoredWorldProject(id)).project;
  }
  const updated = await updateWorldProject(id, record => {
    const layout = parseLayout(record.document.authored_layout, record.project.mapId);
    return updateWorldProjectDocument(record, record.document, { ...layout, title });
  });
  sessions.delete(sessionKey(updated.project.mapId, id));
  return updated.project;
}

/** Removing a browser draft never sends world_delete or changes shared data. */
export async function removeWorldProject(id: string) {
  const record = await readStoredWorldProject(id);
  if (record.project.legacyMapId) await orderedMigration(record.project.legacyMapId,
    () => dismissLegacyWorldProject(id, record.project.legacyMapId!));
  else await removeStoredWorldProject(id);
  forgetCommittedProject(id);
  sessions.delete(sessionKey(record.project.mapId, id));
  if (useWorldProjectStore.getState().activeProjectId === id) {
    request++;
    activateWorldProject(null);
    useWorldEditorNavigation.getState().reset();
    useWorldProjectStore.setState({ view: "projects" });
    useBuilderStore.setState({ doc: null, saved: null, projectId: null, past: [], future: [], selected: null, bounds: null, loadingMap: null });
    useLayoutStore.setState({ doc: null, saved: null, projectId: null, past: [], future: [], selected: null, selectedSpawn: null, placing: null });
  }
  await useWorldProjectStore.getState().refresh();
}

/** Copy, never move, old map-keyed drafts. Existing migrated projects win so
 * revisiting the picker cannot replace newer work with an old browser slot. */
export async function importLegacyWorldProject(mapId: string, name?: string, automatic = false) {
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(mapId)) throw Error("Invalid map ID.");
  return orderedMigration(mapId, async () => {
  if (automatic && await legacyWorldProjectDismissed(mapId)) return null;
  const existing = (await listStoredWorldProjects()).find(project => project.legacyMapId === mapId);
  if (existing) return existing;
  const sourceText = localStorage.getItem(builderStorageKey(mapId));
  const layoutText = localStorage.getItem(layoutStorageKey(mapId));
  if (!sourceText && !layoutText) throw Error("No legacy browser draft for this map.");
  const installed = installedMapId(mapId);
  const source = sourceText ? parseMapText(sourceText, mapId)
    : installed === mapId ? await readWorld(mapId) : await readInstalledWorld(installed);
  const layout = layoutText ? parseLayoutText(layoutText, mapId)
    : parseLayout(initialMapLayout(mapId, source.authored_layout), mapId);
  // A second caller may have finished while the source was loading.
  const migrated = (await listStoredWorldProjects()).find(project => project.legacyMapId === mapId);
  if (migrated) return migrated;
  const record = await persistWorldProject(makeWorldProject({ name: name ?? layout.title, source, layout: { ...layout, map_id: source.map_id } },
    { id: `legacy-${mapId}`, legacyMapId: mapId }), { existingWins: true, revive: !automatic });
  await restoreLegacyWorldProjectMigration(mapId);
  return record.project;
  });
}

export async function migrateLegacyWorldProjects() {
  const prefixes = [builderStorageKey(""), layoutStorageKey("")];
  const maps = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const prefix = prefixes.find(value => key?.startsWith(value));
      if (key && prefix) maps.add(key.slice(prefix.length));
    }
  } catch (error) {
    projectError(error);
    return [];
  }
  const migrated = [];
  for (const mapId of maps) {
    try {
      const project = await importLegacyWorldProject(mapId, undefined, true);
      if (project) migrated.push(project);
    }
    catch (error) { projectError(error); }
  }
  await useWorldProjectStore.getState().refresh();
  return migrated;
}
async function readWorld(mapId: string) {
  const embedded = bundledSources.get(mapId);
  if (embedded) return embedded;
  let text: string | null = null;
  try {
    text = localStorage.getItem(builderStorageKey(mapId));
  } catch {
    /* In-memory sessions still retain work. */
  }
  if (text) {
    try {
      return parseMapText(text, mapId);
    } catch {
      /* Load the bundled map if a saved source is corrupt. */
    }
  }
  if(useSocialStore.getState().view?.alpha?.active?.mode==='editor'){
    try{
      const result=await requestSocial('editor_document_get',{map:mapId});
      if(result.document)return parseMapText(JSON.stringify(result.document),mapId);
    }catch{/* Older servers and disconnected previews use the bundled source. */}
  }
  return readInstalledWorld(mapId);
}

async function readInstalledWorld(mapId: string) {
  const embedded = bundledSources.get(mapId);
  if (embedded) return embedded;
  const response = await fetch(`/world-builder/${mapId}_colliders.json`);
  if (!response.ok)
    throw Error(
      "Map source unavailable. Run the frontend build to refresh world definitions.",
    );
  return parseMapText(await response.text(), mapId);
}
export async function loadSavedWorldDraft(worldId: number, requestedMap: string) {
  const map = installedMapId(requestedMap);
  if (!Number.isSafeInteger(worldId) || worldId <= 0 || !/^[a-zA-Z0-9_-]{1,96}$/.test(map))
    throw Error("Choose a valid saved world.");
  const token = ++request;
  const context = navigationContext();
  if (!await rememberWorld()) throw Error(useWorldProjectStore.getState().status);
  if (token !== request || !editing() || !sameNavigationContext(context)) return;
  const result = await requestSocial("editor_document_get", {world_id:worldId, map});
  if (token !== request || !editing()) return;
  let source = result.document;
  if (!source) {
    const response = await fetch(`/world-builder/${map}_colliders.json`);
    if (!response.ok) throw Error("The installed source is unavailable.");
    source = await response.json();
  }
  const doc = parseMapText(JSON.stringify(source), map);
  const layout = parseLayout(initialMapLayout(map, doc.authored_layout), map);
  layout.spawns ??= sourceSpawns(doc);
  if (token !== request || !editing()) return;
  if (!await rememberWorld()) throw Error(useWorldProjectStore.getState().status);
  if (token !== request || !editing()) return;
  const name = useSocialStore.getState().view?.worlds?.find(world => world.id === worldId)?.name ?? layout.title;
  const candidate = makeWorldProject({ name, source: doc, layout }, { id: `saved-world-${worldId}`, savedWorldId: worldId });
  const existing = (await listStoredWorldProjects()).find(project => project.id === candidate.project.id);
  if (token !== request || !editing()) return;
  if (existing) candidate.project.createdAt = existing.createdAt;
  const record = await persistWorldProject(candidate, { revive: true });
  if (token !== request || !editing() || !sameNavigationContext(context)) return;
  sessions.delete(sessionKey(map, record.project.id));
  restoreProject(record);
}

export async function switchBuilderWorld(requestedMap: string) {
  const mapId = installedMapId(requestedMap);
  if (!editing()) return;
  const mapCatalog=useWorldCatalog.getState().maps;
  if (
    !/^[a-zA-Z0-9_-]{1,96}$/.test(mapId) ||
    (!mapCatalog.some((m) => m.id === mapId) &&
      !bundledSources.has(mapId))
  )
    throw Error("Unknown editor world");
  const token = ++request;
  const selection = mapCatalog.findIndex(m => m.id === mapId);
  if (selection >= 0) useSelectionStore.setState({ mapIndex: selection });
  if (useBuilderStore.getState().doc?.map_id === mapId && !useWorldProjectStore.getState().activeProjectId) {
    useWorldProjectStore.setState({ view: "editor" });
    useBuilderStore.setState({ loadingMap: null });
    return;
  }
  if (!await rememberWorld() || token !== request || !editing()) return;
  useBuilderStore.setState({ loadingMap: mapId, status: "Opening world…" });
  useLayoutStore.setState({ placing: null, status: "Opening world…" });
  try {
    const session = sessions.get(sessionKey(mapId, null)),
      doc = session?.source ?? (await readWorld(mapId));
    if (token !== request || !editing()) return;
    if (!await rememberWorld() || token !== request || !editing()) return;
    activateWorldProject(null);
    useWorldEditorNavigation.getState().reset();
    useBuilderStore
      .getState()
      .load(
        doc,
        "World editor · " +
          (mapCatalog.find((m) => m.id === mapId)?.name ?? mapId),
      );
    if (session) {
      useBuilderStore.setState(session.builder);
      useLayoutStore.setState({
        ...session.layout,
        projectId: null,
        placing: null,
        reference: false,
        cameraRevision: useLayoutStore.getState().cameraRevision + 1,
        status: "World restored · local draft.",
      });
    } else {
      await useLayoutStore
        .getState()
        .initialize(
          doc.map_id,
          initialMapLayout(doc.map_id, doc.authored_layout),
          sourceSpawns(doc),
        );
      if (token !== request || !editing()) return;
      useLayoutStore.setState({
        cursor: [0, doc.surface.road_y, 0],
        focus: "layout",
        status: "World ready · local draft.",
      });
    }
  } catch (error) {
    if (token === request) {
      const status =
        error instanceof Error ? error.message : "Could not open world";
      useBuilderStore.setState({ status });
      useLayoutStore.setState({ status });
    }
  } finally {
    if (token === request) useBuilderStore.setState({ loadingMap: null });
  }
}
export function compareLiveTemplate(doc: MapDocument, map: MapSnapshot) {
  const chunk = map.chunks[0],
    live =
      chunk &&
      map.collider_chunks?.find((c) => c.x === chunk.x && c.z === chunk.z);
  if (!chunk || !live) return "Live collider comparison unavailable";
  const boxes = editableBoxes(doc),
    matches =
      boxes.length === live.boxes.length &&
      boxes.every((b) => {
        const box = live.boxes.find((v) => v.id === b.id);
        return (
          box &&
          b.center.every(
            (v, i) => Math.abs(v + chunk.origin[i] - box.center[i]) < 0.002,
          ) &&
          b.half.every((v, i) => Math.abs(v - box.half_extents[i]) < 0.002)
        );
      });
  return matches
    ? "Source matches loaded collider template"
    : "Source differs from server · Draft preview only";
}
export async function openWorldBuilder() {
  const ui = useUIStore.getState(),
    map = useWorldStore.getState().map;
  if (ui.screen !== "sandbox" || ui.isModeLoading || !map) return;
  const token = ++request;
  leaveInspection();
  useInputStore.getState().releaseControls();
  ui.setOverlay("world_builder");
  useWorldProjectStore.setState({ view: "editor" });
  const state = useBuilderStore.getState();
  if (state.doc?.map_id === map.map_id &&
      (!useWorldProjectStore.getState().activeProjectId || useSocialStore.getState().view?.alpha?.active?.mode === "editor")) return;
  if (!await rememberWorld() || token !== request) return;
  activateWorldProject(null);
  useWorldEditorNavigation.getState().reset();
  useBuilderStore.setState({ doc: null, status: "Loading map definition…" });
  try {
    let text: string | null = null;
    try {
      text = localStorage.getItem(builderStorageKey(map.map_id));
    } catch {
      /* Export remains available if storage is blocked. */
    }
    let doc: MapDocument | null = null;
    if (text) {
      try {
        doc = parseMapText(text, map.map_id);
      } catch {
        /* A corrupt saved draft cannot block the bundled definition. */
      }
    }
    const saved = doc !== null;
    if (!doc) {
      if (!/^[a-zA-Z0-9_-]{1,96}$/.test(map.map_id))
        throw Error("Invalid map id");
      if(useSocialStore.getState().view?.alpha?.active?.mode==='editor'){
        try{
          const remote=await requestSocial('editor_document_get',{map:map.map_id});
          if(remote.document)doc=parseMapText(JSON.stringify(remote.document),map.map_id);
        }catch{/* Old server builds may not expose the saved revision yet. */}
      }
    }
    if(!doc){
      const response = await fetch(
        `/world-builder/${map.map_id}_colliders.json`,
      );
      if (!response.ok)
        throw Error(
          "Import the server map JSON to begin. Run the frontend build to refresh bundled definitions.",
        );
      doc = parseMapText(await response.text(), map.map_id);
    }
    if (
      useBuilderStore.getState().doc ||
      token !== request ||
      useUIStore.getState().overlay !== "world_builder" ||
      useWorldStore.getState().map?.map_id !== map.map_id
    )
      return;
    state.load(
      doc,
      `${saved ? "Browser draft" : "Server source"} · ${compareLiveTemplate(doc, map)}`,
      saved,
    );
  } catch (error) {
    if (
      !useBuilderStore.getState().doc &&
      token === request &&
      useUIStore.getState().overlay === "world_builder"
    )
      useBuilderStore.setState({
        status:
          error instanceof Error ? error.message : "Map definition unavailable",
      });
  }
}
export async function loadStandaloneBuilder() {
  if (useBuilderStore.getState().loadingMap) return;
  const token = request;
  await refreshInstalledWorlds();
  if (token !== request || useUIStore.getState().screen !== "world_builder") return;
  const mapId =
    useSelectionStore.getState().getSelectedMap().id;
  if(!mapId){
    useBuilderStore.setState({status:useWorldCatalog.getState().status});
    return;
  }
  await switchBuilderWorld(mapId);
}
export async function finishBuilderEdits() {
  const token = ++request;
  const context = navigationContext();
  if (!await rememberWorld() || token !== request || !sameNavigationContext(context)) return false;
  const layout = useLayoutStore.getState();
  if (layout.doc && layout.doc !== layout.saved && !await layout.save()) return false;
  if (token !== request || !sameNavigationContext(context)) return false;
  useInputStore.getState().releaseControls();
  useBuilderStore.setState({ workspace: "layout", presentation: "workspace", loadingMap: null });
  return true;
}
export async function closeWorldBuilder() {
  if (!await finishBuilderEdits()) return false;
  const ui = useUIStore.getState();
  if (ui.screen === "world_builder") ui.setScreen("main");
  else ui.setOverlay(ui.screen === "sandbox" ? "pause" : null);
  return true;
}
export function exportBuilderMap() {
  let doc = useBuilderStore.getState().doc;
  if (!doc) return;
  const layout = useLayoutStore.getState().doc;
  if (activeWorldProjectId(doc.map_id) && layout?.map_id === doc.map_id)
    doc = { ...doc, authored_layout: layout };
  const url = URL.createObjectURL(
      new Blob([mapExport(doc)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = `${doc.map_id}_colliders.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  useBuilderStore.setState({
    status: "Exported server map JSON · Install it and restart Rust to apply.",
  });
}

/** Generation has its own identity and save keys; the source world is retained. */
export async function openCoastalDistrict() {
  await switchBuilderWorld(COASTAL_MAP_ID);
  if (useBuilderStore.getState().doc?.map_id !== COASTAL_MAP_ID)
    throw Error("Could not open Coastal District. Refresh the frontend map definitions first.");
}
export function replaceCoastalDistrict(seed: number, size: DistrictSize = "chunk", landBridge = true) {
  if (useBuilderStore.getState().doc?.map_id !== COASTAL_MAP_ID)
    throw Error("Open Coastal District before generating.");
  const doc = coastalMap(seed, size, landBridge);
  useLayoutStore.getState().commit(parseLayout(doc.authored_layout, COASTAL_MAP_ID),
    "Coastal District generated · independent browser draft. Apply & Test Drive rebuilds the live editor.");
  useLayoutStore.setState({ selected: null, selectedSpawn: null, placing: null, reference: false,
    focus: "layout", cameraRevision: useLayoutStore.getState().cameraRevision + 1 });
  // Persist the complete source as well as the editable layout under the new ID.
  useBuilderStore.getState().load(doc, "Coastal District · generated source");
  useBuilderStore.getState().save();
  useLayoutStore.getState().save();
}
