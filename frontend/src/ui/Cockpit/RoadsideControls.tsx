import { useCallback, useEffect, useRef, useState } from "react";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { canDrive } from "../../controls/inputRouting";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useMotionView } from "../../store/session/networkViews";
import { HUD_STALE_MS, useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { roadsidePrompt } from "./roadsidePrompt";
import { isPatrol, type Patrol } from "../../store/missions/dispatchModel";
import { requestDispatch } from "../../store/missions/dispatchStore";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";

const phases = ["idle", "waiting", "attaching", "pulling", "helping"] as const;
const tread = { road:"Road", rain:"Rain", track:"Track", "all-terrain":"All-terrain", mud:"Mud" };
type Fit = { compound: keyof typeof tread; cold_percent: number; bump_mm: number };

function validFit(value: unknown): value is Fit {
  if (!value || typeof value !== "object") return false;
  const fit = value as Fit;
  return typeof fit.compound === "string" && Object.hasOwn(tread, fit.compound) &&
    Number.isInteger(fit.cold_percent) && fit.cold_percent >= 80 && fit.cold_percent <= 120 &&
    Number.isSafeInteger(fit.bump_mm) && fit.bump_mm >= 0;
}

type Status = {
  fitted?: Fit;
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
  overturned?: boolean;
  righting?: { ticket: string; meters: number } | null;
};
type Command = "status" | "road" | "air_down" | "call" | "hail" | "assist" | "cancel" | "right";

function confirmed(value: Record<string, unknown>): value is Status {
  if (value.fitted !== undefined && !validFit(value.fitted)) return false;
  const offer = value.righting;
  if (value.overturned !== undefined && typeof value.overturned !== "boolean") return false;
  if (offer != null && (typeof offer !== "object" || !("ticket" in offer) ||
      typeof offer.ticket !== "string" || !offer.ticket.trim() || !("meters" in offer) ||
      typeof offer.meters !== "number" || !(offer.meters >= 0 && offer.meters <= 7))) return false;
  return (value.psi === 20 || value.psi === 35) && Number.isFinite(value.depth) &&
    phases.some(phase => phase === value.phase) && typeof value.near === "boolean" &&
    typeof value.hailed === "boolean" && typeof value.can_call === "boolean" &&
    typeof value.can_assist === "boolean" && (value.eta === null || Number.isFinite(value.eta)) &&
    (value.dispatch == null || isPatrol(value.dispatch)) &&
    (value.rescue_distance === null || Number.isFinite(value.rescue_distance));
}

function guidance(state: Status) {
  if (state.overturned) {
    if (state.phase === "idle") return state.can_call
      ? "A tow call also lets a nearby bystander flip your car upright. Damage stays."
      : "Stay still until roadside assistance is available.";
    if (state.phase === "waiting") return "Waiting for a driver or tow. Stay stopped.";
    if (state.phase === "attaching" || state.phase === "pulling") return "Stay still while the crew turns your car upright.";
  }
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
      : "Stop after a rollover, in a rut, near storm damage or with major damage to call.";
  }
}

function useRoadside(world: number, opened: boolean) {
  const [state, setState] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ command: Command } | null>(null);
  const send = useCallback(async (command: Command, id?: string) => {
    if (command === "right" && !id) return;
    // A status poll must neither swallow a button press nor overwrite its reply.
    if (pending.current && (pending.current.command !== "status" || command === "status")) return;
    const ticket = { command };
    pending.current = ticket;
    if (command !== "status") setBusy(true);
    try {
      const result = await requestSocial("roadside", { world, command, ...(command === "right" ? { id } : {}) });
      if (pending.current !== ticket) return;
      if (!confirmed(result)) throw new Error("Unable to confirm roadside status.");
      setState(result);
      if (command === "call" || command === "hail" || command === "assist" || command === "right" || command === "cancel") {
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
  useEffect(() => () => { pending.current = null; }, []);
  const polling = opened && !!state;
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => { void send("status"); }, 1500);
    return () => window.clearInterval(timer);
  }, [polling, send]);
  return { state, busy, error, setError, send };
}

/** The ordinary cockpit panel remains available. Only show a direct action
 * after the car has settled and the server has confirmed eligibility. */
