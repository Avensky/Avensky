import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { GameButton } from "../../components/GameButton";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useHubStore } from "../hub/hubStore";
import { hubTransitionLocked, useHubTransitionStore } from "../hub/hubTransitionStore";
import { nearbyBus, passengerBus, riderView, stoppedBus } from "./busSeat";
import "./busBoarding.css";

export function BusBoarding() {
  const world = useSocialStore(s => {
    const view = s.view;
    return view?.worlds.find(w => w.id === view.current_world_id && w.id === view.regional_world_id &&
      w.map === "binational_practice" && w.regional_work_fleet)?.id;
  });
  const active = useUIStore(s => !s.isModeLoading && s.overlay === null && s.screen === "sandbox");
  const player = useMotionView(s => s.playerId);
  // A walker or taxi passenger still has a parked car in the physics snapshot.
  // Leave F / A with the active interaction until the driver is back in it.
  const away = useHubStore(s => s.world === world && !!s.actors[player]);
  const transferring = useHubTransitionStore(() => hubTransitionLocked(player));
  const seat = useMotionView(useShallow(riderView));
  const stopped = useMotionView(s => {
    const bus = passengerBus(s);
    return !!bus && stoppedBus(bus);
  });
  const driver = useMotionView(s => {
    if (!s.connected || world == null || s.room_id !== world) return;
    if (seat) return seat.driver;
    if (!away && !transferring) return nearbyBus(s, world);
  });
  if (!driver || world == null || !active) return null;
  return <BusActions key={world + "/" + driver} world={world} driver={driver}
    standing={seat?.standing} stopped={stopped}/>;
}

type Pose = "seated" | "standing" | "leave";
function BusActions({ world, driver, standing, stopped }: {
  world: number; driver: string; standing?: boolean; stopped: boolean;
}) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const riding = standing !== undefined;
  async function change(pose: Pose) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    useInputStore.getState().releaseControls();
    try {
      await requestSocial("staging_bus_ride", { world_id: world, driver, pose });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <aside className="bus-boarding" aria-label="City Bus" data-driving-controls
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <span role="status">{riding ? standing ? "Standing in aisle" : "Seated" : "Leave your vehicle parked"}</span>
    <div>
      <GameButton data-bus-action="pose" variant="custom" pressFeedback className="ww-button chamfered-frame"
          disabled={busy} onPress={() => void change(standing === false ? "standing" : "seated")}>
        {riding ? standing ? "Sit down" : "Stand up" : "Board City Bus"}
      </GameButton>
      {riding && <GameButton data-bus-action="leave" variant="custom" pressFeedback className="ww-button chamfered-frame"
          disabled={busy || !stopped} onPress={() => { if (stopped) void change("leave"); }}>
        {stopped ? "Return to vehicle" : "Wait for stop"}
      </GameButton>}
    </div>
    {error && <span role="alert">{error}</span>}
  </aside>;
}
