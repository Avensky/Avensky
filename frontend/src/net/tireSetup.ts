import { clearGarageValue, garageCopyKey, readGarageValue } from "./garageCopyContext.ts";
import { chassisId, supportsFleetSetup, supportsHeroSetup } from "./suspensionKits.ts";
export const compounds = ["road", "rain", "track", "all-terrain", "mud"] as const;
// Physical adjustments relative to the chassis. Zero is implicit so legacy
// presets, stock resets and saved build comparisons retain their shape.
export const tireSteps = {width: 5, sidewall: 5, pressure: 10} as const;
export type TireAdjustment = keyof typeof tireSteps;
export type TireSetup = { compound: typeof compounds[number]; front: number; rear: number }
  & Partial<Record<TireAdjustment, number>>;
export const stockTires: TireSetup = Object.freeze({compound:"road", front:0, rear:0});
export const allTerrainTires: TireSetup = Object.freeze({...stockTires,compound:"all-terrain"});
export const supportsTires = (id:string) => supportsHeroSetup(id) || supportsFleetSetup(id);
export const supportsCamber = (id: string) => ["brz","camaro"].includes(chassisId(id));

const setups = new Map<string,TireSetup>();
const key = (id: string) => garageCopyKey(id, "avensky.tires.v1." + id);
const validAngle = (n: number) => Number.isInteger(n) && n >= -2 && n <= 0;

export function validTireSetup(id: string, value: unknown): value is TireSetup {
  if (!supportsTires(id) || !value || typeof value !== "object" || Array.isArray(value)) return false;
  const t = value as TireSetup;
  if (!compounds.includes(t.compound) || !validAngle(t.front) || !validAngle(t.rear) ||
      (!supportsCamber(id) && (t.front !== 0 || t.rear !== 0))) return false;
  return Object.entries(value).every(([key, step]) =>
    key === "compound" || key === "front" || key === "rear" ||
    (Object.hasOwn(tireSteps, key) && Number.isInteger(step) && Math.abs(step) <= 2));
}

function sanitize(id: string, value: unknown): TireSetup {
  if (!validTireSetup(id, value)) return stockTires;
  const {compound,front,rear,width,sidewall,pressure} = value;
  if (compound === "road" && !front && !rear && !width && !sidewall && !pressure) return stockTires;
  return Object.freeze({compound,front,rear,...(width && {width}),...(sidewall && {sidewall}),...(pressure && {pressure})});
}

export function tiresFor(id: string): TireSetup {
  if (!supportsTires(id)) return stockTires;
  const cached = setups.get(key(id));
  if (cached) return cached;
  let choice = stockTires;
  try { choice = sanitize(id,JSON.parse(readGarageValue(key(id)) ?? "null")); }
  catch { /* Missing or inaccessible settings use the original tire model. */ }
  setups.set(key(id),choice);
  return choice;
}

export function storeTires(id: string, value: TireSetup) {
  if (!supportsTires(id)) return false;
  if (!supportsCamber(id) && (value.front !== 0 || value.rear !== 0)) return false;
  const setup = sanitize(id,value);
  setups.set(key(id),setup);
  try {
    if (setup === stockTires) clearGarageValue(key(id));
    else localStorage.setItem(key(id),JSON.stringify(setup));
    return true;
  } catch { return false; }
}
