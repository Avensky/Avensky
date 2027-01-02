import { centennialPatrolId } from "../cosmetics/pickupPatrol.ts";

// Sharing a model with the garage never grants controls. Only a server
// snapshot with a work_pose enables these tools in the world.
const equipment = {
  "stage-medium-truck": { title: "Rear liftgate", deploy: "Deploy", stow: "Stow" },
  "stage-heavy-truck-03": { title: "Bucket lift", deploy: "Raise", stow: "Lower" },
  "stage-garbage-truck": { title: "Rear hopper", deploy: "Open", stow: "Close" },
  "stage-heavy-truck-01": { title: "Cargo doors", deploy: "Open", stow: "Close" },
  "review-sprinter-2006": { title: "Cargo doors", deploy: "Open", stow: "Close" },
} as const;
export type WorkVehicle = keyof typeof equipment;
export const supportsWorkEquipment = (id: unknown): id is WorkVehicle =>
  typeof id === "string" && Object.hasOwn(equipment, id);

// The pickup gets parked controls without being listed as a work truck
// in the garage or qualifying for hauling jobs.
type ParkedVehicle = WorkVehicle | typeof centennialPatrolId;
export const supportsParkedEquipment = (id: unknown): id is ParkedVehicle =>
  id === centennialPatrolId || supportsWorkEquipment(id);

export function workTool(id: ParkedVehicle, pose: number) {
  if (id === centennialPatrolId) {
    return { title: "Pickup bed", deploy: "Open bed", stow: "Close bed",
      position: pose === 0 ? "Closed" : pose === 255 ? "Open" : undefined };
  }
  const tool = equipment[id];
  if (id === "stage-medium-truck") {
    return { title: tool.title,
      deploy: pose < 158 ? "Deploy to floor" : "Lower to ground",
      stow: pose > 158 ? "Raise to floor" : "Stow",
      position: pose === 158 ? "Cargo floor" : pose === 255 ? "Ground" : pose === 0 ? "Stowed" : undefined };
  }
  if (id === "stage-heavy-truck-03") {
    return { ...tool, position: pose === 0 ? "Stowed" : pose < 61 ? "Stabilizers" : pose === 61 ? "Braced" :
      pose === 255 ? "Raised" : undefined };
  }
  return { ...tool, position: pose === 0 ? "Closed" : pose === 255 ? "Open" : undefined };
}
