import { useMotionView } from "../../store/session/networkViews";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useBoundHubQuest, getBoundHubQuest } from "./hubQuestBinding";
import { DELIVERY_TITLE, questDestination, questObjective, type HubQuestView } from "./hubQuestModel";
import { useBoundUri, getBoundUri } from "./uriPrologueBinding";
import { URI_TITLE, type UriView } from "./uriPrologueModel";


export type HarborMissionSummary = { title: string; objective: string; target: [number, number, number] | null };

/** Pure presentation from the current bindings; no independent quest state. */
export function summaryFor(quest: HubQuestView | null, uri: UriView | null, vehicle: string | null | undefined): HarborMissionSummary | null {
  if (uri?.stage === "meet") return { title: URI_TITLE, objective: "Meet Uri at Avensky Tech for a delivery job.", target: uri.npc.position };
  if (!quest || quest.stage === "complete") return null;
  const loan = uri?.loan?.active ? uri.loan : null;
  return { title: DELIVERY_TITLE, target: questDestination(quest),
    objective: loan && vehicle !== loan.vehicle_id ? `Return to Uri's ${loan.vehicle_id.toUpperCase()} to continue this delivery.` : questObjective(quest) };
}
export function useHarborMissionSummary() {
  const quest = useBoundHubQuest(), uri = useBoundUri();
  const vehicle = useMotionView(state => state.getMe()?.vehicle_id);
  return summaryFor(quest, uri, vehicle);
}

/** Tracking only sets the existing personal GPS destination, using a fresh binding. */
export function trackHarborObjective() {
  const uri = getBoundUri(), quest = getBoundHubQuest();
  const target = uri?.stage === "meet" ? uri.npc.position : quest ? questDestination(quest) : null;
  if (!target) return false;
  useNavigationStore.getState().setDestination({ x: target[0], y: target[1], z: target[2] });
  return true;
}
