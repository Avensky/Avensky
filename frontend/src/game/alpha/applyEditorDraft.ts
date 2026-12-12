import { requestSocial } from "../../net/socialClient";
import { useBuilderStore } from "../../worldBuilder/state/builderStore";
import { useLayoutStore } from "../../worldBuilder/state/layoutStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldProjectStore } from "../../worldBuilder/state/worldProjectStore";
import { mapExport } from "../../worldBuilder/document/mapDocument";
import { assertShoppingMallReady } from "../../worldBuilder/models/shoppingMallCatalog";
import { shoppingMallAvailable } from "../../worldBuilder/models/shoppingMallArt";

/** Server swaps the isolated editor runtime only after complete validation. */
export async function applyEditorDraft(worldId?: number, testVehicle?: string, runwayId?: string) {
  const source = useBuilderStore.getState().doc;
  const layout = useLayoutStore.getState().doc;
  if (!source || layout?.map_id !== source.map_id) throw Error("Load a matching editor world first.");
  assertShoppingMallReady(layout.objects, shoppingMallAvailable());
  if (worldId !== undefined && worldId === useSocialStore.getState().view?.main_world_id &&
      worldId !== useWorldProjectStore.getState().activeSavedWorldId) {
    throw Error("Load the shared town before saving changes to it.");
  }
  return requestSocial("editor_apply", { ...(worldId === undefined ? {} : {world_id:worldId}), ...(testVehicle ? {test_vehicle:testVehicle} : {}), ...(runwayId ? {runway_id:runwayId} : {}), document: JSON.parse(mapExport({ ...source, authored_layout: layout })) });
}
