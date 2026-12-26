import { fleetSuspension } from "../../net/rideSetup";
import { fleetBottleSelection } from "../heroes/cabinLayout";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useAlphaStore } from "../../store/alpha/alphaStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import { useSocialStore } from "../../store/social/socialStore";
import { garageAdmission } from "./garageAdmission";
import { availableFleet } from "./stagingFleet";

export function enterStagingFleet(map: string) {
  useAlphaStore.getState().chooseMode("sandbox");
  useGameStore.setState({ camera: "DEFAULT" });
  useRenderSettingsStore.getState().startSandbox(map);
  useUIStore.getState().setScreen("sandbox");
}

/** A garage trial is a marina session. Career favorites and match picks belong to the road roster. */
export async function launchGarageFleet(id: string, current: () => boolean) {
  const view = useSocialStore.getState().view;
  const world = view?.worlds.find(item => item.staging_marina);
  if (!view || !world) throw new Error("Harbor Flight & Marina is unavailable for this profile.");
  if (!availableFleet().some(craft => craft.id === id)) throw new Error("This model is unavailable in this release.");
  const generation = socialConnectionGeneration();
  const active = () => {
    const profile = useSocialStore.getState().view?.profile;
    return current() && generation === socialConnectionGeneration() && profile?.id === view.profile.id &&
      profile.active_character_id === view.profile.active_character_id;
  };
  if (!active()) return;
  const admission = garageAdmission();
  let entered = false;
  try {
    // Reconfirm the seat even on a retry while the social view is catching up.
    // An existing permanent seat receives no ticket and cannot be released here.
    const joined = await admission.join(world.id);
    if (!active()) return;
    if (joined.world_id !== world.id || joined.map !== world.map || !joined.staging_marina)
      throw new Error("The server did not confirm the marina. Choose your vehicle again.");
    const launched = await requestSocial("staging_fleet_select", {
      world_id: world.id, vehicle: id,
      ...fleetBottleSelection(id), ...fleetSuspension(id),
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
