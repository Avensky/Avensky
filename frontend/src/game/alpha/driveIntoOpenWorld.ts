import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useSocialStore } from "../../store/social/socialStore";
import { admitOpenWorld } from "../social/navigation";
import { physicalGarage } from "../social/openWorld";
import { garageAdmission } from "../social/garageAdmission";
import { socialConnectionGeneration } from "../../net/socialClient";
import { privateRegionalStaging, stagingRoadViewRequested } from "../preview/garageBudget";
import { installedSnapshot, preloadGarageDestination } from "./preloadGarageDestination";
import { deploySelectedHero } from "./sessionActions";
import type { GarageDepartureTarget } from "../preview/garageDepartureTarget";

/** Keep the garage visible until the Harbor confirms the car the player just drove through the door. */
type GarageCinematic = { resume?: boolean; signal: AbortSignal; outside: Promise<void>; commit: (target: GarageDepartureTarget) => void };
export async function driveIntoOpenWorld(heroId: string, stillJoining: () => boolean, cinematic?: GarageCinematic, onManualSpawn?: (target: GarageDepartureTarget) => void) {
  const hero = HEROES.find(item => item.id === heroId);
  if (!hero) throw Error("Choose an available garage vehicle.");
  const player = useSocialStore.getState().view?.profile;
  const generation = socialConnectionGeneration();
  const current = () => {
    const profile = useSocialStore.getState().view?.profile;
    return stillJoining() && generation === socialConnectionGeneration() && !!player && player.id === profile?.id &&
      player.active_character_id === profile.active_character_id;
  };
  const view = useSocialStore.getState().view;
  const physical = physicalGarage(view);
  const regional = (Boolean(physical) || privateRegionalStaging()) && view?.regional_world_id != null &&
    view.regional_world_id === view.main_world_id;
  const roadView = cinematic && stagingRoadViewRequested();
  // An omitted renderer can never finish the 3D boarding animation.
  if (roadView && (!regional || hero.vehicle !== "brz"))
    throw Error("Choose the BRZ in the regional main world or reopen the regular Garage.");
  // The cold regional collision load precedes both the join reply and map snapshot.
  const admissionMs = regional ? 30_000 : undefined;
  // Manual shutter crossings must use the same scoped regional admission as
  // cinematic Drive Out. Never send a spawn while a previous map is installed.
  const manualAbort = regional && !cinematic && onManualSpawn ? new AbortController() : undefined;
  const signal = cinematic?.signal ?? manualAbort?.signal;
  const lease = signal ? garageAdmission(signal, admissionMs) : undefined;
  // The WebGL canvas can disappear while the actor is boarding. A failed
  // garage publishes garage-ready too, so never leave its ticket waiting on
  // an apron callback that was unmounted. Retry uses the verified road view.
  const lostMessage = "The 3D garage stopped. Choose Enter World again for the overhead view.";
  let removeWatch: (() => void) | undefined;
  let outside = roadView || physical ? undefined : cinematic?.outside;
  if (regional && outside && typeof window !== "undefined") {
    const lost = new Promise<never>((_, reject) => {
      const check = () => { if (stagingRoadViewRequested()) reject(Error(lostMessage)); };
      window.addEventListener("avensky:garage-ready", check);
      removeWatch = () => window.removeEventListener("avensky:garage-ready", check);
    });
    outside = Promise.race([outside, lost]);
  }
  let entered = false;
  try {
    const [world] = await Promise.all([
      admitOpenWorld(current, signal ? async world => {
        if (!roadView) return preloadGarageDestination(world, signal, admissionMs);
        if (world.map !== "binational_practice" || world.id !== view?.regional_world_id)
          throw Error("The regional world changed. Return to the Garage.");
        await installedSnapshot(world, signal, admissionMs);
      } : undefined, lease?.join, admissionMs),
      outside,
    ]);
    if (!world) return false;
    if (regional && !physical && cinematic && !roadView && stagingRoadViewRequested()) throw Error(lostMessage);
    const inDestination = () => {
      if (!current()) return false;
      if (signal && (useNetworkStore.getState().room_id !== world.id || useWorldStore.getState().map?.map_id !== world.map))
        throw Error("Your Harbor session changed. Try Enter World again.");
      return true;
    };
    if (!inDestination()) return false;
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
      worldId: world.id, map: world.map, current: inDestination, ticket: lease?.ticket, timeoutMs: admissionMs,
      // Reduced motion controls the garage handoff, not the player's driving view.
      driverView: !physical,
      resume: cinematic?.resume,
      homeStart: regional && world.id === view?.regional_world_id && world.map === "binational_practice",
      onSpawnReady: (origin, walking) => {
        // Only a matching server acknowledgement can identify the actual start.
        const confirmed = origin ? { ...target, origin, ...(walking && { walking }) } : target;
        if (origin) cinematic?.commit(confirmed);
        if (origin && !roadView && !stagingRoadViewRequested()) {
          const map = useWorldStore.getState().map;
          if (map?.combat_world_id === world.id) {
            void import("../modes/preloadWorldApproach").then(runtime => {
              if (useWorldStore.getState().map === map) runtime.preloadDepartureHome(map, origin);
            }).catch(() => { /* Optional art can retry in the world renderer. */ });
          }
        }
        onManualSpawn?.(confirmed);
      },
    }) === true;
    return entered;
  } finally {
    removeWatch?.();
    lease?.finish(entered);
    manualAbort?.abort();
  }
}
