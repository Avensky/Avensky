import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useUIStore } from "../store/menus/uiStore";
import { snapshotEntity } from "../store/session/networkStore";
import { useMotionView, type MotionState } from "../store/session/networkViews";
import { useWorldStore } from "../store/world/worldStore";
import { vehicleSystems } from "../vehicles/vehicleSystems";
import { tornadoAt, tornadoSite } from "../world/tornadoTrack";
import "./tornadoNotice.css";

const { leadSeconds, crossingSeconds } = cycle.tornado;

// Only the integer countdown and its start/end transitions reach React.
// Read the current snapshot on mount as well, including late arrivals.
function secondsToTouchdown({ connected, snapshot, playerId }: MotionState) {
  if (!connected || !snapshot || snapshot.match_state?.phase === "ended") return null;
  const funnel = tornadoAt(true, vehiclePresentationSeconds(snapshot));
  if (!funnel || funnel.age >= leadSeconds + crossingSeconds) return null;
  const driver = snapshotEntity(snapshot, playerId);
  if (!driver?.vehicle_id || driver.health?.defeated || vehicleSystems(driver.vehicle_id) !== "road") return null;
  const [x, , z] = driver.position;
  if (Math.hypot(funnel.x - x, funnel.z - z) > 220) return null;
  return Math.max(0, Math.ceil(leadSeconds - funnel.age));
}

function NearbyNotice() {
  const countdown = useMotionView(secondsToTouchdown);
  if (countdown === null) return null;
  return <div className="tornado-notice" role="status">
    <svg aria-hidden="true" width="23" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round">
      <path d="M2 4h20M4 8h15M7 12h11M8 16h7M7 20h4" />
    </svg>
    <span>
      <strong>Tornado{countdown > 0 && <span aria-hidden="true"> · {countdown}s</span>}</strong>
      Use paved road
    </span>
  </div>;
}

export function TornadoNotice() {
  const site = useWorldStore(s => tornadoSite(s.map));
  const visible = useUIStore(s => s.screen === "sandbox" && !s.isModeLoading && s.overlay === null);
  return visible && site ? <NearbyNotice /> : null;
}
