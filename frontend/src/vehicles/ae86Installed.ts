import { create } from "zustand";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets";
import manifest from "../../scripts/staging-ae86-parts.json";
import { ae86Choices, ae86Slots, normalizeAe86Parts, type Ae86Parts } from "./cosmetics/ae86Parts";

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

// Only a mounted local preview can publish its loaded donor mask. Zero is
// stock or pending. A failed fetch (-1) leaves the factory car drivable.
export const useAe86Status = create<number>(() => 0);
