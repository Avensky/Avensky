import { clearGarageValue, garageCopyKey, readGarageValue } from "./garageCopyContext.ts";
import { chassisId, supportsActiveSuspension } from "./suspensionKits.ts";
export const compounds = ["road", "rain", "track", "all-terrain"] as const;
export type TireSetup = {compound: typeof compounds[number]; front: number; rear: number};
export const stockTires: TireSetup = Object.freeze({compound:"road", front:0, rear:0});
export const allTerrainTires: TireSetup = Object.freeze({...stockTires,compound:"all-terrain"});
export const supportsTires = supportsActiveSuspension;
export const supportsCamber = (id: string) => ["brz","camaro"].includes(chassisId(id));

const setups = new Map<string,TireSetup>();
const key = (id: string) => garageCopyKey(id, "avensky.tires.v1." + id);
const validAngle = (n: number) => Number.isInteger(n) && n >= -2 && n <= 0;

function sanitize(id: string, value?: TireSetup | null): TireSetup {
  if (!value || Object.keys(value).length !== 3 || !compounds.includes(value.compound) ||
      (!supportsCamber(id) && (value.front !== 0 || value.rear !== 0)) ||
      !validAngle(value.front) || !validAngle(value.rear)) return stockTires;
  const {compound,front,rear} = value;
  return compound === "road" && !front && !rear ? stockTires : Object.freeze({compound,front,rear});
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