export function RolloverControls({ world, role }: { world: number; role: "owner" | "helper" }) {
  const { state, busy, error, send } = useRoadside(world, true);
  const press = useMenuPressOwner();
  const device = useMenuInputDevice();
  const hints = usePreferencesStore(s => s.drivingHints) && device !== "touch";
  useEffect(() => {
    const timer = window.setTimeout(() => { void send("status"); }, 400);
    return () => window.clearTimeout(timer);
  }, [send]);
  const owner = role === "owner";
  const offer = state?.righting;
  const waiting = state?.phase === "waiting" || state?.phase === "attaching" || state?.phase === "pulling";
  const retry = !!error && !state;
  if (owner && !retry && (!state?.overturned || !(waiting || (state.phase === "idle" && state.can_call)))) return null;
  if (!owner && (!offer || state?.phase !== "idle")) return null;
  const label = retry ? "Retry" : !owner ? "Right vehicle" : waiting ? "Cancel tow" : "Call tow";
  const message = error || (!owner ? "The driver asked for help flipping their car upright." :
    state?.phase === "waiting" && state.eta != null ? "Stay stopped. Recovery in " + Math.ceil(state.eta) + "s." :
    state ? guidance(state) : "");
  function activate() {
    const net = useMotionView.getState(), car = net.getMe();
    const age = performance.now() - (net.snapshot?.received_at_ms ?? -Infinity);
    if (!car || world !== net.room_id || !canDrive() || document.hidden ||
      !(age >= 0 && age <= HUD_STALE_MS) || roadsidePrompt(net, car) !== role) return;
    if (retry) void send("status");
    else if (owner) void send(waiting ? "cancel" : "call");
    else if (offer) void send("right", offer.ticket);
  }
  return <div {...press} className="vehicle-defeated-banner rollover-assistance" data-driving-controls
    aria-label="Rollover assistance" aria-busy={busy}>
    <div className="vehicle-recovery-copy">
      <strong>{!owner && offer ? "Overturned car · " + Math.round(offer.meters) + " m" : "Vehicle overturned"}</strong>
      <small role={error ? "alert" : "status"}>{message}</small>
      {hints && <small><ControlGlyph controller={["LB", "VIEW"]} keyboard="F4" /> Drive › Roadside</small>}
      {owner && hints && <small><ControlGlyph controller="LS" keyboard="R" /> Free reset at spawn</small>}
    </div>
    <div className="vehicle-water-return">
      <button key={offer?.ticket ?? label} type="button" disabled={busy} onClick={activate}>
        {busy ? "Waiting…" : label}
      </button>
    </div>
  </div>;
}

function Roadside({ world, trail }: { world: number; trail: boolean }) {
  const [opened, setOpened] = useState(false);
  const { state, busy, error, setError, send } = useRoadside(world, opened);
  const idle = state?.phase === "idle";
  const helping = state?.phase === "helping";
  const offer = state?.righting;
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
        {state.fitted && <small>
          {tread[state.fitted.compound]} · {state.fitted.cold_percent}% cold · {state.fitted.bump_mm} mm bump travel
        </small>}
        <small>Rut depth · {Math.round(state.depth*100)}% {state.near && " · Patrol nearby"}</small>
        {idle && <div className="cockpit-segments">
          <button type="button" aria-pressed={state.psi === 35} onClick={() => send("road")}>
            {state.fitted ? `${35 * state.fitted.cold_percent / 100} PSI · Fitted` : "35 PSI · Road"}
          </button>
          <button type="button" aria-pressed={state.psi === 20} onClick={() => send("air_down")}>20 PSI · Trail</button>
        </div>}
        <small role="status">{guidance(state)}</small>
        {!idle && !helping && state.eta !== null && <small>
          {state.overturned ? `Recovery in ${state.eta}s · Returns to spawn if blocked`
            : state.eta > 0 ? `Fallback to spawn in ${state.eta}s` : "Waiting for a clear spawn"}
        </small>}
        <div className="cockpit-segments">
          {idle ? <button type="button" disabled={!state.can_call} onClick={() => send("call")}>Call tow</button>
            : <button type="button" onClick={() => send("cancel")}>{helping ? "Release winch" : "Cancel tow"}</button>}
          {(idle || state.phase === "waiting") && <button type="button"
            disabled={!state.near || state.hailed || (idle && !state.can_call)}
            onClick={() => send("hail")}>Yell for tow</button>}
        </div>
        {idle && offer && <div className="cockpit-segments">
          <button key={offer.ticket} type="button" disabled={busy} onClick={() => send("right", offer.ticket)}>
            Right vehicle · {Math.round(offer.meters)} m
          </button>
        </div>}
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
