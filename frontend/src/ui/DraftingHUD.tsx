import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { startVehicleFeedbackFreshness, useVehicleFeedbackFreshness } from "../combat/vehicleFeedbackFreshness";
import { useMotionView, type MotionState } from "../store/session/networkViews";
import "./draftingHud.css";

// The server chooses the lead car and runs both timers. Position changes
// alone should never cause a HUD render, even while a pass is in progress.
function draftReadout(state: MotionState) {
  const me = state.connected ? state.getMe() : null;
  const draft = me?.drafting;
  if (!me?.vehicle_id || me.id !== state.playerId || me.room_id !== state.room_id ||
      me.health?.defeated || state.snapshot?.match_state?.phase === "ended" || !draft) return null;
  const airflow = Math.round(draft.strength * 20) / 20;
  const progress = Math.round(draft.progress * 100);
  if (!airflow && !progress && !draft.ready) return null;
  return { airflow, progress, ready: draft.ready, points: draft.points };
}

export function DraftingHUD() {
  useEffect(startVehicleFeedbackFreshness, []);
  const live = useVehicleFeedbackFreshness(s => s.signal === "live");
  const draft = useMotionView(useShallow(draftReadout));
  if (!live || !draft) return null;
  const { airflow, progress, ready, points } = draft;
  return (
    <div className="drafting-hud" data-ready={ready}>
      {airflow > 0 && <div className="drafting-air" aria-hidden="true" style={{ opacity: airflow }}>
        <span><i /><i /><i /></span>
        <span><i /><i /><i /></span>
      </div>}
      {(progress > 0 || ready || points > 0) && <div className="drafting-readout">
        <svg aria-hidden="true" width="20" height="16" viewBox="0 0 24 18" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 5h8a2 2 0 1 0-2-2M1 9h18a3 3 0 1 0-3-3M5 13h9a2 2 0 1 1-2 2" />
        </svg>
        <strong>{ready ? "Pass ready" : "Drafting"}</strong>
        {points > 0 && <span className="drafting-score">{points} pts</span>}
        {progress > 0 && <div role="progressbar" aria-label="Draft charge"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ transform: `scaleX(${progress / 100})` }} />
        </div>}
      </div>}
    </div>
  );
}
