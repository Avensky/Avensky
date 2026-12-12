import catalog from "../../../../avenlab-server/src/assets/models/loft-interior-13.json" with { type: "json" };
import type { ModelAsset } from "./modelCatalog.ts";
import type { ModelRole } from "./modelRoles.ts";

export const LOFT_INTERIOR_13 = "loft-interior-13";
export const loftInterior13Assets = catalog.assets as unknown as ModelAsset[];
export const isLoftInterior13Asset = (id: string) => id.startsWith("loft13-");

/** Availability is the installed release's decision; the pending publication
 * manifest must not make an untransferred commercial model look installed. */
export function missingLoftInterior13Assets(available: (url: string) => boolean) {
  return loftInterior13Assets.filter(asset => !available(asset.lods[0].url));
}

/** The conversion tags authored shell surfaces explicitly. Furniture remains
 * detail and never becomes a floor or roof just because it is horizontal. */
export function loftInterior13Role(value: unknown): ModelRole {
  return value === "floor" || value === "walls" || value === "roof" ? value : "details";
}

type DetailCandidate = { id: string; asset: string; distance: number };
/** A room is split into editable pieces, so the generic two-prefab budget
 * would hide most of its furnishings. Admit nearby loft parts together with a
 * bounded draw budget; distant rooms use their measured structural proxies. */
export function detailedLoftPlacements(
  candidates: readonly DetailCandidate[], detail: "low" | "auto" | "high",
  active: ReadonlySet<string> = new Set(),
) {
  if (detail === "low") return [];
  return candidates.filter(item => isLoftInterior13Asset(item.asset) &&
    item.distance < (active.has(item.id) ? 50 : 40))
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, 48).map(item => item.id);
}
