import { useMotionView, type MotionState } from "../store/session/networkViews";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore, type MapSnapshot } from "../store/world/worldStore";

/** Admission capability, bound to the server room that delivered this map.
 * A chassis, local mount setting or remembered match loadout cannot grant it. */
export function combatAllowed(network: MotionState = useNetworkStore.getState(), map: MapSnapshot | null = useWorldStore.getState().map): boolean {
  const me = network.getMe();
  return Boolean(network.connected && me?.vehicle_id && map?.combat_allowed === true &&
    Number.isSafeInteger(map.combat_world_id) && map.combat_world_id === me.room_id &&
    (network.room_id === null || network.room_id === me.room_id));
}

export function useCombatAllowed(): boolean {
  const map = useWorldStore(state => state.map);
  return useMotionView(state => combatAllowed(state, map));
}

export function armedVehicleIds(network: MotionState, map: MapSnapshot | null): string[] {
  if (!combatAllowed(network, map)) return [];
  const room = network.getMe()?.room_id ?? network.room_id;
  return (network.snapshot?.entities ?? []).filter(entity => entity.room_id === room && entity.combat && entity.vehicle_id !== "tank")
    .map(entity => entity.id).sort();
}
