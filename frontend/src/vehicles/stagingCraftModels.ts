import airWaterModels from "../../scripts/staging-air-water-models.json" with { type: "json" };
import rosterModels from "../../scripts/staging-roster-models.json" with { type: "json" };
import marina from "../../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };
import craftProfiles from "../../../avenlab-server/src/assets/staging-air-water-controls.json" with { type: "json" };
import droneProfiles from "../../../avenlab-server/src/assets/staging-drone-controls.json" with { type: "json" };
import { vehicleModelUrl } from "./assetCatalog.ts";

// The original quadcopter exports have different units and pivots. Ground each
// mesh at its base and fit it to the same dimensions used by the physics body.
const catalogFits: Record<string, { asset: string; label: string; origin: number[]; rawSize: number[] }> = {
  "stage-su47-berkut": {
    asset: "su47-berkut", label: "Su-47 Berkut", origin: [0, -2.58244, 0.659855], rawSize: [16.75113, 5.73299, 23.54567],
  },
  "stage-tu222": {
    asset: "tu222", label: "Tu-222", origin: [0, -3.50025, 0.10982], rawSize: [35.90648, 10.11881, 49.30205],
  },
  "stage-rescue-helicopter": {
    asset: "rescue-helicopter", label: "Rescue helicopter", origin: [0.000015, 0.0004, -0.00015], rawSize: [0.97766, 0.34860, 0.97894],
  },
  "stage-uss-arizona": {
    asset: "arizona", label: "USS Arizona", origin: [0, 0, 0.0484], rawSize: [38.46001, 54.24149, 185.21923],
  },
  "stage-uss-enterprise": {
    asset: "big-e", label: "USS Enterprise", origin: [-6.779935, 14.7276, -0.54518], rawSize: [127.86019, 119.14289, 476.72723],
  },
  "stage-arleigh-burke": {
    asset: "burke", label: "USS Arleigh Burke", origin: [0, -7, 0], rawSize: [21.30392, 55.97964, 154],
  },
};

const droneFits: Record<string, { label: string; origin: number[]; rawSize: number[] }> = {
  "hornet-quadcopter": {
    label: "Hornet Quadcopter", origin: [0, -0.00006, 0.191705], rawSize: [5.56936, 1.32379, 6.14871],
  },
  "granad-ba1000t": {
    label: "Granad BA1000T", origin: [0, 0, 0], rawSize: [0.83502, 0.52021, 1.42716],
  },
};

type CraftModel = Pick<(typeof airWaterModels)[number], "url" | "label" | "family" | "placement"> & {
  urls?: string[];
  parts?: (typeof marina.collectionMoorings)[number]["parts"];
  draft?: number;
};

export const stagingCraftModels: CraftModel[] = [
  ...airWaterModels,
  ...marina.collectionMoorings.map(boat => {
    const slug = boat.piece.slice("stage-marina-".length);
    const urls = ["helm", "dock", "distance"].map(tier => `/models/staging-air-water/marina-fleet/${slug}-${tier}.glb`);
    return {
      label: boat.name, family: "Boats and ships", url: urls[0], urls, parts: boat.parts, draft: boat.draft,
      placement: { id: boat.piece, kind: "boat", origin: [0, 0, 0], rawSize: boat.size, size: boat.size },
    };
  }),
  ...rosterModels.flatMap(model => model.placement ? [{ ...model, placement: model.placement }] : []),
  ...craftProfiles.flatMap(({ id, motion, dimensions }) => {
    const fit = catalogFits[id];
    if (!fit) return [];
    const { asset, label, origin, rawSize } = fit;
    const kind = motion === "boat" ? "boat" : "aircraft";
    return {
      url: vehicleModelUrl(asset), label, family: kind === "boat" ? "Boats and ships" : "Aircraft",
      placement: { id, kind, origin, rawSize, size: dimensions },
    };
  }),
  ...craftProfiles.filter(profile => profile.id === "stage-harbor-rib").map(({ id, dimensions }) => ({
    label: "Harbor RIB",
    family: "Boats and ships",
    url: vehicleModelUrl("burke"),
    placement: {
      id, kind: "boat", origin: [0, 0, 0],
      rawSize: [2.98945, 1.63693, 8.04928], size: dimensions,
    },
  })),
  ...droneProfiles.flatMap(({ id, dimensions }) => {
    const fit = droneFits[id];
    if (!fit) return [];
    const { label, origin, rawSize } = fit;
    return {
      url: vehicleModelUrl(id), label, family: "Aircraft",
      placement: { id, kind: "aircraft", origin, rawSize, size: dimensions },
    };
  }),
];
