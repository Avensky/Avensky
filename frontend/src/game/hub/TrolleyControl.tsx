import { useEffect, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { admittedSurfaces } from "../../reviews/driveFrame";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { palmWestInstallations } from "../../world/regionalSurface";
import { platformNames, trolleyAt } from "../../world/loganTrolley";
import { useLoganRide, leaveTrolley } from "../../world/loganRide";
import "./trolleyControl.css";

export function TrolleyControl() {
  const map = useWorldStore(s => s.map);
  const world = useMotionView(s => s.room_id);
  const driver = useMotionView(s => s.playerId);
  const manifest = useMotionView(s => {
    if (!s.connected || !s.snapshot || s.snapshot.match_state || world == null ||
        !map || map.combat_world_id !== world || map.map_id !== "binational_practice") return;
    const installed = admittedSurfaces.get(map);
    if (installed && palmWestInstallations.has(installed)) return installed;
  });
  const stopped = useMotionView(s => {
    const car = s.getMe();
    return !!car && car.id === driver && car.room_id === world && !car.health?.defeated && Math.abs(car.speed) < .3;
  });
  const normalCamera = useGameStore(s => s.camera === "DEFAULT");
  const view = useLoganRide(s => s.view);
  const allowed = stopped && normalCamera && !!manifest;
  useEffect(() => {
    if (!allowed) leaveTrolley();
    return leaveTrolley;
  }, [allowed, manifest, driver]);
  if (!manifest || world == null) return null;
  return <div className="logan-service" data-riding={!!view}>
    <ServicePanel key={world + "/" + driver} world={world} stopped={stopped}/>
    <button type="button" disabled={!allowed} onClick={() =>
      view ? leaveTrolley() : useLoganRide.setState({ driver, manifest, view: "outside" })}>
      {view ? "Return to car" : !normalCamera ? "Use chase view" : "Ride camera"}
    </button>
    {view && <button type="button" onClick={() => useLoganRide.setState({view:view === "cab" ? "outside" : "cab"})}>
      {view === "cab" ? "Outside" : "Cab view"}
    </button>}
  </div>;
}

function ServicePanel({world, stopped}: {world:number; stopped:boolean}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const start = useMotionView(s => s.snapshot?.logan_trolley?.start);
  const outbound = useMotionView(s => s.snapshot?.logan_trolley?.outbound);
  const time = useMotionView(s => Math.floor((s.snapshot?.simulation_time_s ?? 0) * 4) / 4);
  const phase = trolleyAt(start === undefined ? undefined : { start, outbound: !!outbound }, time);
  async function depart() {
    setBusy(true);
    setMessage("");
    try {
      await requestSocial("regional_trolley_depart", {world_id:world, previous:start ?? null});
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Check the timetable and try again.");
    } finally { setBusy(false); }
  }
  const destination = platformNames[phase.target];
  return <>
    <div><strong>Logan trolley · {phase.moving ? "To " : ""}{destination}</strong>
      <small>{phase.moving ? Math.round(phase.speed * 2.23694) + " MPH · " + phase.eta + " s to arrival" :
        phase.wait ? "Boarding · " + phase.wait + " s" : "Shared shuttle · Your car stays here"}</small>
      {message && <small role="alert">{message}</small>}
    </div>
    <button type="button" disabled={busy || !stopped || phase.wait > 0} onClick={depart}>
      {busy ? "Dispatching…" : !stopped ? "Stop to dispatch" : phase.wait ? "In service" : "Send to " + platformNames[1-phase.target]}
    </button>
  </>;
}
