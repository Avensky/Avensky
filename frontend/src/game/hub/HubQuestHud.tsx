import { useEffect, useState } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useHubStore } from "./hubStore";
import { cancelHubConversation, interactWithQuest } from "./hubQuestClient";
import { canReachQuest, DELIVERY_TITLE, formatAvenBits, INEZ_ANCHOR, questAction, questDestination, questDialogue, questObjective } from "./hubQuestModel";
import { questServerNow, useHubQuestStore } from "./hubQuestStore";
import { useBoundHubQuest } from "./hubQuestBinding";
import { useBoundUri } from "./uriPrologueBinding";

export function HubQuestHud({ walking }: { walking: boolean }) {
  const view = useBoundHubQuest();
  const uri = useBoundUri();
  const currentVehicle = useNetworkStore(s => s.getMe()?.vehicle_id);
  const pending = useHubQuestStore(s => s.pending);
  const message = useHubQuestStore(s => s.message);
  const device = useMenuInputDevice();
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!view || (view.stage !== "collect" || view.shipment.available) && !view.npc.busy) return;
    const timer = window.setInterval(() => setClock(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [view?.stage, view?.shipment.available, view?.npc.busy]);
  const player = useNetworkStore(s => s.playerId);
  const inRange = useHubStore(s => {
    const actor = s.actors[player];
    return Boolean(view && actor?.grounded && canReachQuest(actor.feet, view.npc.position));
  });
  if (!view) return null;
  void clock; // A bounded display clock never creates or grants a new shipment.
  const target = questDestination(view);
  const waiting = view.stage === "collect" && !view.shipment.available;
  const seconds = Math.max(0, Math.ceil(view.shipment.available_at - questServerNow()));
  const turnSeconds = Math.max(0, Math.ceil(view.npc.available_at - questServerNow()));
  const dialog = walking && view.npc.owned && inRange;
  const meetUri = uri?.stage === "meet";
  const loan = uri?.loan?.active ? uri.loan : null;
  const wrongCar = loan && currentVehicle !== loan.vehicle_id;
  const action = questAction(view, INEZ_ANCHOR, meetUri);
  return <>
    {!meetUri && <section className="hub-quest-readout" aria-label="Current Harbor job" data-walking={walking}>
      {!walking && <span className="driving-quest-scroll-cue" aria-hidden="true">Scroll ↓</span>}
      <div className="hub-quest-heading"><span>HARBOR JOB</span><span title="AvenBits balance">{formatAvenBits(view.cash)}</span></div>
      <h2>{DELIVERY_TITLE}</h2>
      <p aria-live="polite">{wrongCar ? `Return to Uri's ${loan.vehicle_id.toUpperCase()} to continue this delivery.` : questObjective(view)}</p>
      {waiting && <small>{seconds > 0 ? `Next shipment in ${seconds}s. Other drivers share this pickup.` : "Waiting for the next shipment to arrive…"}</small>}
      {view.npc.busy && !view.npc.owned && <small>Inez is helping another driver. {turnSeconds > 0 ? `Their turn ends in ${turnSeconds}s.` : "You can wait nearby."}</small>}
      {view.stage === "available" && <small>{formatAvenBits(view.reward)} · A one-time delivery for Inez</small>}
      {loan && <small>Uri's loaner · {loan.vehicle_id.toUpperCase()}</small>}
      {view.stage === "complete" && <small>{formatAvenBits(view.reward)} earned · Saved to this character</small>}
      {target && !walking && <button type="button" onClick={() => useNavigationStore.getState().setDestination({ x: target[0], y: target[1], z: target[2] })}>Track destination</button>}
      {message && <p className="hub-quest-message" role="status">{message}</p>}
    </section>}
    {dialog && <section className="hub-quest-dialogue" aria-label="Conversation with Inez">
      <header><strong>Inez</strong><span>Your turn · {turnSeconds > 0 ? `${turnSeconds}s` : "Finishing up…"}</span></header>
      <p>{meetUri ? "Uri is lending the shop car for this run. Speak to him at Avensky Tech, then come back and we'll get you started." : questDialogue(view)}</p>
      <div>
        <button type="button" disabled={pending} onClick={() => interactWithQuest(INEZ_ANCHOR)}>{pending ? "Waiting…" : `${device === "controller" ? "Y · " : device === "keyboard" ? "F · " : ""}${action.label}`}</button>
        {action.action !== "quest_cancel" && <button type="button" disabled={pending} onClick={cancelHubConversation}>{device === "controller" ? "B · " : device === "keyboard" ? "Esc · " : ""}Leave</button>}
      </div>
      <small>Your conversation stays in the shared world. Walk away to leave.</small>
    </section>}
  </>;
}
