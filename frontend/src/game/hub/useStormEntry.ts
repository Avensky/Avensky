import type { MenuRow } from "../../components/menus/TabbedMenu";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { activeStorm, hurricaneMessage } from "../../world/stormEvent";
import { trialLine } from "../../world/stormTrial";
import { useStorm } from "../../store/missions/stormStore";
import { stormRequest, trackTurn } from "./stormSession";

export function useStormEntry(enabled: boolean): MenuRow[] {
  const map = useWorldStore(s => s.map);
  const session = useStorm(s => enabled ? s.session : undefined);
  const phase = useMotionView(s => session && activeStorm(s, map)?.phase);
  const line = useMotionView(s => {
    const event = session && activeStorm(s, map);
    if (!session || !event || event.event_id !== session.event.event_id) return "";
    const now = s.snapshot!.simulation_time_s!;
    return trialLine(event, session.progress, now) || hurricaneMessage(event, now);
  });
  if (!session || !phase || !line) return [];
  const { key, event, progress, error, busy } = session;
  const checking = busy || (!progress && !error);
  const joined = progress?.registered;
  const closed = phase !== "warning" && !joined;
  const finished = progress?.result || progress?.confirming;
  const tornado = !!event.escape;
  const label = checking ? "Checking registration…" : error ? "Refresh storm bulletin" :
    finished ? (tornado ? "Survive the Tornado" : "Survive the Hurricane") : joined ? "Joined · Leave event" :
    closed ? "Registration closed" : tornado ? "Join tornado escape" : "Join hurricane event";
  const rows: MenuRow[] = [{
    id: tornado ? "university-tornado" : "barrio-hurricane", label, adjustable: false, disabled: !!checking || (!error && (closed || !!finished)),
    description: error || (tornado ? "University Ave · " : "Barrio Logan · ") + line + (tornado || event.refuge || finished ? "" : ". Keep the crossing clear."),
    action: () => void stormRequest(key, error ? "storm_status" : joined ? "storm_leave" : "storm_join"),
  }];
  if (event.refuge && !finished && !closed && phase !== "all_clear") {
    rows.push({
      id: "barrio-hurricane-gps", label: "Track MTS park-and-ride",
      description: "GPS ends at the driveway. Stop in either mint ring for " + event.refuge.hold_seconds +
        " seconds before the second wall. Stay until all clear.",
      adjustable: false, action: () => trackTurn(session),
    });
  }
  if (tornado && !finished && !closed && !progress?.escaped && (phase === "warning" || phase === "crossing")) {
    for (const gate of [0, 1] as const) rows.push({
      id: "university-exit-" + gate, label: gate ? "Track east exit" : "Track west exit",
      description: "Join near the middle. Take the paved road through either mint gate and keep driving. Stay clear until the all clear.",
      adjustable: false, action: () => trackTurn(session, gate),
    });
  }
  return rows;
}
