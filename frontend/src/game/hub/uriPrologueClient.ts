import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { canReachQuest } from "./hubQuestModel";
import { useHubStore } from "./hubStore";
import { getBoundUri } from "./uriPrologueBinding";
import { URI_ANCHOR, uriAction } from "./uriPrologueModel";
import { receiveUri, skipUriPresentation, useUriStore } from "./uriPrologueStore";

export async function requestUri(action: string) {
  const state = useUriStore.getState();
  if (state.pending) return;
  const world = useNetworkStore.getState().room_id;
  const profile = useSocialStore.getState().view?.profile, career = profile?.active_character_id ?? profile?.id;
  const generation = state.generation, connection = socialConnectionGeneration();
  useUriStore.setState({ pending: true, message: null });
  try {
    const result = await requestSocial(action, { world_id: world, ...(state.view ? { revision: state.view.revision } : {}) });
    const current = useSocialStore.getState().view?.profile;
    if (generation !== useUriStore.getState().generation || connection !== socialConnectionGeneration() || world !== useNetworkStore.getState().room_id ||
        career !== (current?.active_character_id ?? current?.id)) return;
    receiveUri(result.uri, world, career);
  } catch (error) {
    if (generation === useUriStore.getState().generation && connection === socialConnectionGeneration()) {
      useUriStore.setState({ message: error instanceof Error ? error.message : "Uri could not confirm the job. Try again." });
    }
  } finally {
    if (generation === useUriStore.getState().generation) useUriStore.setState({ pending: false });
  }
}
export function interactWithUri(anchor: string): boolean {
  if (anchor !== URI_ANCHOR) return false;
  const view = getBoundUri(), net = useNetworkStore.getState(), state = useUriStore.getState();
  const actor = useHubStore.getState().actors[net.playerId];
  if (!view || !actor || state.pending) return true;
  if (!actor.grounded || !canReachQuest(actor.feet, view.npc.position)) useUriStore.setState({ message: "Walk closer to Uri to talk." });
  else {
    const action = uriAction(view, state.line?.lineId === "uri.loan.001");
    if (action.action === "skip") skipUriPresentation();
    else if (action.action) void requestUri(action.action);
    else useUriStore.setState({ message: action.label });
  }
  return true;
}
export function cancelUriConversation(): boolean {
  const state = useUriStore.getState();
  if (state.view?.npc.owned) {
    skipUriPresentation();
    if (!state.pending) void requestUri("uri_cancel");
    return true;
  }
  if (state.line || state.toss) { skipUriPresentation(); return true; }
  return false;
}
