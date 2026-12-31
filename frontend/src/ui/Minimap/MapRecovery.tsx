import { useEffect, useId, useRef, useState } from "react";
import { useHubStore } from "../../game/hub/hubStore";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { PlayerFlags } from "../../store/input/protocol/inputMasks";
import { useUIStore } from "../../store/menus/uiStore";
import { useMotionView } from "../../store/session/networkViews";
import { HUD_STALE_MS } from "../../store/telemetry/vehicleTelemetryStore";
import { useWorldStore } from "../../store/world/worldStore";
import { roadReturnSession, stoppedForReturn } from "./roadReturn";
import "./roadReturn.css";

export function MapRecovery() {
  const map = useWorldStore(s => s.map);
  const session = useMotionView(s => roadReturnSession(s, map));
  const driver = useMotionView(s => s.playerId);
  const onFoot = useHubStore(s => s.world === map?.combat_world_id && !!s.actors[driver]);
  if (!session || onFoot) return null;
  return <RecoveryButton key={session} session={session} />;
}

function RecoveryButton({ session }: { session: string }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const stopped = useMotionView(s => stoppedForReturn(s, performance.now(), HUD_STALE_MS));
  const pending = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    pending.current = false;
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      useInputStore.getState().setHeldPlayerFlag("touch-actions", PlayerFlags.RESET, false);
    }
  }, []);

  function active() {
    const ui = useUIStore.getState();
    const net = useMotionView.getState();
    const hub = useHubStore.getState();
    return !document.hidden && ui.overlay === "survey_map" && !ui.isModeLoading &&
      !(hub.world === net.room_id && hub.actors[net.playerId]) &&
      session === roadReturnSession(net, useWorldStore.getState().map);
  }

  async function recover(rejoin: boolean) {
    if (pending.current || !active()) return;
    const net = useMotionView.getState();
    if (!stoppedForReturn(net, performance.now(), HUD_STALE_MS)) {
      setMessage("Stop and wait for a fresh vehicle update.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setMessage(rejoin ? "Checking the road and nearby traffic…" : "Requesting a reset…");
    if (!rejoin) {
      // Same held bit and edge as R and LS. Rust owns the spawn and occupancy.
      useInputStore.getState().setHeldPlayerFlag("touch-actions", PlayerFlags.RESET, true);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        useInputStore.getState().setHeldPlayerFlag("touch-actions", PlayerFlags.RESET, false);
        pending.current = false;
        setBusy(false);
        if (active()) useUIStore.getState().closeOverlay();
      }, 100);
      return;
    }
    try {
      const result = await requestSocial("roadside", { world: net.room_id, command: "rejoin" });
      if (result.rejoined !== true) throw new Error("Unable to confirm recovery.");
      if (pending.current && active()) useUIStore.getState().closeOverlay();
    } catch (error) {
      if (pending.current) setMessage(error instanceof Error ? error.message : "Try again when connected.");
    } finally {
      if (pending.current) setBusy(false);
      pending.current = false;
    }
  }

  return <div className="map-recovery">
    <button type="button" aria-expanded={open} aria-controls={open ? panel : undefined}
      onClick={() => { setOpen(!open); if (!busy) setMessage(""); }}>Stuck?</button>
    {open && <div id={panel} className="map-recovery-actions" role="group" aria-label="Vehicle recovery" aria-busy={busy}>
      <strong>Vehicle recovery</strong>
      <p role="status">{!stopped && !busy ? "Stop the car before requesting recovery." : message ||
        "Rejoin at your last nearby stretch of pavement. Reset takes you back to the start of your drive."}</p>
      <button type="button" disabled={busy || !stopped} onClick={() => recover(true)}>Rejoin road</button>
      <button type="button" disabled={busy || !stopped} onClick={() => recover(false)}>Reset to start</button>
    </div>}
  </div>;
}
