import definitions from "../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import craft from "../../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import models from "../../scripts/staging-air-water-models.json" with { type: "json" };

export type TestMotion = "ground" | "boat" | "plane" | "helicopter";
type Point = [number, number, number];

const airWaterVehicles = craft.flatMap(profile => {
  const model = models.find(candidate => candidate.placement.id === profile.id);
  if (!model) return [];
  const { origin, rawSize, size } = model.placement;
  const motion = profile.motion as Exclude<TestMotion, "ground">;
  return [{
    ...profile, motion, label: model.label, url: model.url, wheels: [],
    originY: motion === "boat" ? 0 : profile.dimensions[1] * 0.22,
    transform: { origin: origin as Point, rawSize: rawSize as Point, size: size as Point, yaw: profile.modelYaw },
  }];
});

export const stagingTestVehicles = [
  ...definitions.map(vehicle => ({ ...vehicle, motion: "ground" as const, transform: undefined })),
  ...airWaterVehicles,
];
export type StagingTestVehicle = (typeof stagingTestVehicles)[number];
const byId = new Map(stagingTestVehicles.map(vehicle => [vehicle.id, vehicle]));
export const stagingTestVehicle = (id?: string | null) => id ? byId.get(id) : undefined;
export const isTestAircraft = (vehicle?: StagingTestVehicle) => vehicle?.motion === "plane" || vehicle?.motion === "helicopter";
