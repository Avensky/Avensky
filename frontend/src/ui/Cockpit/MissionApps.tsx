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

let returnFocus: string | null = null;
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
  const noticePress = useRef<string | null>(null);
  useEffect(() => {
    const sameEntry = returnFocus === compactEntryKey();
    returnFocus = null;
    if (sameEntry && useUIStore.getState().overlay === null) opener.current?.focus({ preventScroll: true });
  }, []);
  const title = objective ?? harbor?.title ?? mission?.title ?? "Free drive";
  const instruction = objective ? "Open Mission Log for the objective" : harbor?.objective ?? mission?.objective;
  const update = bulletin ? `${bulletin.kind === "complete" ? "Completed" : "Update"} · ${bulletin.title}` : null;
  return <ul {...pressOwner} className="mission-apps mission-summary" aria-label="Mission list" data-update={Boolean(bulletin)}>
    <li><GameButton ref={opener} variant="custom" className="mission-open" aria-label={`Open Mission Log · ${title}`} title={instruction ?? title}
      onPress={() => { returnFocus = compactEntryKey(); useUIStore.getState().setOverlay("missions"); }}>
      <span><strong role={update ? "status" : undefined} title={bulletin?.message}>{update ?? title}</strong>{instruction && <small>{instruction}</small>}</span><ControlGlyph keyboard="L" />
    </GameButton></li>
    {bulletin && <li className="mission-compact-update">
      <GameButton variant="custom" className="mission-dismiss" aria-label="Dismiss mission update" title="Dismiss this update; keep progress and history"
        onPointerDownCapture={() => { noticePress.current = bulletin.id; }} onPointerCancel={() => { noticePress.current = null; }}
        onPress={event => {
          const id = event.type === "pointerup" ? noticePress.current : bulletin.id;
          noticePress.current = null;
          if (id) useMissionRadioStore.getState().dismissCurrent(id);
        }}>Clear</GameButton>
    </li>}
  </ul>;
}
