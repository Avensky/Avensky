import { create } from "zustand";
import { parseLayout, type WorldLayout } from "../document/layoutDocument.ts";
import type { MapDocument } from "../document/mapDocument.ts";
import {
  listStoredWorldProjects,
  readStoredWorldProject,
  updateWorldProjectDocument,
  writeStoredWorldProject,
  type StoredWorldProject,
  type WorldProjectSummary,
} from "./worldProjectStorage.ts";

export type { CreateWorldProjectInput, WorldProjectSummary } from "./worldProjectStorage.ts";
export { readStoredWorldProject as readWorldProject } from "./worldProjectStorage.ts";

type ProjectState = {
  projects: WorldProjectSummary[];
  activeProjectId: string | null;
  activeMapId: string | null;
  activeSavedWorldId: number | null;
  view: "projects" | "editor";
  status: string;
  refresh: () => void;
};

export const useWorldProjectStore = create<ProjectState>((set) => ({
  projects: [],
  activeProjectId: null,
  activeMapId: null,
  activeSavedWorldId: null,
  view: "projects",
  status: "Local projects are saved in this browser.",
  refresh: () => {
    try {
      set({ projects: listStoredWorldProjects() });
    } catch {
      set({ status: "Browser storage is unavailable. Export your work to keep it." });
    }
  },
}));

export function listWorldProjects() {
  useWorldProjectStore.getState().refresh();
  return useWorldProjectStore.getState().projects;
}

export function activeWorldProjectId(mapId: string) {
  const state = useWorldProjectStore.getState();
  return state.activeMapId === mapId ? state.activeProjectId : null;
}

export function activateWorldProject(project: WorldProjectSummary | null) {
  useWorldProjectStore.setState({
    activeProjectId: project?.id ?? null,
    activeMapId: project?.mapId ?? null,
    activeSavedWorldId: project?.savedWorldId ?? null,
    view: "editor",
  });
}

export function persistWorldProject(candidate: StoredWorldProject) {
  const record = writeStoredWorldProject(candidate);
  useWorldProjectStore.setState((state) => ({
    projects: [...state.projects.filter(project => project.id !== record.project.id), record.project]
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)),
    status: "Saved in this browser. Shared worlds change only after Save world & test drive.",
  }));
  return record;
}

/** Autosave callers keep their existing API but use the active project slot.
 * The UI's combined save writes both stores together through builderActions. */
export function persistProjectSource(source: MapDocument) {
  const id = activeWorldProjectId(source.map_id);
  if (!id) return false;
  const record = readStoredWorldProject(id);
  persistWorldProject(updateWorldProjectDocument(record, source,
    parseLayout(record.document.authored_layout, source.map_id)));
  return true;
}

export function persistProjectLayout(layout: WorldLayout) {
  const id = activeWorldProjectId(layout.map_id);
  if (!id) return false;
  const record = readStoredWorldProject(id);
  persistWorldProject(updateWorldProjectDocument(record, record.document, layout));
  return true;
}
