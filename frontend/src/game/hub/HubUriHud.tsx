import { useEffect, useState } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { useNetworkStore } from "../../store/session/networkStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { unlockVehicleAudio } from "../../audio/sharedAudio";
import { uriVoiceUrl } from "../dialogue/uriVoice";
import { useWorldDialogueAudio } from "../dialogue/useWorldDialogueAudio";
import { canReachQuest } from "./hubQuestModel";
import { useHubStore } from "./hubStore";
import { useBoundUri } from "./uriPrologueBinding";
import { cancelUriConversation, interactWithUri } from "./uriPrologueClient";
import { URI_ANCHOR, URI_TITLE, uriAction, uriConversationLine, uriLine } from "./uriPrologueModel";
import { skipUriPresentation, uriServerNow, useUriStore } from "./uriPrologueStore";

export function HubUriHud({ walking }: { walking: boolean }) {
  const view = useBoundUri(), pending = useUriStore(s => s.pending), message = useUriStore(s => s.message);
  const line = useUriStore(s => s.line);
  const voices = usePreferencesStore(s => s.characterVoices);
  const device = useMenuInputDevice(), player = useNetworkStore(s => s.playerId);
  const inRange = useHubStore(s => Boolean(view && s.actors[player]?.grounded && canReachQuest(s.actors[player].feet, view.npc.position)));
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!view?.npc.busy) return;
    const timer = window.setInterval(() => setClock(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [view?.npc.busy]);
  const visibleLine = view ? line : null;
  const audioLocked = useWorldDialogueAudio(voices && Boolean(view), visibleLine ? { id: visibleLine.id, url: uriVoiceUrl(visibleLine.lineId), expiresAt: visibleLine.expiresAt } : null);
  if (!view) return null;
  void clock;
  const turn = Math.max(0, Math.ceil(view.npc.available_at - uriServerNow()));
  const talking = walking && view.npc.owned && inRange;
  const caption = talking ? uriLine(visibleLine?.lineId ?? uriConversationLine(view.stage)) : visibleLine ? uriLine(visibleLine.lineId) : null;
  const action = uriAction(view);
  return <>
    {view.stage === "meet" && !talking && !visibleLine && <section className="hub-quest-readout" aria-label="Avensky Tech introduction" data-walking={walking}>
      {!walking && <span className="driving-quest-scroll-cue" aria-hidden="true">Scroll ↓</span>}
      <div className="hub-quest-heading"><span>AVENSKY TECH</span><span>FIRST STEPS</span></div>
      <h2>{URI_TITLE}</h2>
      <p aria-live="polite">{walking ? "Meet Uri beside the three garage bays." : "Park at Avensky Tech and get out to meet Uri."}</p>
      <small>A delivery job, a borrowed car, and a place to begin.</small>
      {view.npc.busy && !view.npc.owned && <small>Uri is helping another driver. {turn > 0 ? `Their turn ends in ${turn}s.` : "Wait nearby for your turn."}</small>}
      {!walking && <button type="button" onClick={() => useNavigationStore.getState().setDestination({ x: view.npc.position[0], y: view.npc.position[1], z: view.npc.position[2] })}>Track Uri</button>}
      {message && <p className="hub-quest-message" role="status">{message}</p>}
    </section>}
    {caption && <section className="hub-quest-dialogue hub-uri-dialogue" aria-label="Conversation with Uri">
      <header><strong>Uri · Avensky Tech</strong><span>{talking ? `Your turn · ${turn > 0 ? `${turn}s` : "Finishing up…"}` : visibleLine?.lineId === "uri.loan.001" ? "Keys received" : "Avensky Tech"}</span></header>
      <p role="status">{caption}</p>
      {!talking && view.loan && <small>Delivery loan · {view.loan.vehicle_id.toUpperCase()} · Meet Inez at the parts shop</small>}
      <div>
        {talking && <button type="button" disabled={pending} onClick={() => interactWithUri(URI_ANCHOR)}>{pending ? "Waiting…" : `${device === "controller" ? "Y · " : device === "keyboard" ? "F · " : ""}${action.label}`}</button>}
        <button type="button" disabled={pending} onClick={talking ? cancelUriConversation : skipUriPresentation}>{device === "controller" ? "B · " : device === "keyboard" ? "Esc · " : ""}{talking ? "Leave" : "Continue"}</button>
        {visibleLine && talking && <button type="button" onClick={skipUriPresentation}>Skip voice</button>}
        {audioLocked && <button type="button" onClick={() => unlockVehicleAudio()}>Enable voice</button>}
      </div>
      {message && <p className="hub-quest-message" role="status">{message}</p>}
    </section>}
  </>;
}
