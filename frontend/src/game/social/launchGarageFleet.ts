import { isElectraGlide } from "../../vehicles/electraFleet";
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
import { drivingModelUrl } from "../../vehicles/drivingModelUrl";
import { registeredFleetTransfer } from "../../assets/fleetTransfer";
import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import roadFleet from "../../../../avenlab-server/src/assets/regional-road-fleet.json" with { type: "json" };
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { regionalGarageWorld } from "./openWorld";
import { stagingRoadViewRequested } from "../preview/garageBudget";
import { preloadGarageDestination } from "../alpha/preloadGarageDestination";
import type { GarageDepartureTarget } from "../preview/garageDepartureTarget";
import { garageAdmission } from "./garageAdmission";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses";
import { emsTrialAllowed } from "../heroes/garageAccess";
import { availableGarageFleet } from "./stagingFleet";

export function enterStagingFleet(map: string) {
  useAlphaStore.getState().chooseMode("sandbox");
  useGameStore.setState({ camera: "DEFAULT" });
  useRenderSettingsStore.getState().startSandbox(map);
  useUIStore.getState().setScreen("sandbox");
}

// Only a server that supports normal home departures can accept this command.
// Never fall back to another room after a failed regional admission.
export function garageTrialWorld(view: SocialView | null | undefined, id?: string) {
  if(id === AMBULANCE_ID) return emsTrialAllowed(view) ? regionalGarageWorld(view) : undefined;
  const baja = id === "review-tacoma-baja";
  if (baja || isElectraGlide(id) || (id && roadFleet.includes(id)) || (id && (workFleet.includes(id) || id === "stage-supra-1998") && view?.regional_world_id != null)) {
    const main = regionalGarageWorld(view);
    if (!main) return;
    if (baja) {
      // The fallback model alone does not have the No. 27 rig.
      const truck = roadMetadata.get(id);
      if (!truck || !bajaDetail(truck)) return;
    }
    if (id === "review-civic-ek9-spoon") {
      // Keep the garage preview, but never launch a trial using the source as a fallback.
      const civic = roadMetadata.get(id);
      if (!civic || drivingModelUrl(civic) === civic.url) return;
    }
    if (id === "review-wrx-sti-sti") {
      // Both reviewed release pins must exist; a non-decoding browser may
      // render the original exact GLB, never the retired dirt donor.
      const wrx = roadMetadata.get(id);
      if (!wrx || !registeredFleetTransfer(wrx, wrx.url)) return;
    }
    return main;
  }
  // An assigned open world owns this garage. Never silently launch into a
  // different staging room when the chosen model has no regional spawn.
  if (view?.regional_world_id != null || (id && workshopMetadata.has(id))) return undefined;
  return view?.worlds?.find(item => item.staging_marina);
}

export async function launchGarageFleet(id: string, current: () => boolean, handoff?: {
  resume: boolean; signal: AbortSignal; commit: (target: GarageDepartureTarget) => void;
}) {
  const view = useSocialStore.getState().view;
  const world = garageTrialWorld(view, id);
  if (!view || !world || (handoff && !world.regional_garage_fleet)) throw new Error("This vehicle's launch area is unavailable.");
  const regional = world.regional_garage_fleet === true;
  if (regional && stagingRoadViewRequested())
    throw new Error("Reopen the 3D garage with WebGL enabled to drive this vehicle.");
  const timeout = regional ? 30_000 : undefined;
  if (!availableGarageFleet().some(craft => craft.id === id)) throw new Error("This model is unavailable in this release.");
  const generation = socialConnectionGeneration();
  const active = () => {
    const profile = useSocialStore.getState().view?.profile;
    return current() && generation === socialConnectionGeneration() && profile?.id === view.profile.id &&
      profile.active_character_id === view.profile.active_character_id;
  };
  if (!active()) return false;
  const pending = new AbortController();
  const signal = handoff?.signal ?? pending.signal;
  const admission = garageAdmission(signal, timeout);
  const checkRoom = () => {
    if (useNetworkStore.getState().room_id !== world.id || useWorldStore.getState().map?.map_id !== world.map ||
        garageTrialWorld(useSocialStore.getState().view, id)?.id !== world.id || stagingRoadViewRequested())
      throw Error("Your garage or world changed. Choose Drive Out again.");
  };
  let entered = false;
  try {
    // Reconfirm the seat even on a retry while the social view is catching up.
    // An existing permanent seat receives no ticket and cannot be released here.
    const joined = await admission.join(world.id);
    if (!active()) return false;
    if (joined.world_id !== world.id || joined.map !== world.map || Boolean(joined.staging_marina) === regional)
      throw new Error("The server did not confirm your launch area. Choose your vehicle again.");
    if (regional) {
      await preloadGarageDestination(world, signal, timeout);
      if (!active()) return false;
      checkRoom();
    }
    const launched = await requestSocial("staging_fleet_select", {
      world_id: world.id, vehicle: id,
      ...(regional ? { garage_start: handoff?.resume ? "continue" : "home", garage_departure: admission.ticket } : fleetBottleSelection(id)),
      ...((regional || id === "stage-supra-1998") && fleetSuspension(id)),
    }, timeout);
    if (!active()) return false;
    if (launched.world_id !== world.id || launched.vehicle !== id)
      throw new Error("The server did not confirm your selected vehicle.");
    if (regional) {
      checkRoom();
      if (typeof launched.garage_origin !== "string" ||
          !["family_garage", "logan_home", "imperial_beach", "logan_street", "retained", "last_location"].includes(launched.garage_origin))
        throw Error("The server did not confirm your garage departure. Try Drive Out again.");
      handoff?.commit({ worldId: world.id, map: world.map, vehicle: id, playerId: useNetworkStore.getState().playerId,
        ownerId: view.profile.id, careerId: view.profile.active_character_id, origin: launched.garage_origin,
        walking: launched.walking === true });
    }
    enterStagingFleet(world.map);
    entered = true;
    return true;
  } finally {
    admission.finish(entered);
    pending.abort();
  }
}
