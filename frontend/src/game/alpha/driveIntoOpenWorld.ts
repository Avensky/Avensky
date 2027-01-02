import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useWorldCatalog } from "../../store/selection/worldCatalog";
import { useWorldStore } from "../../store/world/worldStore";
import { useSelectionStore } from "../../store/selection/selectionStore";
import { useSocialStore } from "../../store/social/socialStore";
import { admitOpenWorld } from "../social/navigation";
import { physicalGarage } from "../social/openWorld";
import { withGarageAdmission, type GarageHandoff } from "../social/garageAdmission";
import { privateRegionalStaging, stagingRoadViewRequested } from "../preview/garageBudget";
import { installedSnapshot, preloadGarageDestination } from "./preloadGarageDestination";
import { deploySelectedHero } from "./sessionActions";

/** Only the server may place the player. A frozen menu frame covers admission. */
export async function driveIntoOpenWorld(heroId: string, stillJoining: () => boolean, handoff?: GarageHandoff) {
  const hero = HEROES.find(item => item.id === heroId);
  if (!hero) throw Error("Choose an available garage vehicle.");
  const view = useSocialStore.getState().view;
  const player = view?.profile;
  const physical = physicalGarage(view);
  const regional = (Boolean(physical) || privateRegionalStaging()) && view?.regional_world_id != null &&
    view.regional_world_id === view.main_world_id;
  const roadView = handoff && stagingRoadViewRequested();
  // The overhead client supports only the installed BRZ.
  if (roadView && (!regional || hero.vehicle !== "brz"))
    throw Error("Choose the BRZ in the regional main world or reopen the regular Garage.");
  return withGarageAdmission(stillJoining, player, regional, handoff, async session => {
    const { current, lease, signal, timeout: admissionMs } = session;
    const world = await admitOpenWorld(current, handoff ? async world => {
      if (!roadView) return preloadGarageDestination(world, signal, admissionMs);
      if (world.map !== "binational_practice" || world.id !== view?.regional_world_id)
        throw Error("The regional world changed. Return to the Garage.");
      await installedSnapshot(world, signal, admissionMs);
    } : undefined, lease?.join, admissionMs);
    if (!world) return false;
    if (regional && handoff && !roadView && stagingRoadViewRequested())
      throw Error("The 3D garage stopped. Choose Enter World again for the overhead view.");
    const inDestination = () => {
      if (!current()) return false;
      if (handoff && !session.inRoom(world))
        throw Error("Your Harbor session changed. Try Enter World again.");
      return true;
    };
    if (!inDestination()) return false;
    const mapIndex = useWorldCatalog.getState().maps.findIndex(map => map.id === world.map);
    if (mapIndex < 0) throw Error("The Harbor map is unavailable in this client.");
    useAlphaStore.getState().chooseMode("sandbox");
    useSelectionStore.setState({ mapIndex });
    useAlphaStore.getState().chooseHero(heroId);
    const target = session.target(world, hero.vehicle);
    if (roadView) target.roadView = true;
    handoff?.commit(target);
    return await deploySelectedHero({
      signal, worldId: world.id, map: world.map, current: inDestination, ticket: lease?.ticket, timeoutMs: admissionMs,
      // Reduced motion controls the garage handoff, not the player's driving view.
      driverView: !physical,
      resume: handoff?.resume,
      homeStart: regional && world.id === view?.regional_world_id && world.map === "binational_practice",
      onSpawnReady: (origin, walking) => {
        // Only a matching server acknowledgement can identify the actual start.
        const confirmed = origin ? { ...target, origin, ...(walking && { walking }) } : target;
        if (origin) handoff?.commit(confirmed);
        if (origin && !roadView && !stagingRoadViewRequested()) {
          const map = useWorldStore.getState().map;
          if (map?.combat_world_id === world.id) {
            void import("../modes/preloadWorldApproach").then(runtime => {
              if (useWorldStore.getState().map === map) runtime.preloadDepartureHome(map, origin);
            }).catch(() => { /* Optional art can retry in the world renderer. */ });
          }
        }
      },
    }) === true;
  }, !!handoff);
}
