import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import { platinumId, raptorCrewId, workshopMetadata } from "../stagingTestVehicles.ts";

// These rigs have authored wheel groups. The trailer's wheels are not split,
// and the recovery prototypes have no registered chassis.
export const hasWorkHubs = (id: string) => id === "stage-tatra-815" || workFleet.includes(id);

// The server transmits four simulated hubs, even on a tandem/tridem truck.
// Apply the matching side's travel to every authored hub on that axle group.
// Keep the measured tire offsets, never accumulate a delta across frames.
export function workHubHeight(parked: number, localY: number, originY: number, radius: number, id = "") {
  const travel = localY + originY - radius;
  if (!Number.isFinite(travel)) return parked;
  // Match the F-450 and crew Raptor's longer measured bump travel on the server.
  if (id === platinumId || id === raptorCrewId) return parked + Math.max(-.125, Math.min(.155, travel));
  // The workshop pickups have 125 mm of droop. Stop short of the inner
  // front arch, measured 129 mm above the parked tread.
  if (workshopMetadata.has(id)) return parked + Math.max(-.125, Math.min(.125, travel));
  // Heavy ground trials use the SIERRA donor's 205 mm travel and 110 mm sag.
  return parked + Math.max(-0.110, Math.min(0.095, travel));
}
