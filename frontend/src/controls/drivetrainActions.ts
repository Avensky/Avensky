import { useNetworkStore } from "../store/session/networkStore";
import { useVehicleConfigStore } from "../store/session/vehicleConfigStore";
import { useInputStore } from "../store/input/inputStore";
import { unpackCockpit } from "../store/input/protocol/cockpitMasks";
import { VEHICLE_ASSETS, vehicleAssetDefinition } from "../vehicles/assetCatalog";
import { canonicalVehicleId } from "../vehicles/vehicleIdentity";
import { vehicleSystems } from "../vehicles/vehicleSystems";

export function supportsManualTransmission(vehicleId?: string | null) {
  const id = canonicalVehicleId(vehicleId);
  return Object.hasOwn(VEHICLE_ASSETS, id) && vehicleAssetDefinition(id).group === "land" &&
    vehicleSystems(id) === "road";
}

function transmission() {
  const network = useNetworkStore.getState();
  const me = network.getMe();
  const config = useVehicleConfigStore.getState().byPlayer[network.playerId];
  const age = performance.now() - (network.snapshot?.received_at_ms ?? -Infinity);
  if (!network.connected || !me || !config || config.cockpitVersion < 4 ||
      !(age >= 0 && age <= 500) || me.health?.defeated) return;

  const input = useInputStore.getState();
  const confirmed = unpackCockpit(me.cockpit_mask);
  const request = input.input.cockpit_mask;
  const requested = unpackCockpit(request ?? me.cockpit_mask);
  // An acknowledged rejection restores the actual selector. A pending cable
  // or lights packet alone must not turn automatic sixth back into first.
  const pending = request !== undefined && requested.revision !== confirmed.revision;
  const current = pending ? requested : confirmed;
  const automatic = current.automatic;
  const count = config.forwardGears;
  let gear = current.gear;
  if (automatic && gear >= 1 && gear <= 6 &&
      !(pending && ((request >>> 24) & 15) === 11)) {
    if (me.gear === -1) gear = 7;
    else if (Number.isInteger(me.gear) && me.gear >= 1) gear = Math.min(count, me.gear);
  }
  return { input, automatic, gear, count, vehicleId: me.vehicle_id };
}

// This changes the live selector, independent of the user's H/PRND layout.
// Command 2 holds a manual gear or releases it back to automatic operation.
export function setTransmissionMode(mode: "manual" | "automatic"): boolean {
  const state = transmission();
  if (!state || state.gear > 7 || !supportsManualTransmission(state.vehicleId)) return false;
  const automatic = mode === "automatic";
  if (automatic !== state.automatic) {
    state.input.setCockpit({ automatic, gear: state.gear }, 2);
  }
  return true;
}

export function selectDriveGear(gear: number, driveLayout = false) {
  const state = transmission();
  if (!state || !Number.isInteger(gear) || gear < 0 || gear > 8 ||
      (gear > state.count && gear < 7) || (!state.automatic && gear === 8)) return;
  requestGear(state, gear, driveLayout);
}

function requestGear(state: NonNullable<ReturnType<typeof transmission>>, gear: number, driveLayout = false) {
  // Automatic forward taps are temporary overrides. Manual shifts stay in
  // the chosen ratio until a new selection or the return to automatic.
  const override = state.automatic && !driveLayout && gear > 0 && gear < 7;
  state.input.setCockpit({ automatic: state.automatic, gear }, override ? 11 : 2);
}

export function stepManualGear(direction: 1 | -1): boolean {
  const state = transmission();
  if (!state || state.gear > 7 || (state.automatic && state.gear === 7)) return false;
  // Manual sequential order is R, N, 1..n. The wire encodes reverse as 7.
  const selected = state.gear === 7 ? -1 : state.gear;
  const next = Math.max(state.automatic ? 0 : -1, Math.min(state.count, selected + direction));
  if (next !== selected) requestGear(state, next === -1 ? 7 : next);
  return true;
}
