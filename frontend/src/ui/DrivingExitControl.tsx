import { useRef } from "react";
import { GameButton } from "../components/GameButton";
import { ControlGlyph } from "../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { useMenuPressOwner } from "../components/menus/useMenuPressOwner";
import { canDrive } from "../controls/inputRouting";
import { hubMode, interactInHub } from "../game/hub/hubControls";
import { hubEnabled, useHubStore } from "../game/hub/hubStore";
import { hubTransitionLocked, useHubTransitionStore } from "../game/hub/hubTransitionStore";
import { useMotionView } from "../store/session/networkViews";
import { useSocialStore } from "../store/social/socialStore";
import { useWorldStore } from "../store/world/worldStore";

function exitIdentity() {
  const network = useMotionView.getState();
  const profile = useSocialStore.getState().view?.profile;
  return JSON.stringify([network.playerId, network.room_id, network.getMe()?.vehicle_id,
    profile?.active_character_id ?? profile?.id, useWorldStore.getState().map?.map_revision]);
}

/** Direct access to the existing guarded exit request, without an Actions toolbar. */
export function DrivingExitControl() {
  const pressOwner = useMenuPressOwner(".driving-exit-action");
  const pressedIdentity = useRef<string | null>(null);
  const device = useMenuInputDevice();
  const player = useMotionView(state => state.playerId);
  const room = useMotionView(state => state.room_id);
  const vehicle = useMotionView(state => state.getMe()?.vehicle_id);
  const connected = useMotionView(state => state.connected);
  // Subscribe to the threshold, not every change in speed.
  const stopped = useMotionView(state => {
    const speed = state.getMe()?.speed;
    return speed !== undefined && Number.isFinite(speed) && Math.abs(speed) <= .25;
  });
  const available = useHubStore(state => state.world !== null && state.world === room &&
    Boolean(vehicle && state.walkingVehicles.includes(vehicle)) && !state.actors[player]);
  const pending = useHubStore(state => state.pending !== null);
  const locked = useHubTransitionStore(() => hubTransitionLocked(player));
  if (!hubEnabled || !available) return null;
  const label = pending ? "Waiting…" : locked ? "Getting ready…" : stopped ? "Get out" : "Stop to get out";
  return <GameButton {...pressOwner} variant="custom" pressFeedback className="driving-exit-action chamfered-frame"
    disabled={!connected || !stopped || pending || locked} aria-label={label} aria-keyshortcuts="F"
    onPointerDownCapture={event => {
      pressOwner.onPointerDownCapture(event);
      pressedIdentity.current = event.button === 0 ? exitIdentity() : null;
    }} onPointerCancelCapture={event => {
      pressOwner.onPointerCancelCapture(event);
      pressedIdentity.current = null;
    }} onPress={event => {
      const original = pressedIdentity.current;
      pressedIdentity.current = null;
      if (event.type === "pointerup" && original !== exitIdentity()) return;
      if (hubMode() === "vehicle" && canDrive()) interactInHub();
    }}>
    {device !== "touch" && <ControlGlyph controller="Y" keyboard="F" />}{label}
  </GameButton>;
}
