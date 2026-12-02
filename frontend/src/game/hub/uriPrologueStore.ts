import { create } from "zustand";
import { useNetworkStore } from "../../store/session/networkStore";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { newerQuest } from "./hubQuestModel";
import { decodeUriView, freshUriHandoff, uriConversationLine, uriLine, URI_TITLE, type UriHandoff, type UriLineId, type UriView } from "./uriPrologueModel";
import provenance from "../../../../packages/dialogue-catalog/uri-voice-provenance.v1.json";

export type UriPresentation = { id: string; lineId: UriLineId; startedAt: number; expiresAt: number };
type UriState = { view: UriView | null; pending: boolean; message: string | null; generation: number; receivedAt: number;
  line: UriPresentation | null; toss: { event: UriHandoff; startedAt: number } | null };
export const useUriStore = create<UriState>(() => ({ view: null, pending: false, message: null, generation: 0, receivedAt: 0, line: null, toss: null }));

export function resetUri() {
  useUriStore.setState(state => ({ view: null, pending: false, message: null, generation: state.generation + 1, receivedAt: 0, line: null, toss: null }));
  useMissionRadioStore.getState().clearSource("uri");
  if (useNavigationStore.getState().mission?.title === URI_TITLE) useNavigationStore.getState().setMission(null);
}
function presentation(id: string, lineId: UriLineId): UriPresentation {
  const now = performance.now();
  const seconds = provenance.takes.find(take => take.lineId === lineId)?.durationSeconds ?? uriLine(lineId).split(/\s+/).length * .4;
  return { id, lineId, startedAt: now, expiresAt: now + Math.max(6500, seconds * 1000 + 1200) };
}
export function receiveUri(value: unknown, world: number | null | undefined, career: string | null | undefined) {
  if (value === null) { resetUri(); return; }
  const next = decodeUriView(value, world, career);
  if (!next) return;
  const previous = useUriStore.getState().view;
  if (!newerQuest(previous, next)) return;
  const sameBinding = previous && previous.career_id === next.career_id && previous.world_id === next.world_id && previous.revision === next.revision;
  if (previous && !sameBinding) resetUri();
  const prior = sameBinding ? previous : null;
  const changed = freshUriHandoff(prior, next);
  const granted = Boolean(prior?.stage === "meet" && next.stage === "loaned" && next.loan);
  const player = useNetworkStore.getState().playerId;
  const toss = changed && next.handoff ? { event: next.handoff, startedAt: performance.now() - Math.max(0, next.server_now - next.handoff.started_at) * 1000 } : undefined;
  const line = granted && next.loan ? presentation(next.loan.id, "uri.loan.001")
    : changed && next.handoff?.player_id === player ? presentation(next.handoff.id, "uri.loan.001")
    : prior && !prior.npc.owned && next.npc.owned ? presentation(`uri:${next.world_id}:${next.sequence}`, uriConversationLine(next.stage)) : undefined;
  useUriStore.setState({ view: next, receivedAt: Date.now(), ...(next.stage !== previous?.stage || next.revision !== previous?.revision ? { message: null } : {}),
    ...(toss ? { toss } : {}), ...(line ? { line } : previous?.npc.owned && !next.npc.owned ? { line: null } : {}) });
  if (prior && prior.stage === "meet" && next.stage === "loaned") {
    useMissionRadioStore.getState().publish({ id: `uri:${next.career_id}:${next.loan?.id}`, source: "uri", kind: "briefing", title: URI_TITLE,
      message: "Uri handed you the shop car's keys. Take the delivery loan to Inez's parts shop." });
  }
}
export function skipUriPresentation() { useUriStore.setState({ line: null, toss: null }); }
export function uriServerNow() {
  const state = useUriStore.getState();
  return (state.view?.server_now ?? 0) + Math.max(0, Date.now() - state.receivedAt) / 1000;
}
