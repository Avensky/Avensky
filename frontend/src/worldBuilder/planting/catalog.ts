import oldPalmFiles from "./legacyPalmHashes.json" with { type: "json" };
import records from "./plants.json" with { type: "json" };
import type { Piece, V3 } from "../document/layoutDocument.ts";

export const plantTypes = ["Trees", "Palms", "Shrubs", "Hedges", "Flowers", "Ground cover", "Wetlands"] as const;
export type PlantType = typeof plantTypes[number];
export type PlantModel = { id:string; label:string; group:PlantType; path:string; sha256:string; bytes:number; size:V3; finish:string };
export const plants = records as PlantModel[];
const byId = new Map(plants.map(p=>[p.id,p]));
export const plantModel = (piece:string)=>byId.get(piece);
export function plantType(id:string):PlantType {
  if(id==="plant-hedge-row") return "Hedges";
  if(id==="coastal-feather-palm") return "Palms";
  if(id.startsWith("scenic-grass-") || id==="plant-bed") return "Ground cover";
  return plantModel(id)?.group ?? "Trees";
}
function plant(id:string,label:string,size:V3,collection:string,description:string,source?:string):Piece {
  return {id,label,category:"greenery",size,collection,description,source,solid:false,color:"#537640",
    parts:[{shape:"box",position:[0,.5,0],size:[1,1,1],solid:false}]};
}

export const plantingPieces:Piece[]=[
  plant("scenic-pine","Valley pine · branched canopy",[4,11,4],"River Crossing","Pine with layered sprays for valley slopes and shores"),
  plant("street-tree","Promenade shade tree",[6,9,6],"River Crossing","Quayside street tree"),
  plant("scenic-grass-floor-lush","Quayside lawn",[10,.15,10],"River Crossing","Grass ground cover on flat land"),
  plant("scenic-grass-grid-lush","Riverbank lawn",[10,.15,10],"River Crossing","Grass following the terrain grid"),
  plant("plant-hedge-row","Continuous hedge",[.76,1.25,9],"Garden collection","Stretch length along local Z. Turn the row to line a garden or sidewalk."),
  plant("plant-bed","Mixed verge",[6,.55,12],"Swamp Forest","Ground cover brush with grass, wildflowers and garden shrubs"),
  ...plants.map(p=>plant(p.id,p.label,p.size,p.path.includes("/swamp-forest/")?"Swamp Forest":"Garden collection",
    p.group+" · "+p.finish,p.path)),
];


// Earlier downloads used provisional palm files. Preserve their
// exact digests so an upgrade never invalidates an offline installation.
const oldFiles=new Map(Object.entries(oldPalmFiles));
const legacy=plants.slice(0,111).map(p=>oldFiles.has(p.id) ? {...p,...oldFiles.get(p.id)} : p);
export const shrubPack=legacy.slice(0,108);
export const originalPlants=shrubPack.filter(p=>!/^plant-Garden(9|110)_/.test(p.id));
export const versions=[originalPlants,shrubPack,legacy,plants];
const required=new Map<string,number>();
for(const version of versions)for(const model of version)if(!required.has(model.id))required.set(model.id,version.length);
export const requiredCount=(p:PlantModel)=>required.get(p.id)!;
export const installedPlant=(p:PlantModel,count:number)=>count>=requiredCount(p);
export const plantDigest=(p:PlantModel,count:number)=>count && count<=legacy.length ?
  oldFiles.get(p.id)?.sha256??p.sha256 : p.sha256;

export const heliosPalms=plants.filter(p=>p.id.startsWith("plant-Helios3_"));
export const firstStreetPack=legacy.length;
const high=heliosPalms.filter(p=>p.size[1]>=19);
const medium=heliosPalms.filter(p=>p.size[1]<19);
export function streetPalm(id:string,height:number,count=plants.length) {
  // Preserve the first pack's selection. New variants use the same trunk collision.
  let hash=0;
  for(const ch of id)hash=Math.imul(31,hash)+ch.charCodeAt(0);
  if(count===firstStreetPack)return heliosPalms[height>=19?2:hash&1];
  const options=height>=19?high:medium;
  return options[(hash>>>0)%options.length];
}
