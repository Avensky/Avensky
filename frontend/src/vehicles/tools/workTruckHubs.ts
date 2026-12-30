import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };

// These rigs have authored wheel groups. The trailer's wheels are not split,
// and the recovery prototypes have no registered chassis.
export const hasWorkHubs = (id: string) => id === "stage-tatra-815" || workFleet.includes(id);

// The server transmits four simulated hubs, even on a tandem/tridem truck.
// Apply the matching side's travel to every authored hub on that axle group.
// Keep the measured tire offsets, never accumulate a delta across frames.
export function workHubHeight(parked: number, localY: number, originY: number, radius: number) {
  const travel = localY + originY - radius;
  // Heavy ground trials use the SIERRA donor's 205 mm travel and 110 mm sag.
  return Number.isFinite(travel) ? parked + Math.max(-0.110, Math.min(0.095, travel)) : parked;
}
