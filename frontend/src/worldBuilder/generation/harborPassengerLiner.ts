import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

const size:V3 = [34,56,204];
export const passengerLinerDraft = 6;
function section(width:number, bottom:number, top:number, aft:number, fore:number):LayoutPart {
  return {shape:"box",position:[0,(bottom+top)/(2*size[1]),(aft+fore)/(2*size[2])],
    size:[width/size[0],(top-bottom)/size[1],(fore-aft)/size[2]]};
}

// These are the original Harbor Loop collision sections for the procedural
// passenger liner. Its visible hull is wider than its midship collision face.
export const harborPassengerLiner:Piece = {
  id:"harbor-liner", label:"Harbor passenger liner", category:"boats", collection:"Harbor Fleet",
  description:"204 m passenger liner with a stepped hull, promenade decks and lit cabins.",
  color:"#dddeda",size,parts:[
    section(26,0,18,-100,-87),section(32,0,18,-87,65),
    section(27,0,18,65,80),section(17,0,18,80,93),section(7,0,18,93,102),
    section(28,18,35,-86,74),section(25,35,40,-64,67),
    section(10,40,53,-44.5,-29.5),section(25,40,42.45,44,68),
  ],
};
