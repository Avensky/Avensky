import { create } from "zustand";
import { parseLayout, type WorldLayout } from "../document/layoutDocument.ts";
import type { MapDocument } from "../document/mapDocument.ts";
import {
  listStoredWorldProjects,
  commitWorldProject,
  updateStoredWorldProject,
  updateWorldProjectDocument,
  type StoredWorldProject,
  type CommitWorldProjectOptions,
  type WorldProjectSummary,
} from "./worldProjectStorage.ts";

export type { CreateWorldProjectInput, WorldProjectSummary } from "./worldProjectStorage.ts";
export { readStoredWorldProject as readWorldProject } from "./worldProjectStorage.ts";

type ProjectState = {
  projects: WorldProjectSummary[];
  activeProjectId: string | null;
  activeMapId: string | null;
  activeSavedWorldId: number | null;
  selectionRevision: number;
  view: "projects" | "editor";
  status: string;
  refresh: () => Promise<void>;
};

let projectRevision = 0;
let refreshRequest = 0;
function rememberCommittedProject(record: StoredWorldProject) {
  projectRevision++;
  useWorldProjectStore.setState((state) => ({
    projects: [...state.projects.filter(project => project.id !== record.project.id), record.project]
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)),
    status: "Saved in this browser. Shared worlds change only after Save world & test drive.",
  }));
}

export function forgetCommittedProject(id: string) {
  projectRevision++;
  useWorldProjectStore.setState(state => ({ projects: state.projects.filter(project => project.id !== id) }));
}

export const useWorldProjectStore = create<ProjectState>((set) => ({
  projects: [],
  activeProjectId: null,
  activeMapId: null,
  activeSavedWorldId: null,
  selectionRevision: 0,
  view: "projects",
  status: "Local projects are saved in this browser.",
  refresh: async () => {
    const token = ++refreshRequest;
    try {
      while (token === refreshRequest) {
        const revision = projectRevision;
        const projects = await listStoredWorldProjects();
        if (token !== refreshRequest) return;
        // Re-enumerate if a write committed in flight. This keeps both older
        // drafts and the newer mutation, including a deletion, in the list.
        if (revision !== projectRevision) continue;
        set({ projects });
        return;
      }
    } catch {
      if (token === refreshRequest) set({ status: "Browser storage is unavailable. Export your work to keep it." });
    }
  },
}));

export async function listWorldProjects() {
  await useWorldProjectStore.getState().refresh();
  return useWorldProjectStore.getState().projects;
}

export function activeWorldProjectId(mapId: string) {
  const state = useWorldProjectStore.getState();
  return state.activeMapId === mapId ? state.activeProjectId : null;
}

export function activateWorldProject(project: WorldProjectSummary | null) {
  useWorldProjectStore.setState(state => ({
    activeProjectId: project?.id ?? null,
    activeMapId: project?.mapId ?? null,
    activeSavedWorldId: project?.savedWorldId ?? null,
    selectionRevision: state.selectionRevision + 1,
    view: "editor",
  }));
}

export async function persistWorldProject(candidate: StoredWorldProject, options: CommitWorldProjectOptions = {}) {
  const record = await commitWorldProject(candidate, options);
  rememberCommittedProject(record);
  return record;
}

export async function updateWorldProject(id: string, update: (record: StoredWorldProject) => StoredWorldProject) {
  const record = await updateStoredWorldProject(id, update);
  rememberCommittedProject(record);
  return record;
}

/** Autosave callers keep their existing API but use the active project slot.
 * The UI's combined save writes both stores together through builderActions. */
export async function persistProjectSource(source: MapDocument) {
  const id = activeWorldProjectId(source.map_id);
  if (!id) return false;
  await updateWorldProject(id, record => updateWorldProjectDocument(record, source,
    parseLayout(record.document.authored_layout, source.map_id)));
  return true;
}

export async function persistProjectLayout(layout: WorldLayout) {
  const id = activeWorldProjectId(layout.map_id);
  if (!id) return false;
  await updateWorldProject(id, record => updateWorldProjectDocument(record, record.document, layout));
  return true;
}
