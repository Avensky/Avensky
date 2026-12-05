import definitions from "../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };

export const stagingTestVehicles = definitions;
export type StagingTestVehicle = (typeof stagingTestVehicles)[number];
const byId = new Map(stagingTestVehicles.map(vehicle => [vehicle.id, vehicle]));
export const stagingTestVehicle = (id?: string | null) => id ? byId.get(id) : undefined;
