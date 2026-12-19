import isEqual from "lodash-es/isEqual.js";
import { installedMapId } from "../../store/selection/worldCatalogCore.ts";
import { worldProjectDatabase } from "./worldProjectDatabase.ts";
import {
  initialMapLayout,
  parseLayout,
  type WorldLayout,
} from "../document/layoutDocument.ts";
import {
  MAX_JSON_BYTES,
  installedMapDocument,
  parseMapDocument,
  type MapDocument,
} from "../document/mapDocument.ts";
import { sourceSpawns } from "../document/spawnDocument.ts";
import {
  retainedSectorEditAcceptance,
  sectorAuthoringManifest,
  type AcceptedSectorEdit,
  type SectorEditAcceptance,
} from "../document/sectorEditTransaction.ts";

export type WorldProjectSummary = {
  id: string;
  name: string;
  mapId: string;
  kind: "local-draft" | "saved-world-draft";
  createdAt: number;
  updatedAt: number;
  template?: string;
  /** A reference to existing server authority, never a new server world ID. */
  savedWorldId?: number;
  legacyMapId?: string;
};

export type StoredWorldProject = {
  format: "avensky-world-project";
  version: 1;
  project: WorldProjectSummary;
  /** Keep the complete source, including anchors and other source metadata. */
  document: MapDocument;
  /** Latest accepted bounded sector edit, retained with its matching source. */
  sector_edit_acceptance?: SectorEditAcceptance;
};

export type CreateWorldProjectInput = {
  name: string;
  source: MapDocument;
  layout?: WorldLayout;
  template?: string;
};

export type ProjectStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
let prefix = "avenlab-world-project-v1:";
const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,160}$/.test(id);

export function configureWorldProjectPreview() {
  prefix = "avenlab-world-project-preview-v1:";
}

function dismissedMigrationKeys(mapId: string, storage: ProjectStorage) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const text = storage.getItem(key);
    if (!text || text.length > 512) continue;
    try {
      const record = JSON.parse(text);
      if (record.format === "avensky-world-project-removed" && record.mapId === mapId) keys.push(key);
    } catch { /* Ordinary project validation reports malformed documents. */ }
  }
  return keys;
}

function localLegacyWorldProjectDismissed(mapId: string, storage: ProjectStorage = localStorage) {
  return dismissedMigrationKeys(mapId, storage).length > 0;
}

/** Preserve original legacy bytes without re-creating a project the user
 * deliberately removed. Replacing the large record with a small marker also
 * lets deletion free quota without needing a new storage key first. */
function localDismissLegacyWorldProject(id: string, mapId: string, storage: ProjectStorage = localStorage) {
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(mapId)) throw Error("Invalid legacy map ID.");
  storage.setItem(worldProjectStorageKey(id), JSON.stringify({ format: "avensky-world-project-removed", mapId }));
}

function localRestoreLegacyWorldProjectMigration(mapId: string, storage: ProjectStorage = localStorage) {
  for (const key of dismissedMigrationKeys(mapId, storage)) storage.removeItem(key);
}

export function worldProjectStorageKey(id: string) {
  if (!validId(id)) throw Error("Invalid world project ID.");
  return prefix + id;
}

export function worldProjectName(value: unknown) {
  // eslint-disable-next-line no-control-regex -- Control characters are not valid display names.
  if (typeof value !== "string" || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value))
    throw Error("Use a world name of 1–80 characters.");
  return value.trim();
}

function projectSummary(value: unknown): WorldProjectSummary {
  if (!value || typeof value !== "object") throw Error("Invalid world project.");
  const project = value as WorldProjectSummary;
  if (!validId(project.id) || typeof project.mapId !== "string" || !/^[a-zA-Z0-9_-]{1,96}$/.test(project.mapId) ||
      !["local-draft", "saved-world-draft"].includes(project.kind) ||
      !Number.isSafeInteger(project.createdAt) || project.createdAt < 0 ||
      !Number.isSafeInteger(project.updatedAt) || project.updatedAt < project.createdAt)
    throw Error("Invalid world project metadata.");
  if (project.kind === "saved-world-draft" &&
      (!Number.isSafeInteger(project.savedWorldId) || (project.savedWorldId ?? 0) <= 0))
    throw Error("Invalid saved world reference.");
  if (project.kind === "local-draft" && project.savedWorldId !== undefined)
    throw Error("A local project cannot claim a saved world identity.");
  if (project.template !== undefined && (typeof project.template !== "string" || project.template.length > 160))
    throw Error("Invalid world template reference.");
  if (project.legacyMapId !== undefined && project.legacyMapId !== project.mapId &&
      installedMapId(project.legacyMapId) !== project.mapId)
    throw Error("Invalid legacy draft reference.");
  return { ...project, name: worldProjectName(project.name) };
}

