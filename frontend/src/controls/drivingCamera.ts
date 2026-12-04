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
  // Changing the view does not change who owns the held driving controls.
  useGameStore.getState().cycleCamera();
  return true;
}

export function drivingCameraLabel(view: string): string {
  if (view === "FIRST_PERSON") return "Driver";
  if (view === "BIRDS_EYE") return "Overhead";
  return "Chase";
}
