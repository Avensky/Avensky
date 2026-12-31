import { normalizeBodyKit, kitOverrides, type BodyKit } from "./bodyKits.ts";
import { normalizeAe86Parts, type Ae86Parts } from "./ae86Parts.ts";
export type { Ae86Parts, Ae86Slot } from "./ae86Parts.ts";
import { normalizeHood, trailFor, type TrailKit, type HoodOptions } from "./hoodOptions.ts";
import { normalizeWheels, type Setup } from "../../game/heroes/wheelStudio.ts";
import { normalizePlate, plateOverrides, STOCK_PLATE, type PlateStyle } from "./plateStyle.ts";
import { supportsLicensePlate } from "./plateFits.ts";
import { normalizePanelPaint, panelOverrides, type PanelPaint } from "./panelPaint.ts";
import { create } from "zustand";
import { normalizePaintFinish, type PaintFinish } from "./paintFinishes.ts";
import { normalizeGarageWrap, normalizeRimColor, normalizeRimStyle } from "./garageStyles.ts";

export type CoastBase = "brz" | "gt86" | "frs";
export type CoastKit = "stock" | "v1" | "v2";
export type HeroAppearance = BodyKit & HoodOptions & PanelPaint & PlateStyle & {
 body:string; finish:PaintFinish; metallic:number; seats:"factory"|"black"|"red"; skin:string;
 wheels?:Setup|null; wrap?:string; rimStyle?:string; rimColor?:string; trunkProp?:"factory"|"blue-bottle";
 trailKit?:TrailKit;
 roofStyle?:"factory"|"solid"|"single-cab";
 coast_base?:CoastBase; coast_kit?:CoastKit;
 ae86_parts?:Ae86Parts;
};
export const FACTORY_APPEARANCE: Required<HeroAppearance> = {
 body:"factory",finish:"gloss",metallic:.42,seats:"factory",skin:"factory",
 ...normalizeBodyKit(), ...normalizeHood(), ...normalizePanelPaint(), ...STOCK_PLATE,
 wheels:null,wrap:"factory",rimStyle:"factory",rimColor:"factory",trunkProp:"factory",
 trailKit:"factory",roofStyle:"factory",
 coast_base:"brz",coast_kit:"stock",
 ae86_parts:normalizeAe86Parts(),
};
export function normalizeHeroAppearance(value?:Partial<HeroAppearance>|null,vehicle?:string):Required<HeroAppearance> {
 const brz=vehicle===undefined||vehicle==="brz";
 const wrap=normalizeGarageWrap(value?.wrap,vehicle);
 const metallic=typeof value?.metallic==="number"&&Number.isFinite(value.metallic)?Math.max(0,Math.min(1,value.metallic)):FACTORY_APPEARANCE.metallic;
 return {body:typeof value?.body==="string"?value.body:FACTORY_APPEARANCE.body,
  finish:normalizePaintFinish(value?.finish),metallic,
  seats:value?.seats==="black"||value?.seats==="red"?value.seats:"factory",
  skin:typeof value?.skin==="string"?value.skin:FACTORY_APPEARANCE.skin,
  trunkProp:value?.trunkProp==="blue-bottle"&&brz?"blue-bottle":"factory",
  roofStyle:value?.roofStyle==="solid"&&(vehicle===undefined||vehicle==="camaro")?"solid":
    value?.roofStyle==="single-cab"&&(vehicle===undefined||vehicle==="sierra")?"single-cab":"factory",
  trailKit:vehicle==="ae86" && value?.ae86_parts?.hood==="mesa" ? "factory" : trailFor(value?.trailKit,vehicle),
  coast_base:brz&&(value?.coast_base==="gt86"||value?.coast_base==="frs")?value.coast_base:"brz",
  coast_kit:brz&&(value?.coast_kit==="v1"||value?.coast_kit==="v2")?value.coast_kit:"stock",
  ae86_parts:normalizeAe86Parts(value?.ae86_parts,vehicle),
  ...normalizeBodyKit(value,vehicle), ...normalizeHood(value,vehicle), ...normalizePanelPaint(value,vehicle),
  ...(wrap === "factory" ? {wrapCrop:"factory"} : {}),
  ...normalizePlate(vehicle === undefined || supportsLicensePlate(vehicle) ? value : undefined),
  wheels:normalizeWheels(value?.wheels,vehicle),wrap,rimStyle:normalizeRimStyle(value?.rimStyle),rimColor:normalizeRimColor(value?.rimColor)};
}

/** Omitted slots reset to factory on the server. Keep default loadouts
 * compatible with older servers that reject unknown appearance fields. */
export function heroAppearanceForSave(appearance:HeroAppearance,vehicle?:string):HeroAppearance {
 const {body,finish,metallic,seats,skin,wrap,rimStyle,rimColor,wheels,trunkProp,roofStyle,hoodShell,hoodVents,trailKit,coast_base,coast_kit,ae86_parts,...overrides}=normalizeHeroAppearance(appearance,vehicle);
 return {
  body,finish,metallic,seats,skin,...kitOverrides(overrides),...panelOverrides(overrides),...plateOverrides(overrides),
  ...(hoodShell==="factory"?{}:{hoodShell}),
  ...(hoodVents==="factory"?{}:{hoodVents}),
  ...(wrap==="factory"?{}:{wrap}),
  ...(wheels?{wheels}:{}),
  ...(rimStyle==="factory"?{}:{rimStyle}),
  ...(rimColor==="factory"?{}:{rimColor}),
  ...(trunkProp==="factory"?{}:{trunkProp}),
  ...(roofStyle==="factory"?{}:{roofStyle}),
  ...(trailKit==="factory"?{}:{trailKit}),
  ...(coast_base==="brz"?{}:{coast_base}),
  ...(coast_kit==="stock"?{}:{coast_kit}),
  ...(Object.keys(ae86_parts).length?{ae86_parts}:{}),
 };
}
/** Account-scoped server cache, never a device-wide skin preference. Profile
 * adoption and sign-out clear drafts so another player cannot inherit paint. */
export const useHeroLoadouts = create<{
 ownerId:string|null;defaultHero:string;loadouts:Record<string,HeroAppearance>;
 draft:{vehicle:string;appearance:HeroAppearance}|null;
 adopt:(ownerId:string|null,defaultHero?:string,loadouts?:Record<string,HeroAppearance>)=>void;
 save:(hero:string,vehicle:string,appearance:HeroAppearance,makeDefault?:boolean)=>void;
}>(set=>({ownerId:null,defaultHero:"brz",loadouts:{},draft:null,
 adopt:(ownerId,defaultHero="brz",loadouts={})=>set(s=>({ownerId,defaultHero,loadouts:Object.fromEntries(Object.entries(loadouts).map(([vehicle,appearance])=>[vehicle,normalizeHeroAppearance(appearance,vehicle)])),...(s.ownerId!==ownerId?{draft:null}:{})})),
 save:(hero,vehicle,appearance,makeDefault=true)=>set(s=>({...(makeDefault?{defaultHero:hero}:{}),loadouts:{...s.loadouts,[vehicle]:normalizeHeroAppearance(appearance,vehicle)}})),
}));
