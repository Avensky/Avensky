import workProfiles from "../../../../avenlab-server/src/assets/work-suspension.json" with { type: "json" };
import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import { platinumId, raptorCrewId, workshopMetadata, type StagingTestVehicle } from "../stagingTestVehicles.ts";

// These rigs have authored wheel groups. The trailer's wheels are not split,
// and the recovery prototypes have no registered chassis.
export const hasWorkHubs = (id: string) => id === "stage-tatra-815" || workFleet.includes(id);

// Match in body space. Authored names and array order disagree on some trucks.
// On old four-contact snapshots, all non-steering hubs use the rear group,
// including the dry van's tractor axle ahead of the model origin.
export function hubSampleIndex(
  samples: readonly { left: boolean; z: number }[],
  hub: { left: boolean; steers: boolean; center: readonly number[] },
  vehicle: StagingTestVehicle,
  modelScale: number,
) {
  const z = samples.length === 4 && !hub.steers && vehicle.motion === "ground" && vehicle.wheels.length > 4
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
  // Match the F-450 and crew Raptor's longer measured bump travel on the server.
  if (id === platinumId || id === raptorCrewId) return parked + Math.max(-.125, Math.min(.155, travel));
  // The workshop pickups have 125 mm of droop. Stop short of the inner
  // front arch, measured 129 mm above the parked tread.
  if (workshopMetadata.has(id)) return parked + Math.max(-.125, Math.min(.125, travel));
  if (Object.hasOwn(workProfiles, id)) {
    const { sagMm, bumpMm } = workProfiles[id as keyof typeof workProfiles];
    // At the softest setting the spring uses 1/0.8 of curb sag. A raised
    // perch adds 20 mm. The body-space compression stop stays fixed.
    return parked + Math.max(-(sagMm / .8 + 20) / 1000, Math.min(bumpMm / 1000, travel));
  }
  // Tatra retains its original 205 mm travel and 110 mm sag.
  return parked + Math.max(-0.110, Math.min(0.095, travel));
}
