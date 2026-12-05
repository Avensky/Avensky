import { useCallback, useEffect, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";

type Status = { psi: number; depth: number; near: boolean; eta: number | null; hailed: boolean };

function Roadside({ world }: { world: number }) {
  const [state, setState] = useState<Status>();
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(false);
  const pending = useRef(false);
  const send = useCallback(async (command: string) => {
    if (pending.current) return;
    pending.current = true;
    if (command !== "status") setError("");
    try {
      const result = await requestSocial("roadside", { world, command });
      if (!Number.isFinite(result.psi) || !Number.isFinite(result.depth)) throw new Error("Check connection.");
      setState(result as Status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reach dispatch.");
    } finally { pending.current = false; }
  }, [world]);
  useEffect(() => {
    if (!opened) return;
    const refresh = () => { void send("status"); };
    const timer = window.setInterval(refresh, 1500);
    return () => window.clearInterval(timer);
  }, [opened, send]);
  return <fieldset className="transmission-mode">
    <div className="cockpit-segments">
      <button type="button" aria-expanded={opened} onClick={() => {
        if (!opened) { setError(""); void send("status"); }
        setOpened(!opened);
      }}>Tires &amp; roadside assistance</button>
    </div>
    {opened && <>
      {state && <>
        <small>Rut depth · {Math.round(state.depth*100)}% {state.near && " · Patrol nearby"}</small>
        <div className="cockpit-segments">
          <button type="button" aria-pressed={state.psi === 35} onClick={() => send("road")}>35 PSI · Road</button>
          <button type="button" aria-pressed={state.psi === 20} onClick={() => send("air_down")}>20 PSI · Trail</button>
        </div>
        <div className="cockpit-segments">
          {state.eta === null ? <button type="button" onClick={() => send("call")}>Call tow</button>
            : <button type="button" onClick={() => send("cancel")}>Cancel tow</button>}
          <button type="button" disabled={!state.near || state.hailed} onClick={() => send("hail")}>Yell for tow</button>
        </div>
        <small role="status">{state.eta === null ? "Stop to adjust pressure or call from a rut. Recovery returns you to spawn."
          : `${state.hailed ? "Patrol flagged" : "Tow requested"} · ${state.eta}s · Stay stopped`}</small>
      </>}
      {error && <small role="alert">{error}</small>}
    </>}
  </fieldset>;
}

export function RoadsideControls() {
  const world = useNetworkStore(s => s.connected ? s.room_id : null);
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId);
  if (world === null || ["VEHICLE", "TANK", "HAWAII_RESCUE"].includes(vehicle)) return null;
  return <Roadside key={world + vehicle} world={world} />;
}
