import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useSocialStore } from "../../store/social/socialStore";
import { admitOpenWorld } from "../social/navigation";
import { garageAdmission } from "../social/garageAdmission";
import { privateRegionalStaging, stagingRoadViewRequested } from "../preview/garageBudget";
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
  const view = useSocialStore.getState().view;
  const regional = privateRegionalStaging() && view?.regional_world_id != null &&
    view.regional_world_id === view.main_world_id;
  const roadView = cinematic && stagingRoadViewRequested();
  // An omitted renderer can never finish the 3D boarding animation.
  if (roadView && (!regional || hero.vehicle !== "brz"))
    throw Error("Choose the BRZ in the regional main world or reopen the regular Garage.");
  // The cold regional collision load precedes both the join reply and map snapshot.
  const admissionMs = regional ? 30_000 : undefined;
  const lease = cinematic ? garageAdmission(cinematic.signal, admissionMs) : undefined;
  let entered = false;
  try {
    const [world] = await Promise.all([
      admitOpenWorld(stillJoining, cinematic ? async world => {
        if (!roadView) return preloadGarageDestination(world, cinematic.signal, admissionMs);
        if (world.map !== "binational_practice" || world.id !== view?.regional_world_id)
          throw Error("The regional world changed. Return to the Garage.");
        await installedSnapshot(world, cinematic.signal, admissionMs);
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
