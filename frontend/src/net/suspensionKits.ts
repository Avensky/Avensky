import type { Ride } from "./rideSetup.ts";
import workFleet from "../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import roadFleet from "../../../avenlab-server/src/assets/regional-road-fleet.json" with { type: "json" };
import { AMBULANCE_ID } from "../vehicles/emergency/emergencyLenses.ts";

export const kits = [
  {
    id: "springs",
    title: "Lowering springs",
    short: "Springs",
    price: 450,
    first: "sport",
    description: "Fixed drop with a firmer spring and damper tune.",
  },
  {
    id: "air",
    title: "Air suspension",
    short: "Air bags",
    price: 2200,
    first: "aired",
    description: "Park low, lift for clearance or return to ride height.",
  },
  {
    id: "hydraulic",
    title: "Lowrider hydraulics",
    short: "Hydraulics",
    price: 3600,
    first: "front",
    description: "Lift an axle, lean to either side or pulse the front end.",
  },
] as const;
export type Kit = (typeof kits)[number]["id"];
export type Stance = { front: number; rear: number; lean: number };
export type Setting = { label: string; kit: Kit | null; stance: Stance; ride: Ride };

// Server tuning detents are 10 mm for height and 10% for the five rates.
// Display offsets are in mm at the axle centers. Lean adds to one side and subtracts from the other.
function option(
  kit: Kit | null,
  label: string,
  height: number,
  front = height * 10,
  rear = front,
  lean = 0,
): Setting {
  const rates =
    kit === "springs"
      ? [height === -2 ? 2 : 1, 1, 2, 1, 0]
      : kit === "air"
        ? [-1, 0, 1, 0, 0]
        : kit === "hydraulic"
          ? [1, 2, 1, -1, -1]
          : [0, 0, 0, 0, 0];
  const [spring, compression, rebound, frontBar, rearBar] = rates;
  return {
    label,
    kit,
    stance: { front, rear, lean },
    ride: { height, spring, compression, rebound, front: frontBar, rear: rearBar },
  };
}
export const suspensionSettings = {
  stock: option(null, "Stock", 0),
  street: option("springs", "Street", -1),
  sport: option("springs", "Sport", -2),
  aired: option("air", "Air out", -1, -55),
  low: option("air", "Low", -2),
  cruise: option("air", "Cruise", 0),
  lift: option("air", "Lift", 2, 46),
  level: option("hydraulic", "Level", -1),
  front: option("hydraulic", "Front up", -1, 145, -15),
  rear: option("hydraulic", "Rear up", -1, -15, 126),
  left: option("hydraulic", "Lean left", -1, 38, 38, -68),
  right: option("hydraulic", "Lean right", -1, 38, 38, 68),
};
export type SettingId = keyof typeof suspensionSettings;
// Wheel-well clearance varies by shell. Keep the original six saved
// detents and send only the mode, never a client-selected suspension limit.
const fitByVehicle = new Map<string, { airOutMM: number; hydraulics: "standard" | "short" | "compact" | null }>([
  ["brz", { airOutMM: -15, hydraulics: "standard" }],
  ["camaro", { airOutMM: -55, hydraulics: "standard" }],
  ["mini", { airOutMM: -30, hydraulics: "standard" }],
  ["cx30", { airOutMM: -55, hydraulics: "standard" }],
  ["fortuner", { airOutMM: -55, hydraulics: "standard" }],
  ["landcruiser", { airOutMM: -55, hydraulics: "standard" }],
  ["sierra", { airOutMM: -30, hydraulics: "standard" }],
  ["supra", { airOutMM: -20, hydraulics: "short" }],
  ["skyline34", { airOutMM: -20, hydraulics: "short" }],
  ["interceptor", { airOutMM: -15, hydraulics: "short" }],
  ["enforcer", { airOutMM: -14, hydraulics: "compact" }],
  ["charger70", { airOutMM: -15, hydraulics: "compact" }],
  ["ae86", { airOutMM: -15, hydraulics: "compact" }],
  ["timecar", { airOutMM: -15, hydraulics: "compact" }],
  ["stage-supra-1998", { airOutMM: -20, hydraulics: "compact" }],
]);
// Match the server's physics aliases. Save choices under the selected vehicle ID.
const aliases = new Map<string, readonly string[]>([
  ["brz", ["subaru-brz","subaru_brz","frs","fr-s","fr_s","scion-frs","scion-fr-s","scion_frs","scion_fr_s"]],
  ["camaro", ["camaro-2017","camaro_2017"]],
  ["ae86", ["toyota-ae86","toyota_ae86"]],
  ["mini", ["mini-cooper"]],
  ["supra", ["supra-2020","supra_2020","gr-supra","gr_supra","toyota-supra","toyota_supra","a90","toyota-a90","toyota_a90"]],
] as const);
export function chassisId(vehicle: string) {
  const id = vehicle.trim().toLowerCase();
  for (const [model, names] of aliases) if (names.some(name => name === id)) return model;
  return id;
}
// Use the same regional chassis lists as Drive Out. These cars have manual
// springs and tires. Only measured wheel wells can fit the active kits.
const fleet = new Set([...workFleet, ...roadFleet, "review-tacoma-baja", "stage-supra-1998", AMBULANCE_ID]);
export const supportsFleetSetup = (vehicle: string) => fleet.has(vehicle);
export const supportsHeroSetup = (vehicle: string) => fitByVehicle.has(chassisId(vehicle)) && !fleet.has(vehicle);
export const supportsActiveSuspension = (vehicle: string) => fitByVehicle.has(chassisId(vehicle));
export const supportsHydraulics = (vehicle: string) => !!fitByVehicle.get(chassisId(vehicle))?.hydraulics;
export const shortHydraulics = (vehicle: string) => fitByVehicle.get(chassisId(vehicle))?.hydraulics === "short";
export const compactHydraulics = (vehicle: string) => fitByVehicle.get(chassisId(vehicle))?.hydraulics === "compact";
export function stanceFor(vehicle: string, id: SettingId): Stance {
  const stance = suspensionSettings[id].stance;
  const fit = fitByVehicle.get(chassisId(vehicle));
  if (fit && !fit.hydraulics && suspensionSettings[id].kit === "hydraulic")
    return roadStance(suspensionSettings[id].ride.height);
  if (fit?.hydraulics === "compact") {
    if (id === "front") return { front: 35, rear: -10, lean: 0 };
    if (id === "rear") return { front: -10, rear: 35, lean: 0 };
    if (id === "left" || id === "right") return { front: 10, rear: 10, lean: id === "left" ? -25 : 25 };
  }
  if (fit?.hydraulics === "short") {
    if (id === "front") return { front: 55, rear: -10, lean: 0 };
    if (id === "rear") return { front: -10, rear: 55, lean: 0 };
    if (id === "left" || id === "right") return { front: 20, rear: 20, lean: id === "left" ? -35 : 35 };
  }
  const limit = fit?.airOutMM;
  if (id === "street" || id === "sport") return roadStance(suspensionSettings[id].ride.height, vehicle);
  if (limit === undefined || (id !== "aired" && id !== "low")) return stance;
  const drop = id === "aired" ? limit : Math.max(stance.front, limit + 5);
  return { front: drop, rear: drop, lean: 0 };
}
export const airModes = ["aired", "low", "cruise", "lift"] as const;
type AirMode = (typeof airModes)[number];
export function airPresetFor(vehicle: string, id: SettingId | null): AirMode | undefined {
  if (!supportsActiveSuspension(vehicle)) return undefined;
  return airModes.find((mode) => mode === id);
}
export const hydraulicModes = ["level", "front", "rear", "left", "right"] as const;
export type HydraulicMode = (typeof hydraulicModes)[number];
export function hydraulicPresetFor(vehicle: string, id: SettingId | null): HydraulicMode | undefined {
  if (!supportsHydraulics(vehicle)) return undefined;
  return hydraulicModes.find((mode) => mode === id);
}
export function roadHeightMM(vehicle: string, id: SettingId | null, ride: Ride) {
  const air = airPresetFor(vehicle, id);
  return air ? stanceFor(vehicle, air).front : roadStance(ride.height, vehicle).front;
}
export const settingIds = Object.keys(suspensionSettings) as SettingId[];
export function isSetting(value: unknown): value is SettingId {
  return typeof value === "string" && Object.hasOwn(suspensionSettings, value);
}
export function roadStance(height: number, vehicle = ""): Stance {
  // Preserve the saved detent and handling rates, limit only the physical drop.
  // A full 20 mm drop would use all of the Shvan's compression travel.
  const step = chassisId(vehicle) === "review-shvan-92" && height < 0 ? 5 : 10;
  const mm = Math.max(height * step, fitByVehicle.get(chassisId(vehicle))?.airOutMM ?? -20);
  return { front: mm, rear: mm, lean: 0 };
}
export function sameRide(a: Ride, b: Ride) {
  return (Object.keys(a) as (keyof Ride)[]).every((k) => a[k] === b[k]);
}
