import { useEffect, useState } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { useNetworkStore } from "../../store/session/networkStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { unlockVehicleAudio } from "../../audio/sharedAudio";
import { uriVoiceUrl } from "../dialogue/uriVoice";
import { useWorldDialogueAudio } from "../dialogue/useWorldDialogueAudio";
import { canReachQuest } from "./hubQuestModel";
import { useHubStore } from "./hubStore";
import { useBoundUri } from "./uriPrologueBinding";
import { useBoundHubQuest } from "./hubQuestBinding";
import { cancelUriConversation, interactWithUri } from "./uriPrologueClient";
import { URI_ANCHOR, uriAction, uriConversationLine, uriLine } from "./uriPrologueModel";
import { skipUriPresentation, useUriStore } from "./uriPrologueStore";
import "../dialogue/dialogueSubtitle.css";

export function HubUriHud({ walking }: { walking: boolean }) {
  const view = useBoundUri(), pending = useUriStore(s => s.pending), message = useUriStore(s => s.message);
  const line = useUriStore(s => s.line);
  const receivedAt = useUriStore(s => s.receivedAt);
  const voices = usePreferencesStore(s => s.characterVoices);
  const device = useMenuInputDevice(), player = useNetworkStore(s => s.playerId);
  const inez = useBoundHubQuest();
  const otherConversation = useHubStore(s => Boolean(walking && inez?.npc.owned && s.actors[player]?.grounded && canReachQuest(s.actors[player].feet, inez.npc.position)));
  useEffect(() => {
    if (otherConversation && line) useUriStore.setState(state => state.line?.id === line.id ? { line: null } : {});
  }, [otherConversation, line]);
  const inRange = useHubStore(s => Boolean(view && s.actors[player]?.grounded && canReachQuest(s.actors[player].feet, view.npc.position)));
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!view?.npc.busy) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [view?.npc.busy]);
  const visibleLine = view && !otherConversation ? line : null;
  const audioLocked = useWorldDialogueAudio(voices && Boolean(view), visibleLine ? { id: visibleLine.id, url: uriVoiceUrl(visibleLine.lineId), expiresAt: visibleLine.expiresAt } : null);
  if (!view || otherConversation) return null;
  const now = view.server_now + Math.max(0, clock - receivedAt) / 1000;
  const turn = Math.max(0, Math.ceil(view.npc.available_at - now));
  const talking = walking && view.npc.owned && inRange;
  const caption = talking ? uriLine(visibleLine?.lineId ?? uriConversationLine(view.stage)) : visibleLine ? uriLine(visibleLine.lineId) : null;
  const action = uriAction(view);
  return <>
    {caption && <section className="hub-quest-dialogue hub-uri-dialogue dialogue-subtitle menu-panel-frame" aria-label="Conversation with Uri">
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