export function parseStoredWorldProject(value: unknown, expectedId?: string): StoredWorldProject {
  if (!value || typeof value !== "object") throw Error("Invalid world project.");
  const candidate = value as StoredWorldProject;
  if (candidate.format !== "avensky-world-project" || candidate.version !== 1)
    throw Error("Unsupported world project format.");
  const project = projectSummary(candidate.project);
  if (expectedId !== undefined && project.id !== expectedId)
    throw Error("The project ID does not match its saved document.");
  const document = parseMapDocument(candidate.document, project.mapId);
  if (!document.authored_layout) throw Error("The project has no editable layout.");
  const installed = installedMapDocument(document);
  let acceptance: SectorEditAcceptance | undefined;
  if (candidate.sector_edit_acceptance !== undefined) {
    const manifest = sectorAuthoringManifest(installed.regional_manifest, installed.map_id);
    if (!manifest) throw Error("The retained sector edit has no matching project manifest.");
    acceptance = retainedSectorEditAcceptance(
      parseLayout(installed.authored_layout, installed.map_id), manifest,
      candidate.sector_edit_acceptance);
  }
  return { format: "avensky-world-project", version: 1,
    project: { ...project, mapId: installedMapId(project.mapId) }, document: installed,
    ...(acceptance === undefined ? {} : { sector_edit_acceptance: acceptance }) };
}

function localReadStoredWorldProject(id: string, storage: ProjectStorage = localStorage) {
  const text = storage.getItem(worldProjectStorageKey(id));
  if (!text) throw Error("This world project is no longer saved in this browser.");
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  return parseStoredWorldProject(JSON.parse(text), id);
}

/** One key owns metadata, source and layout. Failed quota writes keep the
 * previous complete document; there is no separate index that can lose it. */
function localWriteStoredWorldProject(candidate: StoredWorldProject, storage: ProjectStorage = localStorage) {
  const record = parseStoredWorldProject(candidate);
  const text = JSON.stringify(record);
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  storage.setItem(worldProjectStorageKey(record.project.id), text);
  return record;
}

function localListStoredWorldProjects(storage: ProjectStorage = localStorage): WorldProjectSummary[] {
  const projects: WorldProjectSummary[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      projects.push(localReadStoredWorldProject(key.slice(prefix.length), storage).project);
    } catch {
      // Keep damaged records intact; one bad import must not hide other work.
    }
  }
  return projects.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

export function makeWorldProject(
  input: CreateWorldProjectInput,
  identity: { id?: string; savedWorldId?: number; legacyMapId?: string } = {},
): StoredWorldProject {
  const name = worldProjectName(input.name);
  const source = parseMapDocument(input.source);
  const layout = parseLayout(input.layout ?? initialMapLayout(source.map_id, source.authored_layout), source.map_id);
  layout.title = name;
  layout.spawns ??= sourceSpawns(source);
  const now = Date.now();
  const id = identity.id ?? `project-${globalThis.crypto?.randomUUID?.() ?? `${now.toString(36)}-${Math.random().toString(36).slice(2)}`}`;
  return parseStoredWorldProject({
    format: "avensky-world-project",
    version: 1,
    project: {
      id, name, mapId: source.map_id,
      kind: identity.savedWorldId === undefined ? "local-draft" : "saved-world-draft",
      createdAt: now, updatedAt: now,
      ...(input.template === undefined ? {} : { template: input.template }),
      ...(identity.savedWorldId === undefined ? {} : { savedWorldId: identity.savedWorldId }),
      ...(identity.legacyMapId === undefined ? {} : { legacyMapId: identity.legacyMapId }),
    },
    document: { ...source, authored_layout: layout },
  });
}

export function updateWorldProjectDocument(
  record: StoredWorldProject,
  source: MapDocument,
  layout: WorldLayout,
): StoredWorldProject {
  const document = parseMapDocument(source, record.project.mapId);
  const authored = parseLayout(layout, record.project.mapId);
  const nextDocument = { ...document, authored_layout: authored };
  const next = { ...record };
  // Saving a reopened accepted copy may recreate equivalent source objects.
  // Any change to the complete document invalidates the previous acceptance.
  if (next.sector_edit_acceptance && !isEqual(record.document, nextDocument))
    delete next.sector_edit_acceptance;
  return {
    ...next,
    project: {
      ...record.project,
      name: worldProjectName(authored.title),
      updatedAt: Math.max(Date.now(), record.project.createdAt),
    },
    document: nextDocument,
  };
}

/** Retain one accepted sector edit in the existing atomic browser-project
 * handoff. Runtime residency and shared-world publication remain separate. */
