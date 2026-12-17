import { HAIR_COLOR_ZONES, isSharedCut, type HairColorZone } from "../characters/fittedWardrobe/hairColors";
import { rookDorianEnabled } from "../characters/rookVisualState";

export type ColorStep = "skin" | "hair" | "eyes" | "makeup" | "brows";
export type ColorChannel = HairColorZone | "brow_color" | "skin" | "eye_color" | "presets" | "makeup" | "eyeshadow" | "eyeliner";
export const colorChannelLabels: Record<ColorChannel, string> = {
  brow_color: "Eyebrow color", skin: "Skin tone", base: "Base", roots: "Roots", highlights: "Highlights", tips: "Tips", eye_color: "Eye color",
  presets: "Presets", makeup: "Lipstick", eyeshadow: "Eyeshadow", eyeliner: "Eyeliner",
};

const hairChannels = [...HAIR_COLOR_ZONES, "presets"] as const;
const singleHairChannel = ["base"] as const;
const channels = { makeup: ["makeup", "eyeshadow", "eyeliner"], brows: ["brow_color"], skin: ["skin"], eyes: ["eye_color"] } as const;

export function creatorColorChannels(step: ColorStep, style: string, characterId = ""): readonly ColorChannel[] {
  if (step === "hair") return style === "cropped" || (rookDorianEnabled(characterId) && !isSharedCut(style)) ? singleHairChannel : hairChannels;
  return channels[step];
}
