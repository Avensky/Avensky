import { useCallback, useEffect, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { compactHydraulics, hydraulicModes, supportsHydraulics, suspensionSettings, type HydraulicMode } from "../../net/suspensionKits";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";

type Command = HydraulicMode | "status" | "hop";
type Fit = { mode: HydraulicMode; cooldown: number };

async function request(world: number, vehicle: string, command: Command): Promise<Fit | null> {
  const { mode, cooldown } = await requestSocial("hydraulics", { world, vehicle, command });
  if (mode === null) return null;
  const selected = hydraulicModes.find(id => id === mode);
  if (!selected || typeof cooldown !== "number" || !Number.isFinite(cooldown) || cooldown < 0 || cooldown > 2)
    throw new Error("Could not confirm the hydraulic setting.");
  return { mode: selected, cooldown };
}

function Switches({ world, vehicle }: { world: number; vehicle: string }) {
  const [fit, setFit] = useState<Fit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const stopped = useVehicleTelemetryStore(({ data }) =>
    data.signal === "live" && data.speedKph !== null && data.speedKph <= 1.8);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const speed = usePreferencesStore(s => s.speedUnit === "mph" ? "10 MPH" : "16 km/h");
  const send = useCallback(async (command: Command) => {
    // Guard the same event turn too, before React can disable the switches.
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      setFit(await request(world, vehicle, command));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check hydraulics before trying again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [world, vehicle]);

  useEffect(() => {
    // The live car may have been retained on another device. Read its state
    // once on entry. Never replay the garage choice or a one-shot command.
    let active = true;
    queueMicrotask(() => { if (active) void send("status"); });
    return () => { active = false; };
  }, [send]);
  useEffect(() => {
    if (!fit?.cooldown) return;
    const timer = window.setTimeout(() => setFit(current =>
      current === fit ? { ...fit, cooldown: 0 } : current), fit.cooldown * 1000);
    return () => window.clearTimeout(timer);
  }, [fit]);

  if (!fit && !error) return null;
  const compact = compactHydraulics(vehicle);
  const locked = busy || !stopped || !!error;
  const modeButton = (id: HydraulicMode) =>
    <button type="button" key={id} aria-pressed={fit?.mode === id} disabled={locked}
      onClick={() => { if (fit?.mode !== id) void send(id); }}>{suspensionSettings[id].label}</button>;
  return <fieldset className="transmission-mode" aria-busy={busy}>
    <legend>Hydraulics</legend>
    {fit && <>
      <div className="cockpit-segments">{modeButton("front")}{modeButton("level")}{modeButton("rear")}</div>
      <div className="cockpit-segments">
        {modeButton("left")}
        {!compact && <button type="button" disabled={locked || reduced || fit.mode !== "level" || fit.cooldown > 0}
          onKeyDown={event => { if (event.repeat) event.preventDefault(); }}
          onClick={() => void send("hop")}>Front hop</button>}
        {modeButton("right")}
      </div>
    </>}
    <small role="status">{busy ? "Checking hydraulics…" : error ||
      (!stopped ? `Level by ${speed}. Stop to resume the selected pose.`
        : compact ? "Choose an axle or side to lift. Level returns to driving height."
        : reduced ? "Front hop is off with reduced motion."
        : fit?.cooldown ? "Let the suspension settle before another hop."
        : fit?.mode === "level" ? "Hop with all four tires on the ground."
        : "Select Level to hop the front axle.")}</small>
    {error && <button type="button" onClick={() => void send("status")}>Refresh</button>}
  </fieldset>;
}

export function HydraulicControls() {
  const world = useNetworkStore(s => s.connected ? s.room_id : null);
  const player = useNetworkStore(s => s.playerId);
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId.toLowerCase());
  if (world === null || !player || !supportsHydraulics(vehicle)) return null;
  return <Switches key={`${world}/${player}/${vehicle}`} world={world} vehicle={vehicle} />;
}
