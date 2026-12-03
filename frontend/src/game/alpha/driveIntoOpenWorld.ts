import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useSocialStore } from "../../store/social/socialStore";
import { admitOpenWorld } from "../social/navigation";
import { garageAdmission } from "../social/garageAdmission";
import { preloadGarageDestination } from "./preloadGarageDestination";
import { deploySelectedHero } from "./sessionActions";
import type { GarageDepartureTarget } from "../preview/garageDepartureTarget";

/** Keep the garage visible until the Harbor confirms the car the player just drove through the door. */
type GarageCinematic = { signal: AbortSignal; outside: Promise<void>; commit: (target: GarageDepartureTarget) => void };
export async function driveIntoOpenWorld(heroId: string, stillJoining: () => boolean, cinematic?: GarageCinematic, onManualSpawn?: (target: GarageDepartureTarget) => void) {
  const hero = HEROES.find(item => item.id === heroId);
  if (!hero) throw Error("Choose an available garage vehicle.");
  const player = useSocialStore.getState().view?.profile;
  const current = () => {
    const profile = useSocialStore.getState().view?.profile;
    return stillJoining() && !!player && player.id === profile?.id &&
      player.active_character_id === profile.active_character_id;
  };
  const lease = cinematic ? garageAdmission(cinematic.signal) : undefined;
  let entered = false;
  try {
    const [world] = await Promise.all([
      admitOpenWorld(stillJoining, cinematic ? world => preloadGarageDestination(world, cinematic.signal) : undefined, lease?.join),
      cinematic?.outside,
    ]);
    if (!world) return;
    const inDestination = () => {
      if (!current()) return false;
      if (cinematic && (useNetworkStore.getState().room_id !== world.id || useWorldStore.getState().map?.map_id !== world.map))
        throw Error("Your Harbor session changed. Try Enter World again.");
      return true;
    };
    if (!inDestination()) return;
    const mapIndex = useWorldCatalog.getState().maps.findIndex(map => map.id === world.map);
    if (mapIndex < 0) throw Error("The Harbor map is unavailable in this client.");
    useAlphaStore.getState().chooseMode("sandbox");
    useSelectionStore.setState({ mapIndex });
    useAlphaStore.getState().chooseHero(heroId);
    const target: GarageDepartureTarget = {
      worldId: world.id, map: world.map, playerId: useNetworkStore.getState().playerId ?? "", vehicle: hero.vehicle,
      ownerId: player!.id, careerId: player!.active_character_id,
    };
    cinematic?.commit(target);
    const reduced = usePreferencesStore.getState().reducedMotion ||
      (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    entered = await deploySelectedHero({
      worldId: world.id, map: world.map, current: inDestination, ticket: lease?.ticket,
      driverView: !!cinematic && !reduced, onSpawnReady: onManualSpawn ? () => onManualSpawn(target) : undefined,
    }) === true;
  } finally {
    lease?.finish(entered);
  }
}
