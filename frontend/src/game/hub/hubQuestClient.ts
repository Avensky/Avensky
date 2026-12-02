import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useHubStore } from "./hubStore";
import { canReachQuest, INEZ_ANCHOR, questAction, SHIPMENT_ANCHOR } from "./hubQuestModel";
import { receiveHubQuest, useHubQuestStore } from "./hubQuestStore";
import { getBoundHubQuest } from "./hubQuestBinding";
import { cancelUriConversation } from "./uriPrologueClient";
import { getBoundUri } from "./uriPrologueBinding";

export async function requestHubQuest(action: string) {
  const state = useHubQuestStore.getState();
  if (state.pending) return;
  const world = useNetworkStore.getState().room_id;
  const profile = useSocialStore.getState().view?.profile;
  const career = profile?.active_character_id ?? profile?.id;
  const generation = state.generation, connection = socialConnectionGeneration();
  useHubQuestStore.setState({ pending: true, message: null });
  try {
    const result = await requestSocial(action, {
      world_id: world,
      ...(state.view ? { revision: state.view.revision } : {}),
      ...(action === "quest_collect" ? { generation: state.view?.shipment.generation } : {}),
    });
    const current = useSocialStore.getState().view?.profile;
    if (generation !== useHubQuestStore.getState().generation || connection !== socialConnectionGeneration() ||
        world !== useNetworkStore.getState().room_id || career !== (current?.active_character_id ?? current?.id)) return;
    receiveHubQuest(result.quest, world, career);
    if (typeof result.message === "string") useHubQuestStore.setState({ message: result.message });
  } catch (error) {
    if (generation === useHubQuestStore.getState().generation && connection === socialConnectionGeneration()) {
      useHubQuestStore.setState({ message: error instanceof Error ? error.message : "The delivery request could not be confirmed." });
    }
  } finally {
    if (generation === useHubQuestStore.getState().generation) useHubQuestStore.setState({ pending: false });
  }
}

/** The same action is called by F, controller Y and the touch button. */
export function interactWithQuest(anchor: string): boolean {
  if (anchor !== INEZ_ANCHOR && anchor !== SHIPMENT_ANCHOR) return false;
  const quest = useHubQuestStore.getState();
  const view = getBoundHubQuest();
  const net = useNetworkStore.getState();
  const actor = useHubStore.getState().actors[net.playerId];
  if (!view || !actor || quest.pending) return true;
  const position = anchor === INEZ_ANCHOR ? view.npc.position : view.shipment.position;
  const action = questAction(view, anchor, getBoundUri()?.stage === "meet");
  if (!actor.grounded || !canReachQuest(actor.feet, position)) {
    useHubQuestStore.setState({ message: "Walk closer to interact." });
  } else if (action.action) {
    void requestHubQuest(action.action);
  } else {
    useHubQuestStore.setState({ message: action.label });
  }
  return true;
}

export function cancelHubConversation(): boolean {
  if (cancelUriConversation()) return true;
  const state = useHubQuestStore.getState();
  if (!state.view?.npc.owned) return false;
  if (!state.pending) void requestHubQuest("quest_cancel");
  return true;
}
