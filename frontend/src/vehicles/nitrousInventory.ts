import { garageCopyKey, readGarageValue, subscribeGarageCopies } from "../net/garageCopyContext.ts";
import { validPort, type PurgePort } from "./purgePorts.ts";
import { create } from "zustand";
import { cargoFits, hasNitrousFit } from "./nitrousFits.ts";
import { canonicalVehicleId } from "./vehicleIdentity.ts";

export const colors = { Blue: 0x1265b0, Crimson: 0xc72b40, Jade: 0x00aa89, Violet: 0x8046de, Pearl: 0xe3eafa };
export const mounts = { Graphite: 0x292d33, Alloy: 0xb5bbc2, Bronze: 0xb47b45 };
export type BottleStyle = { size: "Compact" | "Standard"; color: keyof typeof colors; mount: keyof typeof mounts };
export const stockBottle: BottleStyle = { size: "Standard", color: "Blue", mount: "Graphite" };
type Kit = { port: PurgePort; style: BottleStyle; Compact: number[]; Standard: number[] };
const key = (id: string) => garageCopyKey(id, "avensky.nitrous.v1." + id);

export function readKit(id: string): Kit {
  const kit: Kit = { port:"Fenders", style: {...stockBottle}, Compact: [100,100,100], Standard: [100,100,100] };
  try {
    const data = JSON.parse(readGarageValue(key(id)) || "{}");
    kit.port = validPort(data?.port);
    const style = data?.style;
    if (style?.size === "Compact") kit.style.size = style.size;
    if (typeof style?.color === "string" && Object.hasOwn(colors, style.color)) kit.style.color = style.color;
    if (typeof style?.mount === "string" && Object.hasOwn(mounts, style.mount)) kit.style.mount = style.mount;
    for (const size of ["Compact","Standard"] as const) {
      kit[size] = kit[size].map((full,i) => {
        const n = data?.[size]?.[i];
        return Number.isInteger(n) && n >= 0 && n <= 100 ? n : full;
      });
    }
  } catch { /* Session-only garage. */ }
  return kit;
}
export const useKits = create<Record<string,Kit>>(() =>
  Object.fromEntries([...Object.keys(cargoFits),"brz","mini"].map(id => [id, readKit(id)])));
const saved = new Map<string, Kit>();
function save(id: string, kit: Kit) {
  saved.set(key(id), kit);
  useKits.setState({[id]:kit});
  try { localStorage.setItem(key(id), JSON.stringify(kit)); } catch { /* Session only. */ }
}
export function selectPurgePort(port: PurgePort) {
  save("brz",{...useKits.getState().brz,port:validPort(port)});
}
export function customize(id: string, patch: Partial<BottleStyle>) {
  const kit = useKits.getState()[id];
  if (hasNitrousFit(id)) save(id, {...kit, style:{...kit.style,...patch}});
}
// Slot 2 is the separate BRZ trunk cradle. An unused bottle stays on the shelf.
export function slots(id: string, layout?: string, trunk?: string) {
  if (!hasNitrousFit(id)) return [];
  const result = layout === "pair" && (id === "brz" || id === "mini") ? [0,1] : layout === "bottle" ? [0] : [];
  if (id === "brz" && trunk === "blue-bottle") result.push(2);
  return result;
}
export function reserve(kit: Kit, active: number[]) {
  return active.length ? Math.floor(active.reduce((sum,i) => sum + kit[kit.style.size][i],0) / active.length) : 0;
}
export function refill(id: string, active: number[]) {
  const kit = useKits.getState()[id];
  const size = kit.style.size;
  save(id,{...kit,[size]:kit[size].map((n,i)=>active.includes(i) ? 100 : n)});
}

const deployed = new Map<string,{active:number[]; size:BottleStyle["size"]; last:number}>();
subscribeGarageCopies(changed => {
  const ids = Object.keys(useKits.getState()).filter(changed);
  // A telemetry packet for the previous car cannot drain its replacement.
  for (const id of ids) deployed.delete(id);
  if (ids.length) useKits.setState(Object.fromEntries(
    ids.map(id => [id, saved.get(key(id)) ?? readKit(id)]),
  ));
});
export function bottleRequest(id: string, active: number[]) {
  if (!active.length) {
    deployed.delete(id);
    return {nitrous_bottle:false};
  }
  const kit = useKits.getState()[id], size = kit.style.size;
  const fill = reserve(kit,active);
  deployed.set(id,{active,size,last:fill});
  return {nitrous_bottle:true, ...(size === "Compact" && {nitrous_compact:true}),
    ...(active.length > 1 && {nitrous_count:active.length}), ...(fill < 100 && {nitrous_fill:fill})};
}

// Keep the actual drive's slots even if the player edits their next setup.
// The server reports one connected bank. Preserve unequal fills until gas flows.
export function recordReserve(vehicle: string, fraction: number | null) {
  if (fraction === null || !Number.isFinite(fraction) || !deployed.size) return;
  const id = canonicalVehicleId(vehicle), drive = deployed.get(id);
  if (!drive) return;
  const next = Math.round(Math.min(1,Math.max(0,fraction))*100);
  if (next === drive.last) return;
  const {active,size} = drive, kit = useKits.getState()[id];
  drive.last = next;
  save(id,{...kit,[size]:kit[size].map((n,i)=>active.includes(i) ? next : n)});
}

// Simulated line pressure, in PSI. The HUD never substitutes an estimate for missing data.
export function linePressure(fraction: number | null, flowing: boolean) {
  if (fraction === null || !Number.isFinite(fraction)) return null;
  return Math.round((flowing ? 820 : 950) * Math.sqrt(Math.max(0,Math.min(1,fraction))));
}
