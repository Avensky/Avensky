import definitions from "../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import craft from "../../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import droneProfiles from "../../../avenlab-server/src/assets/staging-drone-controls.json" with { type: "json" };
import { stagingCraftModels } from "./stagingCraftModels.ts";

export type TestMotion = "ground" | "boat" | "plane" | "helicopter" | "drone";
type Point = [number, number, number];

const airWaterVehicles = [...craft, ...droneProfiles].flatMap(profile => {
  const model = stagingCraftModels.find(candidate => candidate.placement.id === profile.id);
  if (!model) return [];
  const { origin, rawSize, size } = model.placement;
  const motion = profile.motion as Exclude<TestMotion, "ground">;
  return [{
    ...profile, motion, label: model.label, url: model.url, wheels: [],
    // The curated hulls are bottom-centered. The server publishes each boat at its waterline.
    originY: motion === "boat" ? (model.draft ?? 0) : profile.dimensions[1] * 0.22,
    transform: { origin: origin as Point, rawSize: rawSize as Point, size: size as Point, yaw: profile.modelYaw },
  }];
});

export const stagingTestVehicles = [
  ...definitions.map(vehicle => ({
    ...vehicle, motion: "ground" as const,
    transform: "modelYaw" in vehicle && vehicle.modelYaw !== undefined
      ? { origin: [0, 0, 0] as Point, rawSize: [1, 1, 1] as Point, size: [1, 1, 1] as Point, yaw: vehicle.modelYaw }
      : undefined,
  })),
  ...airWaterVehicles,
];
export type StagingTestVehicle = (typeof stagingTestVehicles)[number];
const byId = new Map(stagingTestVehicles.map(vehicle => [vehicle.id, vehicle]));
export const stagingTestVehicle = (id?: string | null) => id ? byId.get(id) : undefined;
export const isTestAircraft = (vehicle?: StagingTestVehicle) =>
  vehicle?.motion === "plane" || vehicle?.motion === "helicopter" || vehicle?.motion === "drone";
export const isFleetGround = (vehicle: StagingTestVehicle) =>
  vehicle.motion === "ground" && "fleetGroup" in vehicle &&
  (vehicle.fleetGroup === "truck" || vehicle.fleetGroup === "car" || vehicle.fleetGroup === "utility");
