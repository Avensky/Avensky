import { create } from "zustand";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import manifest from "../../scripts/staging-ae86-parts.json" with { type:"json" };
import { ae86Choices, ae86Slots, normalizeAe86Parts, type Ae86Parts } from "./cosmetics/ae86Parts.ts";

export const ae86Installed = stagingAssetsEnabled &&
  assetAvailable("/models/vehicles/land/sports-cars/ae86/model.glb") &&
  manifest.every(entry => assetAvailable(entry.url));

export function ae86Donors(parts?: Ae86Parts) {
  return (parts?.wing || parts?.arches || parts?.skirts ? 1 : 0) |
    (parts?.hood || parts?.fogs ? 2 : 0);
}

export const ae86Presets = [
  ["factory","Factory"], ["pandem","Pandem"], ["mesa","Mesa 86"], ["mixed","Pandem + Mesa"],
] as const;

export function ae86Preset(id: typeof ae86Presets[number][0]) {
  return normalizeAe86Parts(Object.fromEntries(ae86Slots
    .filter(slot => id === "mixed" || ae86Choices[slot][0] === id)
    .map(slot => [slot,ae86Choices[slot][0]])));
}

// Paint is independent of the five part slots. These are the colors from
// the two normalized bodies and the Mesa edition's existing paint finish.
export const ae86Editions = [
  { id:"review-trueno-ae86-1985", preset:"factory", body:"#551111", name:"1985 Burgundy" },
  { id:"review-trueno-ae86-pandem-v1", preset:"pandem", body:"#cfcfcf", name:"Pandem Silver" },
  { id:"review-trueno-ae86-project-d", preset:"mesa", body:"#e7e6df", name:"Mesa White" },
] as const;

export const ae86Edition = (id?: string | null) => ae86Installed ? ae86Editions.find(item => item.id === id) : undefined;

export function ae86ReviewStyle(id: string) {
  if (!ae86Installed) return;
  if (id === "ae86-mixed") return {ae86_parts:ae86Preset("mixed")};
  const edition = ae86Edition(id);
  if (edition) return {body:edition.body, ae86_parts:ae86Preset(edition.preset)};
}

// Only a mounted local preview can publish its loaded donor mask. Zero is
// stock or pending. A failed fetch (-1) leaves the factory car drivable.
export const useAe86Status = create<number>(() => 0);
