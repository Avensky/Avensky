import catalog from "../../../../avenlab-server/src/assets/models/modern-house-16.json" with { type: "json" };
import type { ModelAsset } from "./modelCatalog.ts";

export const MODERN_HOUSE_16 = "modern-house-16";
export const modernHouse16Assets = catalog.assets as unknown as ModelAsset[];
export const modernHouse16Layout = catalog.placements;
export const house16Bundle = { ...modernHouse16Assets[0].lods[0], size: catalog.bytes };
const members = new Set(modernHouse16Assets.map(asset => asset.id));
export const isModernHouse16 = (id?: string) => !!id && members.has(id);
type Member = { id: string; model?: { asset: string } | null; yaw: number };
export const includesHouse16 = (objects: readonly Pick<Member, "model">[]) =>
  objects.some(object => isModernHouse16(object.model?.asset));

// Only infer a hinge from its own placed shell. Detached parts and renamed
// copies can still rotate manually without borrowing a neighbour's heading.
export function house16Door(item: Member | undefined, objects: readonly Member[]) {
  if (!item || !isModernHouse16(item.model?.asset)) return null;
  const door = modernHouse16Layout.find(part => part.asset === item.model?.asset && part.yaw !== 0);
  if (!door || !item.id.endsWith("-" + door.id)) return null;
  const shellId = item.id.slice(0, -door.id.length) + "shell";
  const shell = objects.find(entry => entry.id === shellId && entry.model?.asset === "modern16-shell");
  return shell ? { closed: shell.yaw, open: shell.yaw + door.yaw } : null;
}

type Candidate = { id: string; distance: number };
export function nearbyHouse16(items: Candidate[], detail: "low" | "auto" | "high", active: ReadonlySet<string>) {
  const range = detail === "low" ? 14 : detail === "high" ? 60 : 32;
  const budget = modernHouse16Assets.length * (detail === "high" ? 3 : detail === "low" ? 1 : 2);
  return items.filter(i => i.distance < range * (active.has(i.id) ? 1.2 : 1))
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, budget).map(i => i.id);
}

export async function verifyHouse16(file: Blob) {
  if (file.size !== house16Bundle.size) throw Error("Choose the prepared House16.glb file (19.8 MB).");
  const data = await file.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  if (Array.from(hash, v => v.toString(16).padStart(2, "0")).join("") !== house16Bundle.sha256)
    throw Error("House 16 does not match this build. Choose the matching House16.glb file.");
  return new Blob([data], { type: "model/gltf-binary" });
}
