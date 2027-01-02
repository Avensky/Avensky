import { clearGarageValue, garageCopyKey, readGarageValue, subscribeGarageCopies } from "./garageCopyContext.ts";
import { bindGearStore } from "./garageGearSync.ts";
import { validTireSetup, stockTires, storeTires, supportsTires, tiresFor, type TireSetup } from "./tireSetup.ts";
import { nitrousRequest } from "../game/heroes/cabinLayout.ts";
import { supportsFleetSetup, airPresetFor, hydraulicPresetFor, isSetting, sameRide, suspensionSettings, type SettingId } from "./suspensionKits.ts";
export const stockRide = Object.freeze({ height: 0, spring: 0, compression: 0, rebound: 0, front: 0, rear: 0 } as const);
export type Ride = Record<keyof typeof stockRide, number>;
export const ridePresets: Record<string, Ride> = {
  Stock: stockRide,
  Circuit: { height: -1, spring: 1, compression: 1, rebound: 1, front: 1, rear: 0 },
  Rally: { height: 2, spring: -2, compression: -1, rebound: 1, front: -1, rear: -1 },
  Baja: { height: 2, spring: 0, compression: 1, rebound: 1, front: -1, rear: -1 },
};
const gearListeners = new Set<(vehicle: string) => void>();
export function subscribeGearChanges(listener: (vehicle:string) => void) {
  gearListeners.add(listener);
  return () => { gearListeners.delete(listener); };
}
const entries = new Map<string, Ride>();
const listeners = new Set<() => void>();
subscribeGarageCopies(() => listeners.forEach(listener => listener()));
const key = (vehicle: string) => garageCopyKey(vehicle, "avensky.ride.v1." + vehicle);
const isStock = (ride: Ride) => Object.values(ride).every(value => value === 0);

function validRide(value: unknown): value is Ride {
  if (!value || typeof value !== "object" || Object.keys(value).length !== Object.keys(stockRide).length) return false;
  return (Object.keys(stockRide) as (keyof Ride)[]).every(k => {
    const step = (value as Ride)[k];
    return Object.hasOwn(value, k) && Number.isInteger(step) && Math.abs(step) <= 2;
  });
}

export function rideFor(vehicle: string): Ride {
  const existing = entries.get(key(vehicle));
  if (existing) return existing;
  let ride: Ride = stockRide;
  try {
    const raw = JSON.parse(readGarageValue(key(vehicle)) ?? "null");
    if (validRide(raw)) ride = Object.freeze(raw);
  } catch { /* Private browsing or an older saved setup. */ }
  entries.set(key(vehicle), ride);
  return ride;
}

// A saved kit ID is valid only when its six saved detents still match.
const fitted = new Map<string, SettingId|null>();
const fittingKey = (vehicle:string) => garageCopyKey(vehicle, "avensky.suspension.v1." + vehicle);
export function fittedSetting(vehicle:string): SettingId|null {
  const ride = rideFor(vehicle);
  if (!fitted.has(fittingKey(vehicle))) {
    let id:string|null=null;
    try { id=readGarageValue(fittingKey(vehicle)); } catch { /* Session only. */ }
    fitted.set(fittingKey(vehicle),isSetting(id) && sameRide(ride,suspensionSettings[id].ride) ? id : null);
  }
  return fitted.get(fittingKey(vehicle)) ?? (isStock(ride) ? "stock" : null);
}
export function installSuspension(vehicle:string, id:SettingId) {
  return writeRide(vehicle,{...suspensionSettings[id].ride},id);
}
export function saveRide(vehicle:string, ride:Ride) {
  return writeRide(vehicle,ride,null);
}
function writeRide(vehicle: string, ride: Ride, id:SettingId|null) {
  if (!validRide(ride)) return false;
  ride = Object.freeze({...ride});
  fitted.set(fittingKey(vehicle),id);
  let persisted=true;
  entries.set(key(vehicle), ride);
  try {
    if (isStock(ride)) clearGarageValue(key(vehicle));
    else localStorage.setItem(key(vehicle), JSON.stringify(ride));
    if (id && id!=="stock") localStorage.setItem(fittingKey(vehicle),id);
    else clearGarageValue(fittingKey(vehicle));
  } catch { persisted=false; }
  listeners.forEach(listener => listener());
  gearListeners.forEach(listener => listener(vehicle));
  return persisted;
}

type Build = { induction?: "factory" | "single" | "twin" | "blower"; stages: Record<string, number>; gearbox: "stock" | "sport" | "low" };
const builds = new Map<string, Build>();
const buildKey = (vehicle: string) => garageCopyKey(vehicle, "avensky.build.v1." + vehicle);
export function buildFor(vehicle: string): Build {
  const cached = builds.get(buildKey(vehicle));
  if (cached) return cached;
  let build: Build = { stages: {}, gearbox: "stock" };
  try {
    const raw = JSON.parse(readGarageValue(buildKey(vehicle)) ?? "null");
    if (raw && ["stock", "sport", "low"].includes(raw.gearbox) &&
      raw.stages && typeof raw.stages === "object" && !Array.isArray(raw.stages) &&
      Object.values(raw.stages).every(n => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 3))
      build = raw;
  } catch { /* Ignore damaged local data. */ }
  builds.set(buildKey(vehicle), build);
  return build;
}

