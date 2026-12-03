import { useEffect, useRef } from "react";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useBoundHubQuest } from "./hubQuestBinding";
import { useHubQuestStore } from "./hubQuestStore";
import { useHubStore } from "./hubStore";
import { useBoundUri } from "./uriPrologueBinding";
import { useUriStore } from "./uriPrologueStore";

/** Session feedback outlives HUD/menu swaps. Clearing a hint cannot cancel work,
 * and returning from a menu cannot replay an acknowledged or expired event. */
export function HubFeedback() {
  const connected = useNetworkStore(state => state.connected);
  const player = useNetworkStore(state => state.playerId), room = useNetworkStore(state => state.room_id);
  const career = useSocialStore(state => state.view?.profile.active_character_id ?? state.view?.profile.id);
  const revision = useWorldStore(state => state.map?.map_revision);
  const hubWorld = useHubStore(state => state.world), hubMessage = useHubStore(state => state.notice), hubEvent = useHubStore(state => state.noticeRevision);
  const quest = useBoundHubQuest(), uri = useBoundUri();
  const questMessage = useHubQuestStore(state => state.message), uriMessage = useUriStore(state => state.message);
  const showHub = useScreenNotice(), showQuest = useScreenNotice(), showUri = useScreenNotice();
  const previous = useRef<{ binding: string; hub: string | null; event: number; quest: string | null; uri: string | null } | null>(null);
  const binding = JSON.stringify([connected, player, room, career, revision]);
  const boundHubMessage = connected && hubWorld === room ? hubMessage : null;
  const boundQuestMessage = quest ? questMessage : null, boundUriMessage = uri ? uriMessage : null;
  useEffect(() => {
    const next = { binding, hub: boundHubMessage, event: hubEvent, quest: boundQuestMessage, uri: boundUriMessage };
    const before = previous.current;
    previous.current = next;
    if (!before || before.binding !== binding) {
      // A new room/career starts from its current baseline. Retained strings
      // belong in its details, not as a newly invented notification event.
      showHub(""); showQuest(""); showUri("");
      return;
    }
    if (before.hub !== next.hub || before.event !== next.event) showHub(next.hub ?? "");
    if (before.quest !== next.quest) showQuest(next.quest ?? "");
    if (before.uri !== next.uri) showUri(next.uri ?? "");
  }, [binding, boundHubMessage, hubEvent, boundQuestMessage, boundUriMessage, showHub, showQuest, showUri]);
  return null;
}
