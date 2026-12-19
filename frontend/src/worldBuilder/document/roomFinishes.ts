import type { LayoutObject, WorldLayout } from "./layoutDocument.ts";
import { ROOM_FINISH_IDS } from "../../assets/surfaceFinishCatalog.ts";

// Retain the seven legacy serialized IDs while sharing their catalog identity.
export const materials = ROOM_FINISH_IDS;
export type Finish = { material: typeof materials[number]; tint: string; scale: number; angle: number; roughness: number };
export type Faces = { front?: Finish; back?: Finish };
export const initialFinish: Finish = {material:"paint", tint:"#ffffff", scale:1, angle:0, roughness:0.65};

export function paintable(item: LayoutObject) {
  return ["wall","floor","ceiling"].includes(item.piece) && !item.model && !item.road && !item.vehicle &&
    !item.terrain && Array.isArray(item.parts) && item.parts.length === 1 && item.parts[0]?.shape === "box" && !item.parts[0].rise;
}

export function validFinish(value: unknown): value is Finish {
  if (!value || typeof value !== "object") return false;
  const f = value as Finish;
  return Object.keys(f).length === 5 && materials.includes(f.material) &&
    typeof f.tint === "string" && /^#[0-9a-f]{6}$/i.test(f.tint) &&
    Number.isFinite(f.scale) && f.scale >= 0.25 && f.scale <= 8 &&
    Number.isFinite(f.angle) && f.angle >= 0 && f.angle <= 360 &&
    Number.isFinite(f.roughness) && f.roughness >= 0 && f.roughness <= 1;
}

export function validateFaces(item: LayoutObject) {
  if (item.finishes === undefined) return;
  if (!paintable(item) || !item.finishes || typeof item.finishes !== "object" || Array.isArray(item.finishes) ||
      Object.entries(item.finishes).some(([key,value]) => !["front","back"].includes(key) || !validFinish(value)))
    throw Error("Invalid room finish");
}

export function paintFaces(doc: WorldLayout, targets: ReadonlyMap<string, keyof Faces>, finish?: Finish): WorldLayout {
  if (finish && !validFinish(finish)) throw Error("Invalid finish");
  return {...doc, objects:doc.objects.map(item => {
    const face = targets.get(item.id);
    if (!face || item.locked || !paintable(item)) return item;
    const finishes = {...item.finishes};
    if (finish) finishes[face] = {...finish};
    else delete finishes[face];
    const result = {...item, finishes};
    if (!Object.keys(finishes).length) Reflect.deleteProperty(result,"finishes");
    return result;
  })};
}
