import { useStorm } from "../store/missions/stormStore";
import { trialLine } from "../world/stormTrial";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useUIStore } from "../store/menus/uiStore";
import { snapshotEntity } from "../store/session/networkStore";
import { useMotionView, type MotionState } from "../store/session/networkViews";
import { useWorldStore } from "../store/world/worldStore";
import { vehicleSystems } from "../vehicles/vehicleSystems";
import { tornadoCountdown, tornadoSite, type TornadoSite } from "../world/tornadoTrack";
import { workNotice } from "../world/stormWorks";
import { activeStorm, nearbyHurricane } from "../world/stormEvent";
import "./tornadoNotice.css";

// Only the integer countdown and its start/end transitions reach React.
// Read the current snapshot on mount as well, including late arrivals.
function secondsToTouchdown(site: TornadoSite, { connected, snapshot, playerId }: MotionState) {
  if (!connected || !snapshot || snapshot.match_state?.phase === "ended") return null;
  const driver = snapshotEntity(snapshot, playerId);
  if (!driver?.vehicle_id || driver.health?.defeated || vehicleSystems(driver.vehicle_id) !== "road") return null;
  const [x, y, z] = driver.position;
  if (snapshot.storm_works) return workNotice(snapshot.storm_works, driver.position);
  return tornadoCountdown(site, vehiclePresentationSeconds(snapshot), x, y, z);
}

function NearbyNotice({ site }: { site: TornadoSite }) {
  const countdown = useMotionView(state => secondsToTouchdown(site, state));
  if (countdown === null) return null;
  if (typeof countdown === "string") return <div className="tornado-notice" role="status">
    <span><strong>Road crew</strong>{countdown}</span>
  </div>;
  return <div className="tornado-notice" role="status">
    <svg aria-hidden="true" width="23" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round">
      <path d="M2 4h20M4 8h15M7 12h11M8 16h7M7 20h4" />
    </svg>
    <span>
      <strong>Tornado{countdown > 0 && <span aria-hidden="true"> · {countdown}s</span>}</strong>
      {site === true ? "Use paved road" : "Avoid the strip"}
    </span>
  </div>;
}

function RegionalNotice() {
  const session = useStorm(s => s.session);
  const map = useWorldStore(s => s.map);
  const tornado = useMotionView(s => activeStorm(s, map)?.kind === "tornado");
  const line = useMotionView(state => {
    const event = activeStorm(state, map);
    if (!event) return null;
    const driver = snapshotEntity(state.snapshot, state.playerId);
    if (!driver?.vehicle_id || driver.health?.defeated || vehicleSystems(driver.vehicle_id) !== "road") return null;
    const time = vehiclePresentationSeconds(state.snapshot);
    const guidance = session?.event.event_id === event.event_id && trialLine(event, session.progress, time);
    return guidance || nearbyHurricane(event, driver.position, time);
  });
  return line ? <div className="tornado-notice" role="status">
    <span><strong>{tornado ? "University Avenue tornado" : "Barrio Logan hurricane"}</strong>{line}</span>
  </div> : null;
}

export function TornadoNotice() {
  const site = useWorldStore(s => tornadoSite(s.map));
  const visible = useUIStore(s => s.screen === "sandbox" && !s.isModeLoading && s.overlay === null);
  const map = useWorldStore(s => s.map);
  const trial = useMotionView(s => activeStorm(s, map)?.kind === "tornado");
  return visible ? <>
    {map?.map_id === "binational_practice" && <RegionalNotice />}
    {site && !trial && <NearbyNotice site={site} />}
  </> : null;
}
