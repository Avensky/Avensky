import { yardBearing } from "../../navigation/dispatchDestination";
import { useHubStore } from "../../game/hub/hubStore";
import { useReverseGuide } from "../../game/hub/useReverseGuide";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { dispatchGuide } from "../../store/missions/dispatchModel";
import { useMotionView } from "../../store/session/networkViews";
import { useUIStore } from "../../store/menus";
import { useMissionRadioStore } from "../../store/missions";
import { useNavigationStore } from "../../store/world";
import { ctfObjectiveLine } from "../../game/stats/ctfObjective";
import { useHarborMissionSummary } from "../../game/hub/harborMissionSummary";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph } from "../../components/controller";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { useEffect, useRef } from "react";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import "../../game/menus/missionPresentation.css";

let returnFocus: { entry: string; tab: "log" | "taxi" } | null = null;
function compactEntryKey() {
  const network = useNetworkStore.getState(), profile = useSocialStore.getState().view?.profile, map = useWorldStore.getState().map;
  return JSON.stringify([network.playerId, network.room_id, profile?.active_character_id ?? profile?.id, map?.map_id, map?.map_revision]);
}

/** A glance view only. Full details and retained updates belong to Mission Log. */
export function MissionApps() {
  const objective = useMotionView(ctfObjectiveLine);
  const mission = useNavigationStore(state => state.mission);
  const harbor = useHarborMissionSummary();
  const bulletin = useMissionRadioStore(state => state.current);
  const pressOwner = useMenuPressOwner(".mission-summary");
  const opener = useRef<HTMLDivElement>(null);
  const taxiOpener = useRef<HTMLDivElement>(null);
  const noticePress = useRef<string | null>(null);
  useEffect(() => {
    const previous = returnFocus;
    returnFocus = null;
    if (previous?.entry === compactEntryKey() && useUIStore.getState().overlay === null)
      (previous.tab === "taxi" ? taxiOpener.current : opener.current)?.focus({ preventScroll: true });
  }, []);
  const board = useDispatchStore(s => s.board);
  const dock = useReverseGuide();
  const guide = dock ?? (board && dispatchGuide(board));
  const player = useNetworkStore(s => s.playerId);
  const walking = useHubStore(s => Boolean(s.actors[player]));
  const installed = useWorldStore(s => s.map?.map_id === "harbor_loop" && !!s.map.land_tornado);
  const bearing = useHubStore(s => {
    const actor = s.actors[player], yard = board?.yard;
    return yard?.held && !yard.can_reclaim && actor ? yardBearing(actor.feet, actor.yaw, [yard.x, 0, yard.z]) : null;
  });
  const title = objective ?? guide?.title ?? harbor?.title ?? mission?.title ?? "Free drive";
  const instruction = objective ? "Open Mission Log for the objective" : bearing ?? guide?.instruction ?? harbor?.objective ?? mission?.objective;
  const update = bulletin && !dock ? `${bulletin.kind === "complete" ? "Completed" : "Update"} · ${bulletin.title}` : null;
  return <ul {...pressOwner} className="mission-apps mission-summary" aria-label="Mission list" data-update={Boolean(update)}>
    <li><GameButton ref={opener} variant="custom" className="mission-open" aria-label={`Open Mission Log · ${title}`} title={instruction ?? title}
      onPress={() => { returnFocus = { entry: compactEntryKey(), tab: "log" }; useUIStore.getState().setOverlay("missions"); }}>
      <span><strong role={update ? "status" : undefined} title={bulletin?.message}>{update ?? title}</strong>{instruction && <small>{instruction}</small>}</span><ControlGlyph keyboard="L" />
    </GameButton></li>
    {bulletin && update && <li className="mission-compact-update">
      <GameButton variant="custom" className="mission-dismiss" aria-label="Dismiss mission update" title="Dismiss this update; keep progress and history"
        onPointerDownCapture={() => { noticePress.current = bulletin.id; }} onPointerCancel={() => { noticePress.current = null; }}
        onPress={event => {
          const id = event.type === "pointerup" ? noticePress.current : bulletin.id;
          noticePress.current = null;
          if (id) useMissionRadioStore.getState().dismissCurrent(id);
        }}>Clear</GameButton>
    </li>}
    {walking && installed && <li className="mission-taxi-entry">
      <GameButton ref={taxiOpener} variant="custom" className="mission-open" aria-label="Open Harbor Taxi"
        onPress={() => { returnFocus = { entry: compactEntryKey(), tab: "taxi" }; useUIStore.getState().setOverlay("missions", "taxi"); }}>
        {board?.taxi?.active && board.taxi.active.stage !== "arrived" ? "My taxi ride" : "Call a taxi"}
      </GameButton>
    </li>}
  </ul>;
}
