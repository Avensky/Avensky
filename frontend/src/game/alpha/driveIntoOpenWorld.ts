import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useSocialStore } from "../../store/social/socialStore";
import { admitOpenWorld } from "../social/navigation";
import { garageAdmission } from "../social/garageAdmission";
import { installedSnapshot, preloadGarageDestination } from "./preloadGarageDestination";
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
  // Only the opt-in, private staging client with an unavailable Garage renderer
  // can use the overhead camera. Keep the same departure ticket and spawn.
  const view = useSocialStore.getState().view;
  const roadView = Boolean(cinematic && hero.vehicle === "brz" && view?.regional_world_id != null &&
    view.regional_world_id === view.main_world_id && import.meta.env?.VITE_PRIVATE_REGIONAL_SURFACE_SHA256 &&
    typeof location !== "undefined" && location.origin === "https://staging.avensky.com" &&
    new URLSearchParams(location.search).has("garage-safe") &&
    document.querySelector("[data-live-garage][data-garage-unavailable]"));
  const lease = cinematic ? garageAdmission(cinematic.signal) : undefined;
  let entered = false;
  try {
    const [world] = await Promise.all([
      admitOpenWorld(stillJoining, cinematic ? async world => {
        if (!roadView) return preloadGarageDestination(world, cinematic.signal);
        if (world.map !== "binational_practice" || world.id !== view?.regional_world_id)
          throw Error("The regional world changed. Return to the Garage.");
        await installedSnapshot(world, cinematic.signal);
      } : undefined, lease?.join),
      roadView ? undefined : cinematic?.outside,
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
    if (roadView) target.roadView = true;
    cinematic?.commit(target);
    entered = await deploySelectedHero({
      worldId: world.id, map: world.map, current: inDestination, ticket: lease?.ticket,
      // Reduced motion controls the garage handoff, not the player's driving view.
      driverView: true, onSpawnReady: onManualSpawn ? () => onManualSpawn(target) : undefined,
    }) === true;
  } finally {
    lease?.finish(entered);
  }
}
