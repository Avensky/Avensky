import { useEffect } from "react";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { activeStorm, nearbyHurricane } from "../../world/stormEvent";
import { trialLine } from "../../world/stormTrial";
import { useStorm } from "../../store/missions/stormStore";
import { openStorm, stormKey } from "./stormSession";

// Stay mounted while the player reads the phone or switches camera.
export function StormLifecycle() {
  const map = useWorldStore(s => s.map);
  const player = useMotionView(s => s.playerId);
  const world = useSocialStore(s => s.view?.regional_world_id);
  const profile = useSocialStore(s => s.view?.profile.id);
  const career = useSocialStore(s => s.view?.profile.active_character_id);
  const editor = useSocialStore(s => s.view?.alpha?.active?.mode === "editor");
  const id = useMotionView(s => !editor && s.room_id === world ? activeStorm(s, map)?.event_id : undefined);
  const key = id && profile && player ? stormKey(id, player, profile, career) : "";
  const session = useStorm(s => s.session?.key === key ? s.session : undefined);
  const warning = useMotionView(s => {
    const event = id && activeStorm(s, map);
    if (!event || event.phase !== "warning" || (!event.refuge && !event.escape)) return false;
    const me = s.getMe();
    return me?.vehicle_id && !me.health?.defeated &&
      nearbyHurricane(event, me.position, s.snapshot!.simulation_time_s!) ? event.kind : false;
  });
  useEffect(() => {
    if (key) return openStorm(key);
  }, [key]);

  useEffect(() => {
    if (!id || !key || !warning) return;
    const radio = useMissionRadioStore.getState();
    const notice = "storm-warning-" + id;
    radio.publish({ source: "storm", id: notice, kind: "briefing", title: warning === "tornado" ? "University Avenue tornado" : "Barrio Logan hurricane",
      message: warning === "tornado" ? "Join near the center before touchdown. Drive through either mint gate on University Avenue." :
        "Join in Mission Log before the first wall. Track the MTS driveway, then stop in a mint ring." });
    return () => radio.dismissCurrent(notice);
  }, [id, key, warning]);

  const result = session?.progress?.result;
  useEffect(() => {
    if (!id || !result || !session) return;
    const radio = useMissionRadioStore.getState();
    radio.publish({ source: "storm", id: "storm-result-" + id,
      kind: result === "survived" ? "complete" : "update", title: session.event.escape ? "Survive the Tornado" : "Survive the Hurricane",
      message: trialLine(session.event, session.progress, 0) });
  }, [id, result, session]);
  return null;
}
