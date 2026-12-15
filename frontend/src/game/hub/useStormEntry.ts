import type { MenuRow } from "../../components/menus/TabbedMenu";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { activeHurricane, hurricaneMessage } from "../../world/stormEvent";
import { trialLine } from "../../world/stormTrial";
import { useStorm } from "../../store/missions/stormStore";
import { stormRequest, trackTurn } from "./stormSession";

export function useStormEntry(enabled: boolean): MenuRow[] {
  const map = useWorldStore(s => s.map);
  const session = useStorm(s => enabled ? s.session : undefined);
  const phase = useMotionView(s => session && activeHurricane(s, map)?.phase);
  const line = useMotionView(s => {
    const event = session && activeHurricane(s, map);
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
  const label = checking ? "Checking registration…" : error ? "Refresh hurricane bulletin" :
    finished ? "Survive the Hurricane" : joined ? "Joined · Leave event" :
    closed ? "Registration closed" : "Join hurricane event";
  const rows: MenuRow[] = [{
    id: "barrio-hurricane", label, adjustable: false, disabled: !!checking || (!error && (closed || !!finished)),
    description: error || "Barrio Logan · " + line + (event.refuge || finished ? "" : ". Keep the crossing clear."),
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
  return rows;
}
