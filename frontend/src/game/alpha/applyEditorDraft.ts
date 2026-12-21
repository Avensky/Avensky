import { homePreview, verifyHomeArt } from "./loganHome";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useBuilderStore } from "../../worldBuilder/state/builderStore";
import { useLayoutStore } from "../../worldBuilder/state/layoutStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldProjectStore } from "../../worldBuilder/state/worldProjectStore";
import { mapExport } from "../../worldBuilder/document/mapDocument";
import { assertShoppingMallReady } from "../../worldBuilder/models/shoppingMallCatalog";
import { shoppingMallAvailable } from "../../worldBuilder/models/shoppingMallArt";
import { includesHouse16 } from "../../worldBuilder/models/modernHouse16";
import { house16Delivered } from "../../worldBuilder/models/modernHouse16Art";
import { assertCornerHotelAccessReady } from "../../worldBuilder/models/cornerHotelAccess";
import { cornerHotelAccessAvailable } from "../../worldBuilder/models/cornerHotelAccessArt";
import { encodeEditorApplyRequest, needsInstalledEditorBase } from "../../worldBuilder/document/editorApplyRequest";
import { loadInstalledEditorBase } from "../../worldBuilder/state/installedEditorBase";

/** Server swaps the isolated editor runtime only after complete validation. */
export async function applyEditorDraft(worldId?: number, testVehicle?: string, runwayId?: string, home = false) {
  const source = useBuilderStore.getState().doc;
  const layout = useLayoutStore.getState().doc;
  if (!source || layout?.map_id !== source.map_id) throw Error("Load a matching editor world first.");
  if (includesHouse16(layout.objects) && !house16Delivered())
    throw Error("House 16 is available in the editor only. Live testing needs the private model release.");
  assertShoppingMallReady(layout.objects, shoppingMallAvailable());
  assertCornerHotelAccessReady(layout.objects, cornerHotelAccessAvailable());
  if (worldId !== undefined && worldId === useSocialStore.getState().view?.main_world_id &&
      worldId !== useWorldProjectStore.getState().activeSavedWorldId) {
    throw Error("Load the shared town before saving changes to it.");
  }
  if (home && (import.meta.env.MODE !== "staging" || worldId !== undefined || testVehicle !== undefined || runwayId !== undefined))
    throw Error("Choose Test session only for a private Logan home playtest.");
  const selected = useLayoutStore.getState().selected;
  const connection = socialConnectionGeneration();
  const project = useWorldProjectStore.getState();
  const profileId = useSocialStore.getState().view?.profile?.id;
  if (home) await verifyHomeArt();
  const preview = home ? homePreview(layout, selected) : undefined;
  const options = { ...(preview ? { logan_home: preview.home.id } : {}), ...(worldId === undefined ? {} : {world_id:worldId}), ...(testVehicle ? {test_vehicle:testVehicle} : {}), ...(runwayId ? {runway_id:runwayId} : {}) };
  const document = JSON.parse(mapExport({ ...source, authored_layout: preview?.layout ?? layout }));
  const base = needsInstalledEditorBase(document, options) ? await loadInstalledEditorBase() : undefined;
  const currentProject = useWorldProjectStore.getState();
  if ((home && selected !== useLayoutStore.getState().selected) || connection !== socialConnectionGeneration() || source !== useBuilderStore.getState().doc || layout !== useLayoutStore.getState().doc ||
      project.activeSavedWorldId !== currentProject.activeSavedWorldId || project.selectionRevision !== currentProject.selectionRevision ||
      project.activeProjectId !== currentProject.activeProjectId || profileId !== useSocialStore.getState().view?.profile?.id)
    throw Error("The editor world or connection changed while preparing the test. Try again from the current world.");
  assertShoppingMallReady(layout.objects, shoppingMallAvailable());
  assertCornerHotelAccessReady(layout.objects, cornerHotelAccessAvailable());
  if (worldId !== undefined && worldId === useSocialStore.getState().view?.main_world_id &&
      worldId !== useWorldProjectStore.getState().activeSavedWorldId)
    throw Error("Load the shared town before saving changes to it.");
  return requestSocial("editor_apply", encodeEditorApplyRequest(document, options, base));
}