export function updateWorldProjectSectorAcceptance(
  record: StoredWorldProject,
  source: MapDocument,
  accepted: AcceptedSectorEdit,
): StoredWorldProject {
  // The editor exposes only a subset of the manifest type. Validate the
  // complete retained payload and its new layout together before writing.
  const document = parseMapDocument({
    ...source, authored_layout: accepted.layout, regional_manifest: accepted.manifest,
  }, record.project.mapId);
  const updated = updateWorldProjectDocument(record, document, accepted.layout);
  return parseStoredWorldProject({ ...updated,
    sector_edit_acceptance: retainedSectorEditAcceptance(accepted.layout,
      accepted.manifest, accepted.receipt) }, record.project.id);
}

function localRemoveStoredWorldProject(id: string, storage: ProjectStorage = localStorage) {
  storage.removeItem(worldProjectStorageKey(id));
}

type RemovedProject = { format: "avensky-world-project-removed"; mapId?: string };
const removed = (value: unknown): value is RemovedProject => !!value && typeof value === "object" &&
  "format" in value && value.format === "avensky-world-project-removed";
const missingProject = () => Error("This world project is no longer saved in this browser.");
const operations = new Map<string, Promise<unknown>>();

/** Same-tab calls are ordered; the database's read/write transaction also
 * protects read-modify-write updates against another open editor tab. */
function ordered<T>(key: string, task: () => Promise<T>): Promise<T> {
  const result = (operations.get(key) ?? Promise.resolve()).catch(() => {}).then(task);
  operations.set(key, result);
  void result.finally(() => { if (operations.get(key) === result) operations.delete(key); }).catch(() => {});
  return result;
}

function boundedProject(candidate: unknown, expectedId?: string) {
  const record = parseStoredWorldProject(candidate, expectedId);
  if (new TextEncoder().encode(JSON.stringify(record)).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  return record;
}

function legacyValue(key: string): unknown {
  const text = localStorage.getItem(key);
  if (!text) return undefined;
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  return JSON.parse(text);
}

async function readProject(key: string, id: string) {
  const database = worldProjectDatabase();
  if (!database) return localReadStoredWorldProject(id);
  const current = await database.read(key);
  if (removed(current)) throw missingProject();
  if (current !== undefined) return boundedProject(current, id);
  const legacy = legacyValue(key);
  if (removed(legacy) || legacy === undefined) throw missingProject();
  const record = boundedProject(legacy, id);
  // Migration is a copy. A failed copy still permits opening/exporting the
  // original, and a concurrent save or deletion always wins over old bytes.
  let migrated: unknown;
  try { migrated = await database.change(key, existing => existing ?? record); }
  catch { return record; }
  if (removed(migrated)) throw missingProject();
  return boundedProject(migrated, id);
}

export function readStoredWorldProject(id: string, storage: ProjectStorage): StoredWorldProject;
export function readStoredWorldProject(id: string): Promise<StoredWorldProject>;
export function readStoredWorldProject(id: string, storage?: ProjectStorage) {
  if (storage) return localReadStoredWorldProject(id, storage);
  const key = worldProjectStorageKey(id);
  return ordered(key, () => readProject(key, id));
}

export function writeStoredWorldProject(candidate: StoredWorldProject, storage: ProjectStorage): StoredWorldProject;
export function writeStoredWorldProject(candidate: StoredWorldProject): Promise<StoredWorldProject>;
export function writeStoredWorldProject(candidate: StoredWorldProject, storage?: ProjectStorage) {
  if (storage) return localWriteStoredWorldProject(candidate, storage);
  return commitWorldProject(candidate);
}

/** Explicit opening of a saved server world may recreate its removed local
 * draft. Ordinary autosaves cannot revive a deliberately deleted project. */
export type CommitWorldProjectOptions = { revive?: boolean; existingWins?: boolean };
export function commitWorldProject(candidate: StoredWorldProject, options: CommitWorldProjectOptions = {}) {
  const record = boundedProject(candidate), key = worldProjectStorageKey(record.project.id);
  return ordered(key, async () => {
    const database = worldProjectDatabase();
    if (!database) {
      const prior = legacyValue(key);
      if (!options.revive && removed(prior)) throw missingProject();
      if (options.existingWins && prior !== undefined && !removed(prior)) return boundedProject(prior, record.project.id);
      return localWriteStoredWorldProject(record);
    }
    return boundedProject(await database.change(key, current => {
      if (!options.revive && removed(current)) throw missingProject();
      if (options.existingWins && current !== undefined && !removed(current)) return boundedProject(current, record.project.id);
      return record;
    }), record.project.id);
  });
}

export function updateStoredWorldProject(id: string, update: (record: StoredWorldProject) => StoredWorldProject) {
  const key = worldProjectStorageKey(id);
  return ordered(key, async () => {
    const database = worldProjectDatabase();
    if (!database) return localWriteStoredWorldProject(boundedProject(update(localReadStoredWorldProject(id)), id));
    const current = await database.read(key);
    let fallback: unknown;
    if (current === undefined) fallback = legacyValue(key);
    return boundedProject(await database.change(key, latest => {
      const value = latest ?? fallback;
      if (removed(value) || value === undefined) throw missingProject();
      return boundedProject(update(boundedProject(value, id)), id);
    }), id);
  });
}

async function projectEntries() {
  const namespace = prefix;
  await Promise.allSettled([...operations.entries()].filter(([key]) => key.startsWith(namespace)).map(([, operation]) => operation));
  const database = worldProjectDatabase();
  if (!database) return localListStoredWorldProjects().map(project =>
    [worldProjectStorageKey(project.id), localReadStoredWorldProject(project.id)] as [string, unknown]);
  const entries = new Map(await database.entries(namespace));
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(namespace) || entries.has(key)) continue;
      let candidate: unknown;
      try {
        candidate = legacyValue(key);
        if (!removed(candidate)) candidate = boundedProject(candidate, key.slice(namespace.length));
      } catch { continue; } // Preserve damaged original bytes for recovery.
      try { candidate = await database.change(key, current => current ?? candidate); }
      catch { /* Listing an old draft must still work if its migration cannot. */ }
      entries.set(key, candidate);
    }
  } catch { /* IndexedDB projects remain available when legacy storage is blocked. */ }
  return [...entries];
}

