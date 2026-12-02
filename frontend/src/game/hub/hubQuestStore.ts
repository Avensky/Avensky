import { create } from "zustand";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { decodeHubQuest, DELIVERY_TITLE, formatAvenBits, newerQuest, questDestination, questObjective, type HubQuestView } from "./hubQuestModel";

type QuestState = {
  view: HubQuestView | null;
  pending: boolean;
  message: string | null;
  receivedAt: number;
  generation: number;
};
export const useHubQuestStore = create<QuestState>(() => ({ view: null, pending: false, message: null, receivedAt: 0, generation: 0 }));

export function resetHubQuest() {
  useHubQuestStore.setState(state => ({ view: null, pending: false, message: null, receivedAt: 0, generation: state.generation + 1 }));
  if (useNavigationStore.getState().mission?.title === DELIVERY_TITLE) useNavigationStore.getState().setMission(null);
  useMissionRadioStore.getState().clearSource("quest");
}

export function receiveHubQuest(value: unknown, world: number | null | undefined, career: string | null | undefined) {
  if (value === null) { resetHubQuest(); return; }
  const next = decodeHubQuest(value, world, career);
  if (!next) return;
  const previous = useHubQuestStore.getState().view;
  if (!newerQuest(previous, next)) return;
  if (previous && previous.career_id !== next.career_id) resetHubQuest();
  useHubQuestStore.setState({ view: next, receivedAt: Date.now(), ...(next.stage !== previous?.stage ? { message: null } : {}) });
  if (previous && previous.career_id === next.career_id && previous.stage !== next.stage) {
    const complete = next.stage === "complete";
    useMissionRadioStore.getState().publish({
      id: `quest:${next.career_id}:${next.id}:${next.stage}`, source: "quest", title: DELIVERY_TITLE,
      kind: complete ? "complete" : next.stage === "collect" ? "briefing" : "update",
      message: complete ? `Inez paid ${formatAvenBits(next.reward)}. Delivery complete.` : questObjective(next),
    });
  }
}

export function projectHubQuestMission(view: HubQuestView | null) {
  if (!view || view.stage === "complete") {
    if (useNavigationStore.getState().mission?.title === DELIVERY_TITLE) useNavigationStore.getState().setMission(null);
    return;
  }
  const target = questDestination(view);
  useNavigationStore.getState().setMission({ title: DELIVERY_TITLE, objective: questObjective(view), target: target ? { x: target[0], z: target[2] } : null });
}

export function questServerNow() {
  const state = useHubQuestStore.getState();
  return (state.view?.server_now ?? 0) + Math.max(0, Date.now() - state.receivedAt) / 1000;
}
