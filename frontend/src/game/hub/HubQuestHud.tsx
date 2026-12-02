import { useEffect, useState } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { useNetworkStore } from "../../store/session/networkStore";
import { useHubStore } from "./hubStore";
import { cancelHubConversation, interactWithQuest } from "./hubQuestClient";
import { canReachQuest, INEZ_ANCHOR, questAction, questDialogue } from "./hubQuestModel";
import { useHubQuestStore } from "./hubQuestStore";
import { useBoundHubQuest } from "./hubQuestBinding";
import { useBoundUri } from "./uriPrologueBinding";
import "../dialogue/dialogueSubtitle.css";

export function HubQuestHud({ walking }: { walking: boolean }) {
  const view = useBoundHubQuest();
  const uri = useBoundUri();
  const pending = useHubQuestStore(s => s.pending);
  const message = useHubQuestStore(s => s.message);
  const receivedAt = useHubQuestStore(s => s.receivedAt);
  const device = useMenuInputDevice();
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!view?.npc.owned) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [view?.npc.owned]);
  const player = useNetworkStore(s => s.playerId);
  const inRange = useHubStore(s => {
    const actor = s.actors[player];
    return Boolean(view && actor?.grounded && canReachQuest(actor.feet, view.npc.position));
  });
  if (!view) return null;
  const now = view.server_now + Math.max(0, clock - receivedAt) / 1000;
  const turnSeconds = Math.max(0, Math.ceil(view.npc.available_at - now));
  const dialog = walking && view.npc.owned && inRange;
  const meetUri = uri?.stage === "meet";
  const action = questAction(view, INEZ_ANCHOR, meetUri);
  return <>
    {dialog && <section className="hub-quest-dialogue dialogue-subtitle menu-panel-frame" aria-label="Conversation with Inez">
      <header><strong>Inez</strong><span>Your turn · {turnSeconds > 0 ? `${turnSeconds}s` : "Finishing up…"}</span></header>
      <p>{meetUri ? "Uri is lending the shop car for this run. Speak to him at Avensky Tech, then come back and we'll get you started." : questDialogue(view)}</p>
      <div>
        <button type="button" disabled={pending} onClick={() => interactWithQuest(INEZ_ANCHOR)}>{pending ? "Waiting…" : `${device === "controller" ? "Y · " : device === "keyboard" ? "F · " : ""}${action.label}`}</button>
        {action.action !== "quest_cancel" && <button type="button" disabled={pending} onClick={cancelHubConversation}>{device === "controller" ? "B · " : device === "keyboard" ? "Esc · " : ""}Leave</button>}
      </div>
      {message && <p className="hub-quest-message" role="status">{message}</p>}
    </section>}
  </>;
}
