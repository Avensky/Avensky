import { ENGINE_PROFILES, vehicleAudioProfile } from "./audioProfiles.ts";
import { streetPickup, type StreetParts } from "../vehicles/cosmetics/streetParts.ts";

// This describes the local sound only. It never writes upgrades into the
// server's stock work-vehicle tune or changes the other player's engine.
const twin = { profile: ENGINE_PROFILES.v8, engineSetup: { kit: "twin" as const, stages: { turbo: 1 } } };
export function pickupVoice(id: string, parts: Pick<StreetParts, "turbos">) {
  return streetPickup(id) && parts.turbos ? twin :
    { profile: vehicleAudioProfile(id), engineSetup: undefined };
}
