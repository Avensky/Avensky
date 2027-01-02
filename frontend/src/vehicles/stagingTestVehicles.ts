import electraProfiles from "../../../avenlab-server/src/assets/electra-glides.json" with { type: "json" };
import portraits from "./roadPortraitIds.json" with {type:"json"};
import workshopModels from "../../scripts/staging-truck-previews.json" with { type: "json" };
import workshopProfiles from "../../../avenlab-server/src/assets/workshop-trucks.json" with { type: "json" };
import roadProfiles from "../../../avenlab-server/src/assets/normalized-road.json" with { type: "json" };
import {roadCatalog as normalized} from "./roadCatalog.ts";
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
// Keep the private road fleet out of static editor and production inventories.
export const normalizedRoad: StagingTestVehicle[] = normalized.map(row => {
  const fit = roadProfiles.find(p => p.id === row.id);
  if (!fit) throw new Error("Missing road profile " + row.id);
  return {...fit, motion:"ground" as const, label:row.label, url:row.url, wheels:[], transform:undefined};
}).sort((a,b)=>a.label.localeCompare(b.label,"en",{numeric:true}));
export const roadMetadata = new Map(normalized.map(row=>[row.id,{...row,index:portraits.indexOf(row.id)}]));
// Trucks released after the five-slot sheet use a neutral profile until
// the garage renders the player's own finish.
export const singleCabFordId = "review-cars3-ford-f-150-raptor";
export const platinumId = "review-f450-platinum";
export const stockTrxId = "review-cars3-2021-ram-1500-trx";
export const coloradoId = "review-colorado-z71";
export const centennialId = "review-silverado-centennial";
export const raptorCrewId = "review-f150-raptor-crew";
export const lightbodyId = "review-lightbody-85";
export const valleyServiceId = "review-valley-32";
export const tacticalId = "review-tactical-44";
const pickupProfiles = new Set([singleCabFordId, platinumId, stockTrxId, coloradoId, centennialId, raptorCrewId, lightbodyId, valleyServiceId, tacticalId, "review-s730-2016", "review-vito-ambulance", "review-shvan-92"]);
export const usesPickupProfile = (id: string) => pickupProfiles.has(id);

// These three exports share the same cab, glazing and road lamp assemblies.
// Their chassis alignment, equipment and ownership remain build-specific.
const tacomaCabs = ["review-tacoma-single-cab", "review-tacoma-baja-sprint", "review-strand-rescue-08"];
export const usesTacomaCab = (id: string) => tacomaCabs.includes(id);

// Fixed slots are independent of the garage sort and manifest order. The
// private strip contains five 256 by 150 renders of the released trucks.
export const workshopPortraits = [
  "review-w09-wrecker", "review-w09-trx-recovery", ...tacomaCabs,
];

// Only measured chassis have network identities. Other workshop builds
// stay on the turntable, even when the entire model pack is installed.
export const workshopMetadata = new Map(workshopProfiles.map(fit => {
  const model = workshopModels.find(row => row.id === fit.id);
  if (!model) throw new Error("Missing workshop model " + fit.id);
  return [fit.id, { ...model, index: workshopPortraits.indexOf(fit.id) }] as const;
}));
export const workshopTrucks: StagingTestVehicle[] = workshopProfiles.map(fit => {
  const { label, url } = workshopMetadata.get(fit.id)!;
  return { ...fit, motion: "ground", label, url, wheels: [], transform: undefined };
});
export const electraGlides: StagingTestVehicle[] = electraProfiles.map(profile => ({
  ...profile, motion: "ground", wheels: [], transform: undefined,
}));
const byId = new Map([...stagingTestVehicles,...normalizedRoad,...workshopTrucks,...electraGlides].map(vehicle => [vehicle.id, vehicle]));
export const stagingTestVehicle = (id?: string | null) => id ? byId.get(id) : undefined;
export const isTestAircraft = (vehicle?: StagingTestVehicle) =>
  vehicle?.motion === "plane" || vehicle?.motion === "helicopter" || vehicle?.motion === "drone";
export const isFleetGround = (vehicle: StagingTestVehicle) =>
  vehicle.motion === "ground" && "fleetGroup" in vehicle &&
  (vehicle.fleetGroup === "truck" || vehicle.fleetGroup === "car" || vehicle.fleetGroup === "utility");
