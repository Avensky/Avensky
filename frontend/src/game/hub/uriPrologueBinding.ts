import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { questAnchorsMatch, type QuestMap } from "./hubQuestModel";
import { URI_ANCHOR, type UriView } from "./uriPrologueModel";
import { useUriStore } from "./uriPrologueStore";

export function uriMatchesMap(view: UriView, map: QuestMap | null | undefined) {
  return questAnchorsMatch(view.revision, map, [{ id: URI_ANCHOR, position: view.npc.position, yaw: view.npc.yaw }]);
}
export function getBoundUri() {
  const view = useUriStore.getState().view, profile = useSocialStore.getState().view?.profile;
  return view && view.world_id === useNetworkStore.getState().room_id && view.career_id === (profile?.active_character_id ?? profile?.id) && uriMatchesMap(view, useWorldStore.getState().map) ? view : null;
}
export function useBoundUri() {
  const view = useUriStore(s => s.view), map = useWorldStore(s => s.map), room = useNetworkStore(s => s.room_id);
  const career = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  return view && view.world_id === room && view.career_id === career && uriMatchesMap(view, map) ? view : null;
}
