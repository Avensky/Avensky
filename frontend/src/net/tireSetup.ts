export const compounds = ["road", "rain", "track"] as const;
export type TireSetup = {compound: typeof compounds[number]; front: number; rear: number};
export const stockTires: TireSetup = Object.freeze({compound:"road", front:0, rear:0});
export const supportsTires = (id: string) => id === "brz" || id === "camaro";

const setups = new Map<string,TireSetup>();
const key = (id: string) => "avensky.tires.v1." + id;
const validAngle = (n: number) => Number.isInteger(n) && n >= -2 && n <= 0;

function sanitize(value?: TireSetup | null): TireSetup {
  if (!value || !compounds.includes(value.compound) ||
      !validAngle(value.front) || !validAngle(value.rear)) return stockTires;
  const {compound,front,rear} = value;
  return compound === "road" && !front && !rear ? stockTires : {compound,front,rear};
}

export function tiresFor(id: string): TireSetup {
  if (!supportsTires(id)) return stockTires;
  const cached = setups.get(id);
  if (cached) return cached;
  let choice = stockTires;
  try { choice = sanitize(JSON.parse(localStorage.getItem(key(id)) ?? "null")); }
  catch { /* Missing or inaccessible settings use the original tire model. */ }
  setups.set(id,choice);
  return choice;
}

export function storeTires(id: string, value: TireSetup) {
  if (!supportsTires(id)) return false;
  const setup = sanitize(value);
  setups.set(id,setup);
  try {
    if (setup === stockTires) localStorage.removeItem(key(id));
    else localStorage.setItem(key(id),JSON.stringify(setup));
    return true;
  } catch { return false; }
}
