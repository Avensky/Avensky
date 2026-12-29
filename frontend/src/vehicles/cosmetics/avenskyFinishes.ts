import type { PaintFinish } from "./paintFinishes.ts";

type Finish = Exclude<PaintFinish,"factory"|"high-gloss">;
type Livery = {
  family:"Classic"|"Modern"|"Vintage";
  name:string;
  body:string;
  accent:string;
  finish:Finish;
  metallic:number;
  art:"heritage"|"rally"|"center"|"stinger";
};

// Use existing portable appearance fields so a saved design survives model
// revisions without a new server skin ID, entitlement or texture download.
export const liveries = [
  {family:"Classic", name:"Cabrillo", body:"#163a32", accent:"#dabb76", finish:"gloss", metallic:.27, art:"heritage"},
  {family:"Classic", name:"Coronado", body:"#74182b", accent:"#f1dab3", finish:"metallic", metallic:.46, art:"center"},
  {family:"Modern", name:"Otay Rally", body:"#1649ad", accent:"#f6bb38", finish:"metallic", metallic:.61, art:"rally"},
  {family:"Modern", name:"Pacific Night", body:"#182333", accent:"#2ee1d6", finish:"satin", metallic:.57, art:"stinger"},
  {family:"Vintage", name:"Mission Cream", body:"#f4dfb6", accent:"#913b32", finish:"gloss", metallic:.08, art:"heritage"},
  {family:"Vintage", name:"Strand", body:"#56afa4", accent:"#fff0d1", finish:"gloss", metallic:.14, art:"center"},
] as const satisfies readonly Livery[];

export const trialGloss = { gloss:"Gloss", satin:"Satin", metallic:"Metallic", matte:"Matte" } as const;
export function heroDesign(p:Livery, panels?:{hood?:unknown;trunk?:unknown}|null) {
  return {body:p.body,finish:p.finish,metallic:p.metallic,skin:"factory",
    ...(panels?.hood ? {hoodArt:p.art,hoodColor:p.body,hoodAccent:p.accent,hoodCrop:"factory"} : {}),
    ...(panels?.trunk ? {trunkArt:p.art,trunkColor:p.body,trunkAccent:p.accent,trunkCrop:"factory"} : {})};
}
export function trialDesign(p:Livery) {
  return {color:p.body,finish:trialGloss[p.finish],design:p.name};
}