export function saveBuild(vehicle: string, patch: Partial<Build>) {
  const build = { ...buildFor(vehicle), ...patch };
  if (!build.stages.turbo) delete build.induction;
  builds.set(buildKey(vehicle), build);
  let persisted = true;
  try { localStorage.setItem(buildKey(vehicle), JSON.stringify(build)); }
  catch { persisted = false; }
  listeners.forEach(listener => listener());
  gearListeners.forEach(listener => listener(vehicle));
  return persisted;
}

export function saveTires(vehicle: string, value: TireSetup) {
  const persisted = storeTires(vehicle,value);
  listeners.forEach(listener => listener());
  gearListeners.forEach(listener => listener(vehicle));
  return persisted;
}

export const roadSetups = {
  factory: { label: "Factory", compound: "road", setting: "stock" },
  wet: { label: "Wet road", compound: "rain", setting: "stock" },
  sport: { label: "Dry sport", compound: "track", setting: "sport" },
} as const;
export type RoadSetup = keyof typeof roadSetups;

export function checkRoadSetup(ride: Ride, tires: TireSetup, stages: Build["stages"], offsets = false) {
  const standard = tires.front === 0 && tires.rear === 0 && !tires.width && !tires.sidewall && !tires.pressure;
  const stockRubber = standard && tires.compound === "road" && !stages.tires;
  const stockSuspension = isStock(ride) && !stages.suspension;
  const preset = standard && !offsets && !stages.tires && !stages.suspension
    ? (Object.keys(roadSetups) as RoadSetup[]).find(key => {
        const { compound, setting } = roadSetups[key];
        return tires.compound === compound && sameRide(ride, suspensionSettings[setting].ride);
      })
    : undefined;
  return { stockRubber, stockSuspension, preset };
}

// Keep art, engine, brakes, gearbox and bottle choices independent of a factory chassis reset.
export function factoryChassisStages(stages: Build["stages"]) {
  const next = { ...stages };
  delete next.tires;
  delete next.suspension;
  return next;
}

export function applyRoadSetup(vehicle: string, key: RoadSetup) {
  if (!supportsTires(vehicle) || !Object.hasOwn(roadSetups, key)) return false;
  const { compound, setting } = roadSetups[key];
  // Notify once, with both settings installed, including session-only changes.
  const persisted = storeTires(vehicle, { compound, front: 0, rear: 0 });
  // Dry Sport adjusts the free rate controls without claiming a spring kit.
  if (key === "sport") return saveRide(vehicle, suspensionSettings[setting].ride) && persisted;
  return installSuspension(vehicle, setting) && persisted;
}

// A whole-car reset removes fitted performance choices, unlike the chassis
// preset. Coalesce both edits through the existing per-copy gear writer.
export function restoreRoadBuild(vehicle: string) {
  if (!supportsTires(vehicle)) return false;
  const chassis = applyRoadSetup(vehicle, "factory");
  const build = saveBuild(vehicle, { stages: {}, gearbox: "stock" });
  return chassis && build;
}

function suspensionRequest(vehicle: string) {
  const ride = rideFor(vehicle);
  const fitted = fittedSetting(vehicle);
  const air = airPresetFor(vehicle, fitted);
  const hydraulic = hydraulicPresetFor(vehicle, fitted);
  return air ? { ...ride, air_preset: air }
    : hydraulic ? { ...ride, hydraulic_preset: hydraulic }
    : ride;
}

// Fleet trials have a separate bottle request and no powertrain upgrades.
export function fleetSuspension(vehicle: string) {
  if (!supportsFleetSetup(vehicle)) return {};
  const tires = tiresFor(vehicle);
  if (tires === stockTires && isStock(rideFor(vehicle))) return {};
  return { suspension: { ...suspensionRequest(vehicle), ...(tires !== stockTires && { tire_setup: tires }) } };
}

export function ridePayload(vehicle: string) {
  const ride = rideFor(vehicle);
  const installed = suspensionRequest(vehicle);
  const { stages: saved, gearbox } = buildFor(vehicle);
  const request = nitrousRequest(vehicle);
  const bottle = request.nitrous_bottle;
  const stages = { ...saved };
  if (!bottle) delete stages.nitrous;
  const upgraded = Object.values(stages).some(n => n > 0);
  const tires = tiresFor(vehicle);
  const tirePatch = tires === stockTires ? {} : { tire_setup: tires };
  if (tires === stockTires && !bottle && !upgraded && gearbox === "stock") return isStock(ride) ? {} : { ride: installed };
  return { ride: { ...installed, ...tirePatch, ...(bottle && request), ...(upgraded && { stages }), gearbox } };
}

export function subscribeRide(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

bindGearStore({subscribeGearChanges, saveTires, saveRide, installSuspension, saveBuild, validRide, validTireSetup,
  rideFor, tiresFor, buildFor, fittedSetting, isSetting, sameRide, suspensionSettings});
