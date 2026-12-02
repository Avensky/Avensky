import {
  initialMapLayout,
  parseLayout,
  type WorldLayout,
} from "../document/layoutDocument.ts";
import {
  MAX_JSON_BYTES,
  parseMapDocument,
  type MapDocument,
} from "../document/mapDocument.ts";
import { sourceSpawns } from "../document/spawnDocument.ts";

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
};

export type CreateWorldProjectInput = {
  name: string;
  source: MapDocument;
  layout?: WorldLayout;
  template?: string;
};

type ProjectStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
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

export function legacyWorldProjectDismissed(mapId: string, storage: ProjectStorage = localStorage) {
  return dismissedMigrationKeys(mapId, storage).length > 0;
}

/** Preserve original legacy bytes without re-creating a project the user
 * deliberately removed. Replacing the large record with a small marker also
 * lets deletion free quota without needing a new storage key first. */
export function dismissLegacyWorldProject(id: string, mapId: string, storage: ProjectStorage = localStorage) {
  if (!/^[a-zA-Z0-9_-]{1,96}$/.test(mapId)) throw Error("Invalid legacy map ID.");
  storage.setItem(worldProjectStorageKey(id), JSON.stringify({ format: "avensky-world-project-removed", mapId }));
}

export function restoreLegacyWorldProjectMigration(mapId: string, storage: ProjectStorage = localStorage) {
  for (const key of dismissedMigrationKeys(mapId, storage)) storage.removeItem(key);
}

export function worldProjectStorageKey(id: string) {
  if (!validId(id)) throw Error("Invalid world project ID.");
  return prefix + id;
}

export function worldProjectName(value: unknown) {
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
  if (project.legacyMapId !== undefined && project.legacyMapId !== project.mapId)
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
  return { format: "avensky-world-project", version: 1, project, document };
}

export function readStoredWorldProject(id: string, storage: ProjectStorage = localStorage) {
  const text = storage.getItem(worldProjectStorageKey(id));
  if (!text) throw Error("This world project is no longer saved in this browser.");
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  return parseStoredWorldProject(JSON.parse(text), id);
}

/** One key owns metadata, source and layout. Failed quota writes keep the
 * previous complete document; there is no separate index that can lose it. */
export function writeStoredWorldProject(candidate: StoredWorldProject, storage: ProjectStorage = localStorage) {
  const record = parseStoredWorldProject(candidate);
  const text = JSON.stringify(record);
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES + 4096)
    throw Error("World project exceeds the browser editor budget.");
  storage.setItem(worldProjectStorageKey(record.project.id), text);
  return record;
}

export function listStoredWorldProjects(storage: ProjectStorage = localStorage): WorldProjectSummary[] {
  const projects: WorldProjectSummary[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      projects.push(readStoredWorldProject(key.slice(prefix.length), storage).project);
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
  return {
    ...record,
    project: {
      ...record.project,
      name: worldProjectName(authored.title),
      updatedAt: Math.max(Date.now(), record.project.createdAt),
    },
    document: { ...document, authored_layout: authored },
  };
}

export function removeStoredWorldProject(id: string, storage: ProjectStorage = localStorage) {
  storage.removeItem(worldProjectStorageKey(id));
}
