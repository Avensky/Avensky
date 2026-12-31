import { useNetworkStore } from "../../store/session/networkStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useHubStore } from "../../game/hub/hubStore";
import { useCombatStore } from "../../combat/combatStore";

// A saved camera angle is optional. Only the local seated player can claim
// the secondary scene views, including on cars with factory mirror angles.
export function isLocalDriverView(player: string) {
  const game = useGameStore.getState();
  if (game.camera !== "FIRST_PERSON" || game.editor) return false;
  const network = useNetworkStore.getState(), ui = useUIStore.getState();
  return network.playerId === player && network.connected &&
    ui.screen === "sandbox" && ui.overlay !== "vehicle_select" &&
    !useCombatStore.getState().scope && !useHubStore.getState().actors[player];
}
