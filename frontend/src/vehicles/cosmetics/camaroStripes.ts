import type { HeroAppearance } from "./heroLoadouts.ts";
import { whiteRally } from "./hoodOptions.ts";

// Only replace paint. Roof hardware, hood parts, rims and the player's plate
// remain independent, including when switching away from a custom wrap.
const red = whiteRally.hoodAccent;
const graphite = "#191c22";
export const camaroStripes = [
  { id:"white-rally", name:"White Rally", style:whiteRally },
  { id:"white-spear", name:"White Spear", style:{
    ...whiteRally, hoodArt:"spear", trunkArt:"factory", trunkAccent:"factory",
  }},
  { id:"white-center", name:"White Center", style:{
    ...whiteRally, hoodArt:"center", trunkArt:"center", roofColor:graphite, mirrorCapsColor:red, finish:"high-gloss",
  }},
  { id:"white-heritage", name:"White Heritage", style:{
    ...whiteRally, hoodArt:"heritage", trunkArt:"heritage", mirrorCapsColor:graphite, finish:"satin",
  }},
  { id:"onyx-rally", name:"Onyx Rally", style:{
    ...whiteRally, body:"#14161b", finish:"high-gloss", metallic:.24, mirrorCapsColor:red,
  }},
  { id:"silver-stinger", name:"Silver Stinger", style:{
    ...whiteRally, body:"#b5bec8", hoodArt:"stinger", trunkArt:"stinger", finish:"metallic", metallic:.58, roofColor:graphite,
  }},
  { id:"cobalt-center", name:"Cobalt Center", style:{
    ...whiteRally, body:"#164683", hoodArt:"center", trunkArt:"center", finish:"gloss", metallic:.34, mirrorCapsColor:graphite,
  }},
] as const satisfies readonly { id:string; name:string; style:Partial<HeroAppearance> }[];

type StripeStyle = typeof camaroStripes[number]["style"];

export function matchesCamaroStripe(current: HeroAppearance, style: StripeStyle) {
  return (Object.keys(style) as (keyof StripeStyle)[]).every(key =>
    (current[key] ?? "factory") === style[key]);
}
