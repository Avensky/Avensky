import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useSocialStore } from "../../store/social/socialStore";
import { questMatchesMap } from "./hubQuestModel";
import { useHubQuestStore } from "./hubQuestStore";

/** No rendering or interaction with an anchor from a different installed map. */
export function getBoundHubQuest() {
  const view = useHubQuestStore.getState().view;
  const profile = useSocialStore.getState().view?.profile;
  return view && view.world_id === useNetworkStore.getState().room_id && view.career_id === (profile?.active_character_id ?? profile?.id) && questMatchesMap(view, useWorldStore.getState().map) ? view : null;
}

export function useBoundHubQuest() {
  const view = useHubQuestStore(s => s.view);
  const map = useWorldStore(s => s.map);
  const room = useNetworkStore(s => s.room_id);
  const career = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  return view && view.world_id === room && view.career_id === career && questMatchesMap(view, map) ? view : null;
}
