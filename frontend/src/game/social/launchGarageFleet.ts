import { fleetSuspension } from "../../net/rideSetup";
import { fleetBottleSelection } from "../heroes/cabinLayout";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import { useSocialStore, type SocialView } from "../../store/social/socialStore";
import { roadMetadata, workshopMetadata } from "../../vehicles/stagingTestVehicles";
import { bajaDetail } from "../../vehicles/tacomaBaja";
import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import { currentOpenWorld } from "./openWorld";
import { stagingRoadViewRequested } from "../preview/garageBudget";
import { installedSnapshot } from "../alpha/preloadGarageDestination";
import { garageAdmission } from "./garageAdmission";
import { availableGarageFleet } from "./stagingFleet";

export function enterStagingFleet(map: string) {
  useAlphaStore.getState().chooseMode("sandbox");
  useGameStore.setState({ camera: "DEFAULT" });
  useRenderSettingsStore.getState().startSandbox(map);
  useUIStore.getState().setScreen("sandbox");
}

// Only a server-advertised installation can start stock vehicles on Palm.
// Never fall back to another room after a failed regional admission.
export function garageTrialWorld(view: SocialView | null | undefined, id?: string) {
  const baja = id === "review-tacoma-baja";
  if (baja || (id && workFleet.includes(id) && view?.regional_world_id != null)) {
    if (view?.regional_world_id == null) return;
    const main = currentOpenWorld(view);
    if (!main?.regional_work_fleet || main.id !== view.main_world_id) return;
    if (baja) {
      // Older servers only admit the work fleet. The normalized
      // fallback alone cannot stand in for the No. 27 suspension trial.
      const truck = roadMetadata.get(id);
      if (!main.regional_baja_trial || !truck || !bajaDetail(truck)) return;
    }
    return main;
  }
  if (id && workshopMetadata.has(id)) return undefined;
  return view?.worlds?.find(item => item.staging_marina);
}

export async function launchGarageFleet(id: string, current: () => boolean) {
  const view = useSocialStore.getState().view;
  const world = garageTrialWorld(view, id);
  if (!view || !world) throw new Error("This vehicle's launch area is unavailable.");
  const regional = Boolean(world.regional_work_fleet);
  if (regional && stagingRoadViewRequested())
    throw new Error("Reopen the 3D garage with WebGL enabled to drive on Palm Avenue.");
  const timeout = regional ? 30_000 : undefined;
  if (!availableGarageFleet().some(craft => craft.id === id)) throw new Error("This model is unavailable in this release.");
  const generation = socialConnectionGeneration();
  const active = () => {
    const profile = useSocialStore.getState().view?.profile;
    return current() && generation === socialConnectionGeneration() && profile?.id === view.profile.id &&
      profile.active_character_id === view.profile.active_character_id;
  };
  if (!active()) return;
  const admission = garageAdmission(undefined, timeout);
  let entered = false;
  try {
    // Reconfirm the seat even on a retry while the social view is catching up.
    // An existing permanent seat receives no ticket and cannot be released here.
    const joined = await admission.join(world.id);
    if (!active()) return;
    if (joined.world_id !== world.id || joined.map !== world.map || Boolean(joined.staging_marina) === regional)
      throw new Error("The server did not confirm your launch area. Choose your vehicle again.");
    if (regional) {
      await installedSnapshot(world, new AbortController().signal, timeout);
      if (!active()) return;
    }
    const launched = await requestSocial("staging_fleet_select", {
      world_id: world.id, vehicle: id,
      ...(regional ? { garage_departure: admission.ticket } : { ...fleetBottleSelection(id), ...fleetSuspension(id) }),
    });
    if (!active()) return;
    if (launched.world_id !== world.id || launched.vehicle !== id)
      throw new Error("The server did not confirm your selected vehicle.");
    enterStagingFleet(world.map);
    entered = true;
  } finally {
    admission.finish(entered);
  }
}
