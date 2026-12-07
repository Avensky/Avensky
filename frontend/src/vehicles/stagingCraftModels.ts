import airWaterModels from "../../scripts/staging-air-water-models.json" with { type: "json" };
import craftProfiles from "../../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import droneProfiles from "../../../avenlab-server/src/assets/staging-drone-controls.json" with { type: "json" };
import { vehicleModelUrl } from "./assetCatalog.ts";

// The original quadcopter exports have different units and pivots. Ground each
// mesh at its base and fit it to the same dimensions used by the physics body.
const droneFits: Record<string, { label: string; origin: number[]; rawSize: number[] }> = {
  "hornet-quadcopter": {
    label: "Hornet Quadcopter", origin: [0, -0.00006, 0.191705], rawSize: [5.56936, 1.32379, 6.14871],
  },
  "granad-ba1000t": {
    label: "Granad BA1000T", origin: [0, 0, 0], rawSize: [0.83502, 0.52021, 1.42716],
  },
};

export const stagingCraftModels = [
  ...airWaterModels,
  ...craftProfiles.filter(profile => profile.id === "stage-harbor-rib").map(({ id, dimensions }) => ({
    label: "Harbor RIB",
    family: "Boats and ships",
    url: vehicleModelUrl("burke"),
    placement: {
      id, kind: "boat", origin: [0, 0, 0],
      rawSize: [2.98945, 1.63693, 8.04928], size: dimensions,
    },
  })),
  ...droneProfiles.map(({ id, dimensions }) => {
    const { label, origin, rawSize } = droneFits[id];
    return {
      url: vehicleModelUrl(id), label, family: "Aircraft",
      placement: { id, kind: "aircraft", origin, rawSize, size: dimensions },
    };
  }),
];
