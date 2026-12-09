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
  plant("scenic-pine","Valley pine",[4,11,4],"River Crossing","River Valley, shore and bluff pine"),
  plant("street-tree","Promenade shade tree",[6,9,6],"River Crossing","Quayside street tree"),
  plant("scenic-grass-floor-lush","Quayside lawn",[10,.15,10],"River Crossing","Grass ground cover on flat land"),
  plant("scenic-grass-grid-lush","Riverbank lawn",[10,.15,10],"River Crossing","Grass following the terrain grid"),
  plant("plant-hedge-row","Continuous hedge",[.76,1.25,9],"Garden collection","Stretch length along local Z. Turn the row to line a garden or sidewalk."),
  plant("plant-bed","Mixed verge",[6,.55,12],"Swamp Forest","Ground cover brush with grass, wildflowers and garden shrubs"),
  ...plants.map(p=>plant(p.id,p.label,p.size,p.path.includes("/swamp-forest/")?"Swamp Forest":"Garden collection",
    p.group+" · "+p.finish,p.path)),
];

// The original download remains installable and its saved IDs stay valid.
export const isShrubExpansion=(p:PlantModel)=>/^plant-Garden(9|110)_/.test(p.id);
export const originalPlants=plants.filter(p=>!isShrubExpansion(p));
export const installedPlant=(p:PlantModel,count:number)=>count===plants.length ||
  (count===originalPlants.length && !isShrubExpansion(p));
