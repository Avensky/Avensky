import { useCallback, useEffect, useRef, useState } from "react";
import { isPatrol, type Patrol } from "../../store/missions/dispatchModel";
import { requestDispatch } from "../../store/missions/dispatchStore";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";

const phases = ["idle", "waiting", "attaching", "pulling", "helping"] as const;
type Status = {
  psi: number;
  depth: number;
  near: boolean;
  eta: number | null;
  dispatch?: Patrol | null;
  hailed: boolean;
  phase: typeof phases[number];
  can_assist: boolean;
  rescue_distance: number | null;
  can_call: boolean;
};
type Command = "status" | "road" | "air_down" | "call" | "hail" | "assist" | "cancel";

function confirmed(value: Record<string, unknown>): value is Status {
  return (value.psi === 20 || value.psi === 35) && Number.isFinite(value.depth) &&
    phases.some(phase => phase === value.phase) && typeof value.near === "boolean" &&
    typeof value.hailed === "boolean" && typeof value.can_call === "boolean" &&
    typeof value.can_assist === "boolean" && (value.eta === null || Number.isFinite(value.eta)) &&
    (value.dispatch == null || isPatrol(value.dispatch)) &&
    (value.rescue_distance === null || Number.isFinite(value.rescue_distance));
}

function guidance(state: Status) {
  switch (state.phase) {
    case "waiting":
      if (state.dispatch) return state.dispatch.eta > 0
        ? `Tow truck arriving in about ${Math.ceil(state.dispatch.eta)}s. Stay stopped.`
        : "Tow truck arriving. Stay stopped.";
      return state.hailed ? "Patrol flagged. Stay stopped." : "Waiting for a driver or patrol. Stay stopped.";
    case "attaching": return "Connecting the winch. Stay stopped.";
    case "pulling": return "Winch pulling. Release the brakes.";
    case "helping": return "Winch connected. Hold the brake to anchor your vehicle.";
    case "idle": return state.can_call
      ? "Calling lets a nearby driver or patrol winch you free."
      : "Stop in a rut, near storm damage or with major damage to call.";
  }
}

function Roadside({ world, trail }: { world: number; trail: boolean }) {
  const [state, setState] = useState<Status>();
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ command: Command } | null>(null);
  const send = useCallback(async (command: Command) => {
    // A status poll must neither swallow a button press nor overwrite its reply.
    if (pending.current && (pending.current.command !== "status" || command === "status")) return;
    const ticket = { command };
    pending.current = ticket;
    if (command !== "status") setBusy(true);
    try {
      const result = await requestSocial("roadside", { world, command });
      if (pending.current !== ticket) return;
      if (!confirmed(result)) throw new Error("Unable to confirm roadside status.");
      setState(result);
      if (command === "call" || command === "hail" || command === "assist" || command === "cancel") {
        void requestDispatch("status");
      }
      setError("");
    } catch (e) {
      if (pending.current !== ticket) return;
      if (command === "status") setState(undefined);
      setError(e instanceof Error ? e.message : "Unable to reach dispatch.");
    } finally {
      if (pending.current === ticket) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [world]);
  const polling = opened && !!state;
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => { void send("status"); }, 1500);
    return () => window.clearInterval(timer);
  }, [polling, send]);
  const idle = state?.phase === "idle";
  const helping = state?.phase === "helping";
  return <fieldset className="transmission-mode" aria-busy={busy}>
    <div className="cockpit-segments">
      <button type="button" aria-expanded={opened} onClick={() => {
        if (!opened) { setError(""); void send("status"); }
        setOpened(!opened);
      }}>Tires &amp; roadside assistance</button>
    </div>
    {opened && <>
      {!state && !error && <small role="status">Checking dispatch…</small>}
      {state && <>
        <small>Rut depth · {Math.round(state.depth*100)}% {state.near && " · Patrol nearby"}</small>
        {idle && <div className="cockpit-segments">
          <button type="button" aria-pressed={state.psi === 35} onClick={() => send("road")}>35 PSI · Road</button>
          <button type="button" aria-pressed={state.psi === 20} onClick={() => send("air_down")}>20 PSI · Trail</button>
        </div>}
        <small role="status">{guidance(state)}</small>
        {!idle && !helping && state.eta !== null && <small>
          {state.eta > 0 ? `Fallback to spawn in ${state.eta}s` : "Waiting for a clear spawn"}
        </small>}
        <div className="cockpit-segments">
          {idle ? <button type="button" disabled={!state.can_call} onClick={() => send("call")}>Call tow</button>
            : <button type="button" onClick={() => send("cancel")}>{helping ? "Release winch" : "Cancel tow"}</button>}
          {(idle || state.phase === "waiting") && <button type="button"
            disabled={!state.near || state.hailed || (idle && !state.can_call)}
            onClick={() => send("hail")}>Yell for tow</button>}
        </div>
        {idle && (trail || state.can_assist) && <>
          <small>{state.rescue_distance === null ? "Park 8–30 m from an open call with a clear path."
            : `Driver requesting help · ${Math.round(state.rescue_distance)} m${state.can_assist ? "" : " · Stop and lift off"}`}</small>
          <div className="cockpit-segments">
            <button type="button" disabled={!state.can_assist} onClick={() => send("assist")}>Assist driver</button>
          </div>
        </>}
        {(helping || (idle && state.can_assist)) && <small>
          Eligible rescues earn 50 AVB when both drivers are signed in. Once per driver, up to five per UTC day.
        </small>}
      </>}
      {error && <small role="alert">{error}</small>}
      {error && !state && <div className="cockpit-segments">
        <button type="button" onClick={() => { setError(""); void send("status"); }}>Retry dispatch</button>
      </div>}
    </>}
  </fieldset>;
}

export function RoadsideControls() {
  const world = useNetworkStore(s => s.connected ? s.room_id : null);
  const player = useNetworkStore(s => s.playerId);
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId);
  if (world === null || ["VEHICLE", "TANK", "HAWAII_RESCUE"].includes(vehicle)) return null;
  const trail = ["SIERRA", "LANDCRUISER", "FORTUNER"].includes(vehicle);
  return <Roadside key={`${world}/${player}/${vehicle}`} world={world} trail={trail} />;
}
