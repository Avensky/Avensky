import type catalog from "../../../../avenlab-server/src/assets/vehicle-mods.json";
import type { vehicleSystems } from "../../vehicles/vehicleSystems";
import type { VehicleDetail } from "../preview/vehicleDetailViews";

// Row-major order in performanceParts.webp. All the tiles share one small texture.
export const upgradeArt = {
  engine: 0, cooling: 1, wheels: 2,
  suspension: 3, drivetrain: 4, body: 5,
  propulsion: 6, hull: 7, tracks: 8,
};

export type UpgradeGroup = {
  id: keyof typeof upgradeArt;
  name: string;
  parts: (keyof typeof catalog)[];
  detail?: VehicleDetail;
};

export const upgradeGroups: Record<ReturnType<typeof vehicleSystems>, UpgradeGroup[]> = {
  road: [
    { id: "engine", name: "Engine", parts: ["turbo", "intake", "nitrous", "exhaust"], detail: "engine" },
    { id: "cooling", name: "Cooling", parts: ["intercooler", "radiator"], detail: "nose" },
    { id: "wheels", name: "Wheels & brakes", parts: ["tires", "brakes"], detail: "wheel" },
    { id: "suspension", name: "Suspension", parts: ["suspension"], detail: "arch" },
    { id: "drivetrain", name: "Drivetrain", parts: ["gearing"], detail: "side" },
    { id: "body", name: "Bodywork", parts: ["weight", "aero"], detail: "body" },
  ],
  tracked: [
    { id: "engine", name: "Engine", parts: ["turbo", "exhaust"] },
    { id: "cooling", name: "Cooling", parts: ["radiator"] },
    { id: "tracks", name: "Tracks & chassis", parts: ["track_pads", "suspension", "weight"] },
    { id: "drivetrain", name: "Drivetrain", parts: ["final_drive", "brakes"] },
  ],
  marine: [
    { id: "propulsion", name: "Propulsion", parts: ["propellers", "reduction_gear"] },
    { id: "cooling", name: "Cooling", parts: ["seawater_cooling"] },
    { id: "hull", name: "Hull", parts: ["hull_fairing", "stabilizers", "weight"] },
  ],
};
