import { useEffect, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { activeHurricane, hurricaneMessage } from "../../world/stormEvent";

type Receipt = { key: string; registered?: boolean; error?: string };

// Only the requesting career learns its enrollment. A snapshot never contains
// the list of signups, and changing the character invalidates the old receipt.
export function useStormEntry(enabled: boolean): MenuRow[] {
  const map = useWorldStore(s => s.map);
  const player = useMotionView(s => s.playerId);
  const world = useSocialStore(s => s.view?.regional_world_id);
  const profile = useSocialStore(s => s.view?.profile.id);
  const career = useSocialStore(s => s.view?.profile.active_character_id);
  const editor = useSocialStore(s => s.view?.alpha?.active?.mode === "editor");
  const id = useMotionView(s => enabled && !editor && s.room_id === world
    ? activeHurricane(s, map)?.event_id : undefined);
  const revision = map?.map_revision;
  const phase = useMotionView(s => id ? s.snapshot?.storm_event?.phase : undefined);
  const line = useMotionView(s => {
    const event = id && activeHurricane(s, map);
    return event ? hurricaneMessage(event, s.snapshot!.simulation_time_s!) : "";
  });
  const generation = socialConnectionGeneration();
  const key = id && profile && player && revision && world != null
    ? JSON.stringify([generation, player, profile, career, world, revision, id]) : "";
  const [response, setResponse] = useState<Receipt>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!key) return;
    let current = true;
    requestSocial("storm_status", { event_id: id, world_id: world, map_revision: revision })
      .then(result => {
        if (!current || generation !== socialConnectionGeneration()) return;
        if (result.event_id !== id || typeof result.registered !== "boolean") throw new Error("Refresh this bulletin.");
        setResponse({ key, registered: result.registered });
      })
      .catch(error => {
        if (current && generation === socialConnectionGeneration()) setResponse({ key, error: String(error.message) });
      });
    return () => { current = false; };
  }, [key, id, generation, revision, world, retry]);

  if (!key || !phase) return [];
  const receipt = response?.key === key ? response : undefined;
  const busy = !receipt || (!receipt.error && receipt.registered === undefined);
  const observing = phase !== "warning" && !receipt?.registered;
  const label = busy ? "Checking registration…" : receipt?.error ? "Refresh registration" :
    receipt?.registered ? "Joined · Leave event" : observing ? "Registration closed" : "Join hurricane event";
  return [{
    id: "barrio-hurricane", label, adjustable: false, disabled: busy || (observing && !receipt?.error),
    description: "Barrio Logan · " + line + ". " + (receipt?.error ||
      (phase === "warning" ? "Optional trial. Keep the crossing clear. No rewards yet." : "Keep the crossing clear.")),
    action: () => {
      if (!receipt || busy || generation !== socialConnectionGeneration()) return;
      setResponse({ key });
      if (receipt.error) { setRetry(n => n + 1); return; }
      requestSocial(receipt.registered ? "storm_leave" : "storm_join",
        { event_id: id, world_id: world, map_revision: revision })
        .then(result => {
          if (result.event_id !== id || typeof result.registered !== "boolean") throw new Error("Refresh this bulletin.");
          const registered = result.registered;
          setResponse(old => old?.key === key ? { key, registered } : old);
        })
        .catch(error => setResponse(old => old?.key === key ? { key, error: String(error.message) } : old));
    },
  }];
}
