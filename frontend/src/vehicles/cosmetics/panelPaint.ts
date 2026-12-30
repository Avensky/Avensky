import { printCrop } from "./printCrop.ts";
import { garageWrap } from "./garageStyles.ts";
import { normalizePartPaint, type PartPaint } from "./partPaint.ts";
import { panelFit } from "./fleetPanelFits.ts";

// The factory choice follows body paint. No additional design is required.
export const PANEL_ART = [
  "factory", "heritage", "rally", "center", "stinger", "velvet-bite", "lone-wolf", "charro-de-plata",
] as const;
export const PANELS = ["hood", "trunk"] as const;
export type Panel = typeof PANELS[number];
export type PanelPaint = PartPaint & Partial<Record<"wrapCrop" | `${Panel}${"Art" | "Color" | "Accent" | "Crop"}`, string>>;

export function supportsPanelPaint(model: string) {
  return !!panelFit(model);
}

export function normalizePanelPaint(style?: PanelPaint | null, model?: string): Required<PanelPaint> {
  const art = (id?: string) => garageWrap(id)?.id ?? PANEL_ART.find(value => value === id) ?? "factory";
  const color = (value?: string) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "factory";
  return {
    ...normalizePartPaint(style, model),
    hoodCrop: garageWrap(style?.hoodArt) ? printCrop(style?.hoodCrop) : "factory",
    trunkCrop: garageWrap(style?.trunkArt) ? printCrop(style?.trunkCrop) : "factory",
    wrapCrop: printCrop(style?.wrapCrop),
    hoodColor: color(style?.hoodColor), hoodAccent: color(style?.hoodAccent),
    // Save serialization also normalizes a previously fitted look without a model.
    hoodArt: style?.hoodArt === "spear" && (model === undefined || model === "camaro") ? "spear" : art(style?.hoodArt),
    trunkColor: color(style?.trunkColor), trunkAccent: color(style?.trunkAccent), trunkArt: art(style?.trunkArt),
  };
}

// An absent slot clears its old value in the server's full replacement save.
export function panelOverrides(style: PanelPaint): PanelPaint {
  return Object.fromEntries(Object.entries(normalizePanelPaint(style)).filter(([,value]) => value !== "factory"));
}
