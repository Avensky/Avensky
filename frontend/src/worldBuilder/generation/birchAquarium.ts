import type { LayoutObject, LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";
import { geo } from "./miniSanDiegoProjection.ts";
import { civicSignPlate } from "./waterfrontSigns.ts";

// Published San Diego MTS facility entrance, with an original exterior sized for the game.
export const aquariumSite = {...geo(-117.2506888,32.8658117),w:27,d:21,yaw:55,y:0};
export const aquariumPiece = "geo-birch-aquarium";
const height=8.4, width=aquariumSite.w, depth=aquariumSite.d;
const norm=(x:number,y:number,z:number):V3=>[x/width,y/height,z/depth];
const limestone="#d9c9ac", wall="#e9d8b5", tile="#ac5c3b", frame="#52716a", glass="#345a62";
function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=false,rise=0):LayoutPart {
  return {shape:"box",position:norm(x,y,z),size:norm(w,h,d),color,solid,...(rise ? {rise:rise/height} : {})};
}

const halls = [
  box(0,3.40,-2.8,12.4,6.8,12.8,wall,true),
  box(-9.32,2.1,-2.9,6.24,4.2,11.8,limestone,true),
  box(9.42,2.15,-3.8,6.44,4.3,12.1,limestone,true),
];
export function hasAquariumHalls(item: LayoutObject) {
  if (item.piece!==aquariumPiece) return false;
  return halls.every(hall=>item.parts.some(part=>part.shape==="box" && part.solid!==false &&
    part.position.every((n,i)=>Math.abs(n-hall.position[i])<.00001) &&
    part.size.every((n,i)=>Math.abs(n-hall.size[i])<.00001)));
}

function aquariumParts(footing:number) {
  return [
    box(0,-footing/2,0,width,footing,depth,"#b8aa93",true),
    ...structuredClone(halls),
    box(-7.4,1.03,6.35,9.0,1.35,.42,civicSignPlate),
  ];
}
export const aquariumCatalogPiece:Piece = {
  id:aquariumPiece,label:"Birch Aquarium at Scripps",category:"buildings",collection:"Coastal landmarks",
  description:"Gabled galleries, an arched entrance and a whale sculpture court on a level plinth",
  size:[width,height,depth],color:wall,parts:aquariumParts(.28),
};

export function birchAquarium(levels:{high:number;low:number}): LayoutObject {
  const {x,z,yaw}=aquariumSite, floor=levels.high+.035, footing=floor-levels.low+.15;
  return {id:"sd-birch-aquarium",name:aquariumCatalogPiece.label,piece:aquariumPiece,position:[x,floor,z],
    size:[width,height,depth],yaw,color:wall,locked:false,solid:true,parts:aquariumParts(footing)};
}

export function aquariumTrim(base:LayoutPart[]) {
  const parts=base.slice();
  const trim=(x:number,y:number,z:number,w:number,h:number,d:number,color:string,rise=0)=>
    parts.push(box(x,y,z,w,h,d,color,false,rise));
  // Standing-seam roofs, cream portal surrounds and blue-green glazing identify the galleria from the road.
  for(const side of [-1,1]){
    trim(side*3.24,7.17,-2.8,6.5,.24,13.75,tile,-side*1.14);
    trim(side*9.5,4.55,-3.35,6.85,.26,13.20,"#b96941",-side*.65);
    for(let i=0;i<12;i++) trim(side*3.24,7.31,-9.14+i*1.15,6.5,.057,.052,"#ca8057",-side*1.14);
    trim(side*6.17,5.25,-2.85,.11,1.18,12.8,glass);
    for(let i=0;i<12;i++) trim(side*6.25,5.25,-8.83+i*1.10,.095,1.26,.083,frame);
    trim(side*9.39,2.72,-10.12,5.74,1.64,.13,glass);
    for(let i=0;i<5;i++) trim(side*9.39-2.6+i*1.3,2.72,-10.21,.065,1.68,.09,frame);
  }
  for(let i=0;i<8;i++) {
    const x=-5.3+i*1.52;
    trim(x,5.77,3.63,1.33,.97,.11,glass);
    trim(x,5.77,3.70,.047,.97,.05,frame);
    trim(x,5.77,3.70,1.33,.047,.05,frame);
  }
  for(let i=0;i<7;i++){
    const x=-11.76+i*.83;
    trim(x,1.70,3.05,.71,2.8,.07,glass);
    trim(x,1.70,3.10,.035,2.8,.05,frame);
  }
  trim(-9.20,3.32,3.40,6.68,.19,1.10,"#a96d47");
  trim(9.25,2.12,2.30,4.82,1.94,.105,glass);
  for(const x of [7.13,8.18,9.25,10.32,11.37]) trim(x,2.12,2.37,.075,1.98,.055,frame);
  trim(9.25,1.17,2.42,5.1,.12,.33,"#ddc9a3");
  trim(9.25,3.18,2.52,5.16,.13,.72,"#a86b48");
  trim(0,4.98,3.68,12.5,.17,.26,"#f1dfba");
  trim(0,.12,7.30,5.55,.24,4.25,"#ab987e");
  trim(-7.4,.32,6.35,9.15,.63,.55,"#9a8c74");
  return parts;
}
