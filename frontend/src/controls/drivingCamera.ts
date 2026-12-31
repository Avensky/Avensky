import { closeBrzFocus } from "../vehicles/cockpit/brzFocus";
import { hubMode } from "../game/hub/hubControls";
import { useCombatStore } from "../combat/combatStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useNetworkStore } from "../store/session/networkStore";
import { canDrive } from "./inputRouting";
import { canControlRecoveryCamera, hasRecoveryCamera, recenterRecoveryCamera } from "../components/camera/recoveryCamera";

/** One live-driving action for keys, gamepad and the visible camera control. */
export function canCycleDrivingCamera(): boolean {
  if (hasRecoveryCamera()) return canControlRecoveryCamera();
  const connection = useNetworkStore.getState();
  return canDrive() && connection.connected && Boolean(connection.getMe()) &&
    hubMode() !== "foot" && !useCombatStore.getState().scope;
}

export function cycleDrivingCamera(): boolean {
  if (hasRecoveryCamera()) return recenterRecoveryCamera();
  if (!canCycleDrivingCamera()) return false;
  if (closeBrzFocus()) return true;
  // Changing the view does not change who owns the held driving controls.
  useGameStore.getState().cycleCamera();
  return true;
}

export function drivingCameraLabel(view: string): string {
  if (view === "FIRST_PERSON") return "Driver";
  if (view === "BIRDS_EYE") return "Overhead";
  return "Chase";
}


/** Activate the same visible, enabled recovery action used by a touch player. */
export function activateWaterReturn(): boolean {
  if (!canControlRecoveryCamera()) return false;
  const button = document.querySelector<HTMLButtonElement>('button[data-water-return]:enabled');
  if (!button) return false;
  button.click();
  return true;
}

// Share the visible HUD action, pending state and moving-bus exit lock.
export function activateBusAction(action: "pose" | "leave") {
  const button = document.querySelector<HTMLElement>(`[data-bus-action="${action}"]`);
  if (!button) return false;
  if (button.getAttribute("aria-disabled") !== "true") button.click();
  return true;
}
