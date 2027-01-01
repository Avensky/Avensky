import workProfiles from "../../../../avenlab-server/src/assets/work-suspension.json" with { type: "json" };
import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import { platinumId, raptorCrewId, tacticalId, workshopMetadata, type StagingTestVehicle } from "../stagingTestVehicles.ts";

// The semi's rolling groups come from splitRoadWheels, not catalog nodes.
const packedSemi = "stage-semi-truck-white-trailer";
export const hasWorkHubs = (id: string) => id === "stage-tatra-815" || id === packedSemi || workFleet.includes(id);

// Match in body space. Authored names and array order disagree on some trucks.
// On old four-contact snapshots, all non-steering hubs use the rear group,
// including the dry van's tractor axle ahead of the model origin.
export function hubSampleIndex(
  samples: readonly { left: boolean; z: number }[],
  hub: { left: boolean; steers: boolean; center: readonly number[] },
  vehicle: StagingTestVehicle,
  modelScale: number,
) {
  const z = samples.length === 4 && !hub.steers && vehicle.motion === "ground" &&
    (vehicle.wheels.length > 4 || vehicle.id === packedSemi)
    ? vehicle.rearAxle : hub.center[2] * modelScale;
  let best = -1, nearest = Infinity;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].left !== hub.left) continue;
    const distance = Math.abs(samples[i].z - z);
    if (distance < nearest) { nearest = distance; best = i; }
  }
  return best;
}

// Keep the measured tire offsets, never accumulate a delta across frames.
export function workHubHeight(parked: number, localY: number, originY: number, radius: number, id = "") {
  const travel = localY + originY - radius;
  if (!Number.isFinite(travel)) return parked;
  // The SUV and armored transport retain their physical suspension. Limit only the visual liner travel.
  if (id === tacticalId) return parked + Math.max(-.06, Math.min(.06, travel));
  if (id === "review-valley-32") return parked + Math.max(-.03, Math.min(.03, travel));
  // The two EMS bodies have different clearance above the tire crowns.
  if (id === "review-vito-ambulance") return parked + Math.max(-.095, Math.min(.04, travel));
  if (id === "review-shvan-92") return parked + Math.max(-.095, Math.min(.02, travel));
  // The tractor uses the same extension strap and liner stop on both axles.
  if (id === "review-s730-2016") return parked + Math.max(-.095, Math.min(.05, travel));
  // Match the F-450 and crew Raptor's longer measured bump travel on the server.
  if (id === platinumId || id === raptorCrewId) return parked + Math.max(-.125, Math.min(.155, travel));
  // The Lightbody has its own compression stop and a 125 mm droop strap.
  if (workshopMetadata.has(id)) {
    const bump = Object.hasOwn(workProfiles, id) ? workProfiles[id as keyof typeof workProfiles].bumpMm / 1000 : .125;
    return parked + Math.max(-.125, Math.min(bump, travel));
  }
  if (Object.hasOwn(workProfiles, id)) {
    const { sagMm, bumpMm } = workProfiles[id as keyof typeof workProfiles];
    // At the softest setting the spring uses 1/0.8 of curb sag. A raised
    // perch adds 20 mm. The body-space compression stop stays fixed.
    return parked + Math.max(-(sagMm / .8 + 20) / 1000, Math.min(bumpMm / 1000, travel));
  }
  // Tatra and the packed semi retain their original 205 mm travel and 110 mm sag.
  return parked + Math.max(-0.110, Math.min(0.095, travel));
}