export function listStoredWorldProjects(storage: ProjectStorage): WorldProjectSummary[];
export function listStoredWorldProjects(): Promise<WorldProjectSummary[]>;
export function listStoredWorldProjects(storage?: ProjectStorage) {
  if (storage) return localListStoredWorldProjects(storage);
  return projectEntries().then(entries => entries.flatMap(([key, value]) => {
    try { return [boundedProject(value, key.slice(prefix.length)).project]; }
    catch { return []; }
  }).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)));
}

async function removeProject(id: string, mapId?: string) {
  const key = worldProjectStorageKey(id);
  return ordered(key, async () => {
    const database = worldProjectDatabase();
    if (!database) {
      // Replacing the same key frees capacity and stops an already queued
      // stale write from recreating a deleted draft in fallback browsers too.
      localStorage.setItem(key, JSON.stringify({ format: "avensky-world-project-removed", ...(mapId ? { mapId } : {}) }));
      return;
    }
    await database.change(key, () => ({ format: "avensky-world-project-removed", ...(mapId ? { mapId } : {}) }));
    // Only explicit deletion removes the migrated copy. Unrelated projects and
    // the original map-keyed source/layout remain untouched.
    try {
      if (mapId) localDismissLegacyWorldProject(id, mapId);
      else localStorage.removeItem(key);
    } catch { /* The committed IndexedDB tombstone remains authoritative. */ }
  });
}

export function removeStoredWorldProject(id: string, storage: ProjectStorage): void;
export function removeStoredWorldProject(id: string): Promise<void>;
export function removeStoredWorldProject(id: string, storage?: ProjectStorage) {
  return storage ? localRemoveStoredWorldProject(id, storage) : removeProject(id);
}

export function dismissLegacyWorldProject(id: string, mapId: string, storage: ProjectStorage): void;
export function dismissLegacyWorldProject(id: string, mapId: string): Promise<void>;
export function dismissLegacyWorldProject(id: string, mapId: string, storage?: ProjectStorage) {
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(mapId)) throw Error("Invalid legacy map ID.");
  return storage ? localDismissLegacyWorldProject(id, mapId, storage) : removeProject(id, mapId);
}

export function legacyWorldProjectDismissed(mapId: string, storage: ProjectStorage): boolean;
export function legacyWorldProjectDismissed(mapId: string): Promise<boolean>;
export function legacyWorldProjectDismissed(mapId: string, storage?: ProjectStorage) {
  if (storage) return localLegacyWorldProjectDismissed(mapId, storage);
  if (!worldProjectDatabase()) return Promise.resolve(localLegacyWorldProjectDismissed(mapId));
  return projectEntries().then(entries => entries.some(([, value]) => removed(value) && value.mapId === mapId));
}

export function restoreLegacyWorldProjectMigration(mapId: string, storage: ProjectStorage): void;
export function restoreLegacyWorldProjectMigration(mapId: string): Promise<void>;
export function restoreLegacyWorldProjectMigration(mapId: string, storage?: ProjectStorage) {
  if (storage) return localRestoreLegacyWorldProjectMigration(mapId, storage);
  return (async () => {
    const database = worldProjectDatabase();
    if (database) for (const [key, value] of await database.entries(prefix)) {
      if (removed(value) && value.mapId === mapId)
        await database.change(key, current => removed(current) && current.mapId === mapId ? { format: "avensky-world-project-removed" } : current);
    }
    try { localRestoreLegacyWorldProjectMigration(mapId); }
    catch { if (!database) throw Error("Legacy browser storage is unavailable."); }
  })();
}
