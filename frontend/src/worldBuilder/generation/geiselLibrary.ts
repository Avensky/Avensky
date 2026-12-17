import type { LayoutObject, LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";
import { geo } from "./miniSanDiegoProjection.ts";
import { civicSignPlate } from "./waterfrontSigns.ts";

// Center of UCSD's Geisel Library GIS feature extent, transformed from EPSG:2230 to WGS84.
export const geiselSite={...geo(-117.237557602,32.881167434),w:29,d:29,y:0,yaw:-90};
export const geiselPiece="geo-geisel-library";
export const geiselSize:V3=[29,19.2,29];
export const libraryFloors=[
  {base:5.9,radius:7.8}, {base:8.02,radius:10.1}, {base:10.14,radius:12.0},
  {base:12.26,radius:13.0}, {base:14.38,radius:11.65}, {base:16.5,radius:9.35},
];
function block(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=true):LayoutPart {
  return {shape:"box",position:[x/29,y/19.2,z/29],size:[w/29,h/19.2,d/29],color,solid};
}
const cores=[
  block(0,9.18,0,6.35,18.36,6.35,"#455b5b"),
  block(0,12.24,0,5.8,12.6,15.25,"#4f6b6d"),
  block(0,12.24,0,15.25,12.6,5.8,"#4f6b6d"),
];
function libraryParts(footing:number) {
  return [block(0,-footing/2,0,28.45,footing,28.45,"#b5ab95"),...structuredClone(cores),
    block(-3.1,.68,12.62,8.7,1.05,.38,civicSignPlate,false)];
}
export const geiselCatalogPiece:Piece={
  id:geiselPiece,label:"Geisel Library · UC San Diego",category:"buildings",collection:"Coastal landmarks",
  description:"Stepped glass reading rooms and sculptural concrete piers over a recessed plaza",
  size:geiselSize,color:"#c1b9a9",parts:libraryParts(.22),
};
export function geiselLibrary(levels:{high:number;low:number}):LayoutObject{
  const y=levels.high+.035;
  return {id:"sd-geisel-library",name:geiselCatalogPiece.label,piece:geiselPiece,
    position:[geiselSite.x,y,geiselSite.z], size:[...geiselSize],yaw:geiselSite.yaw,
    color:geiselCatalogPiece.color,locked:false,solid:true,parts:libraryParts(y-levels.low+.15)};
}
// Ordinary World Builder transforms scale the whole piece. An edited room envelope takes precedence over the fitted facade.
export function hasGeiselStructure(item:LayoutObject){
  return item.piece===geiselPiece && cores.every(core=>item.parts.some(p=>p.solid!==false && p.shape==="box" &&
    p.position.every((v,i)=>Math.abs(v-core.position[i])<.00001) && p.size.every((v,i)=>Math.abs(v-core.size[i])<.00001)));
}
