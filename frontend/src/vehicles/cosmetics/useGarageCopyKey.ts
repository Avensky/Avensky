import { useSocialStore } from "../../store/social/socialStore";
import { isTacomaConversion, tacomaBase } from "../fleetFamilies";
import { useSyncExternalStore } from "react";
import { garageCopyKey, subscribeGarageCopies } from "../../net/garageCopyContext";

// Subscribe to this model only. A switch with the same model and profile
// must invalidate the selected paint, even with the workshop still mounted.
export function useGarageCopyKey(id: string, key: string) {
  return useSyncExternalStore(subscribeGarageCopies, () => garageCopyKey(id, key));
}

// Use the base copy's paint and glass while an upgrade is fitted. An older
// standalone truck keeps its own settings if there is no fitted conversion.
export function useFinishVehicle(model: string, review: boolean) {
  return useSocialStore(s => {
    if (!isTacomaConversion(model) || model === tacomaBase) return model;
    const view = s.view;
    const fitted = view?.profile.progression?.garage_collection?.fitted?.[tacomaBase];
    return review || view?.full_garage || view?.permissions?.game_master || fitted === model ? tacomaBase : model;
  });
}
