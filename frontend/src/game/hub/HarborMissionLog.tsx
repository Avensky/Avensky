import { useEffect, useState } from "react";
import { useMotionView } from "../../store/session/networkViews";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useBoundHubQuest, getBoundHubQuest } from "./hubQuestBinding";
import { DELIVERY_TITLE, formatAvenBits, questDestination, questObjective, type HubQuestView } from "./hubQuestModel";
import { useHubQuestStore } from "./hubQuestStore";
import { useBoundUri, getBoundUri } from "./uriPrologueBinding";
import { URI_TITLE, type UriView } from "./uriPrologueModel";
import { useUriStore } from "./uriPrologueStore";

export type HarborMissionSummary = { title: string; objective: string; target: [number, number, number] | null };

/** Pure presentation from the current bindings; no independent quest state. */
function summaryFor(quest: HubQuestView | null, uri: UriView | null, vehicle: string | null | undefined): HarborMissionSummary | null {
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

function deliveryStatus(quest: HubQuestView, uri: UriView | null, pending: boolean, vehicle: string | null | undefined) {
  if (pending) return "Pending confirmation";
  if (quest.stage === "complete") return "Completed";
  if (uri?.stage === "meet") return "Meet Uri first";
  if (uri?.loan?.active && vehicle !== uri.loan.vehicle_id) return "Return to your loaner";
  if (quest.stage === "collect" && !quest.shipment.available) return "Waiting for a shared shipment";
  if (quest.npc.busy && !quest.npc.owned && quest.stage !== "collect") return "Waiting for Inez";
  if (quest.stage === "available") return "Available · speak to Inez";
  return quest.stage === "collect" ? "Collect the parts" : "Return the parts to Inez";
}

export function HarborMissionLog() {
  const quest = useBoundHubQuest(), uri = useBoundUri();
  const vehicle = useMotionView(state => state.getMe()?.vehicle_id);
  const questPending = useHubQuestStore(state => state.pending), questMessage = useHubQuestStore(state => state.message);
  const questReceived = useHubQuestStore(state => state.receivedAt);
  const uriPending = useUriStore(state => state.pending), uriMessage = useUriStore(state => state.message);
  const uriReceived = useUriStore(state => state.receivedAt);
  const [clock, setClock] = useState(Date.now);
  const waiting = Boolean(quest && ((quest.stage === "collect" && !quest.shipment.available) || quest.npc.busy) || uri?.npc.busy);
  useEffect(() => {
    if (!waiting) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  if (!quest && !uri) return null;
  const questNow = (quest?.server_now ?? 0) + Math.max(0, clock - questReceived) / 1000;
  const uriNow = (uri?.server_now ?? 0) + Math.max(0, clock - uriReceived) / 1000;
  const shipmentSeconds = quest ? Math.max(0, Math.ceil(quest.shipment.available_at - questNow)) : 0;
  const inezSeconds = quest ? Math.max(0, Math.ceil(quest.npc.available_at - questNow)) : 0;
  const uriSeconds = uri ? Math.max(0, Math.ceil(uri.npc.available_at - uriNow)) : 0;
  const loan = uri?.loan;
  return <div className="harbor-mission-details">
    {uri && uri.stage !== "legacy" && <section className="mission-work-detail" aria-label={`${URI_TITLE} details`}>
      <header><h3>{URI_TITLE}</h3><span className="mission-stage">{uriPending ? "Pending confirmation" : uri.stage === "meet" ? "Meet Uri" : uri.stage === "finished" ? "Completed" : "Delivery loan active"}</span></header>
      {uri.stage === "meet" ? <>
        <p>Uri has a delivery job for you. Park at Avensky Tech, get out, and meet him beside the three shared garage bays.</p>
        {uri.npc.busy && !uri.npc.owned && <p role="status">Uri is helping another driver. {uriSeconds > 0 ? `Their turn ends in ${uriSeconds}s.` : "Wait nearby for your turn."}</p>}
        <p className="mission-detail-note">Speak to Uri in person to receive the shop car's keys.</p>
      </> : <p>{uri.stage === "finished" ? "The first delivery is finished. Uri's shop-car loan is no longer active." : "Uri handed you the shop car's keys. Meet Inez at the parts shop to arrange the delivery."}</p>}
      {loan && <dl><div><dt>Loan vehicle</dt><dd>{loan.vehicle_id.toUpperCase()}</dd></div><div><dt>Loan status</dt><dd>{loan.active ? "Active delivery loan" : "First delivery finished"}</dd></div></dl>}
      {uriMessage && <p className="mission-detail-message" role="status">{uriMessage}</p>}
    </section>}
    {quest && <section className="mission-work-detail" aria-label={`${DELIVERY_TITLE} details`}>
      <header><h3>{DELIVERY_TITLE}</h3><span className="mission-stage" role="status">{deliveryStatus(quest, uri, questPending, vehicle)}</span></header>
      <p>{summaryFor(quest, uri?.stage === "meet" ? null : uri, vehicle)?.objective ?? questObjective(quest)}</p>
      <dl>
        <div><dt>{quest.stage === "complete" ? "Earned" : "Reward"}</dt><dd>{formatAvenBits(quest.reward)}</dd></div>
        <div><dt>AvenBits balance</dt><dd>{formatAvenBits(quest.cash)}</dd></div>
        {loan?.active && <div><dt>Uri's loaner</dt><dd>{loan.vehicle_id.toUpperCase()}</dd></div>}
      </dl>
      {uri?.stage === "meet" && <p>Arrange the delivery loan with Uri, then return to Inez.</p>}
      {quest.stage === "collect" && !quest.shipment.available && <p role="status">{shipmentSeconds > 0 ? `Next shipment in ${shipmentSeconds}s.` : "Waiting for the next shipment to arrive…"} Other drivers share this pickup.</p>}
      {quest.npc.busy && !quest.npc.owned && <p role="status">Inez is helping another driver. {inezSeconds > 0 ? `Their turn ends in ${inezSeconds}s.` : "You can wait nearby."}</p>}
      {quest.stage === "complete" ? <p className="mission-detail-note">Payment is saved to this character. Dismissing the update keeps this completion and its reward.</p> : <p className="mission-detail-note">Accept and hand over parts with Inez in person. Her time and the quay pickup are shared with other drivers.</p>}
      {questMessage && <p className="mission-detail-message" role="status">{questMessage}</p>}
    </section>}
  </div>;
}
