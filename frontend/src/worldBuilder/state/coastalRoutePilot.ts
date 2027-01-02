import { editorApplyCommand } from "../document/editorApplyRequest";
import { create } from "zustand";
import { requestSocial } from "../../net/socialClient";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useSocialStore } from "../../store/social/socialStore";
import type { MapDocument } from "../document/mapDocument";
import { editableCoastalRoute } from "../document/coastalRouteDraft";
import { buildCoastalRouteDocument } from "../generation/regionalCoastalRouteDocument";
import { closeWorldBuilder, createWorldProject, finishBuilderEdits } from "./builderActions";
import { useBuilderStore } from "./builderStore";
import { useLayoutStore } from "./layoutStore";
import { useWorldProjectStore } from "./worldProjectStore";
import { makeWorldProject } from "./worldProjectStorage";

export const COASTAL_ROUTE_TEMPLATE = "coastal-route-pilot";
export const COASTAL_ROUTE_NAME = "Coastal Route";
export { editableCoastalRoute } from "../document/coastalRouteDraft";
export type CoastalRoutePilot = Awaited<ReturnType<typeof buildCoastalRouteDocument>>;
let prepared: Promise<CoastalRoutePilot> | undefined;

export function prepareCoastalRoutePilot() {
  return prepared ??= buildCoastalRouteDocument().catch(error => {
    prepared = undefined;
    throw error;
  });
}

function coastalRouteProjectInput(map: MapDocument) {
  return {
    name: COASTAL_ROUTE_NAME,
    source: editableCoastalRoute(map),
    template: `${COASTAL_ROUTE_TEMPLATE}:${map.regional_manifest?.source_hash ?? "draft"}`,
  };
}

export function createCoastalRouteProject(map: MapDocument) {
  return createWorldProject(coastalRouteProjectInput(map));
}

async function openCoastalRouteForTest(map: MapDocument) {
  const input = coastalRouteProjectInput(map), state = useWorldProjectStore.getState();
  const project = state.projects.find(candidate => candidate.id === state.activeProjectId &&
    candidate.kind === "local-draft" && candidate.template === input.template);
  const source = useBuilderStore.getState().doc, layout = useLayoutStore.getState().doc;
  if (project && source && layout && JSON.stringify({ ...source, authored_layout: layout }) ===
      JSON.stringify(makeWorldProject(input, { id: project.id }).document)) return project;
  return createWorldProject(input);
}

const useCoastalRouteResume = create<{ projectId: string | null }>(() => ({ projectId: null }));

/** Only a return from the ordinary editor admission restores this tool. */
export function resumeCoastalRoutePilot(projectId: string | null) {
  if (!projectId || useCoastalRouteResume.getState().projectId !== projectId ||
      useUIStore.getState().screen !== "sandbox" ||
      useSocialStore.getState().view?.alpha?.active?.mode !== "editor") return false;
  useCoastalRouteResume.setState({ projectId: null });
  return true;
}

/** The preset can replace only an admitted isolated editor runtime. A fresh
 * editable project keeps reopening the builder out of the sealed server source. */
export async function driveVerifiedCoastalRoute(map: MapDocument) {
  const installed = useWorldCatalog.getState().maps.findIndex(world => world.id === map.map_id);
  if (installed < 0) throw Error("The coastal route test environment is not available on this server.");
  const before = useUIStore.getState();
  const wasLiveEditor = before.screen === "sandbox" &&
    useSocialStore.getState().view?.alpha?.active?.mode === "editor";
  const project = await openCoastalRouteForTest(map);
  const current = () => useWorldProjectStore.getState().activeProjectId === project.id &&
    useBuilderStore.getState().doc?.map_id === map.map_id &&
    useUIStore.getState().screen === before.screen && useUIStore.getState().overlay === before.overlay;
  if (!current()) return;
  try {
    if (!wasLiveEditor) {
      if (!await finishBuilderEdits()) throw Error(useWorldProjectStore.getState().status);
      if (!current()) return;
      useSelectionStore.setState({ mapIndex: installed });
      useAlphaStore.getState().chooseMode("editor");
      useCoastalRouteResume.setState({ projectId: project.id });
      useUIStore.getState().setScreen("mode_select");
      return;
    }
    if (useSocialStore.getState().view?.alpha?.active?.mode !== "editor") return;
    // Do not run mapExport here: it derives cell/spawn metadata for mutable
    // drafts. This request must preserve the exact prepublished source bytes.
    await requestSocial(...editorApplyCommand({ document: structuredClone(map) }));
    if (!current() || useSocialStore.getState().view?.alpha?.active?.mode !== "editor") return;
    if (await closeWorldBuilder()) {
      const ui = useUIStore.getState();
      if (ui.screen === before.screen && ui.overlay === "pause" &&
          useWorldProjectStore.getState().activeProjectId === project.id) ui.closeOverlay();
    }
  } catch (error) {
    // Creating the copy changes the parent panel's navigation generation. Keep
    // a failed apply visible in that new project even after its tool unmounts.
    if (current()) useLayoutStore.setState({ status: error instanceof Error ? error.message : "The coastal route could not be started." });
    throw error;
  }
}
