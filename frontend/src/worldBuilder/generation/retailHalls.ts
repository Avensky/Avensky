import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

export const retailHalls = [
  { id: "north-market-galleria", name: "North Market Galleria", width: 38, height: 11.5, depth: 27, brick: "#a26752", trim: "#d3bc98" },
  { id: "west-arcade-hall", name: "West Arcade Hall", width: 49, height: 13, depth: 25, brick: "#697b82", trim: "#d5cdac" },
] as const;

// Physical shells include a roof, floor and all four elevations, so a hall can
// be rotated or moved out of its block. Trim and glass share the shell's damage ID.
export const retailPieces: Piece[] = retailHalls.map(hall => {
  const {width:w, height:h, depth:d, brick, trim} = hall;
  const parts:LayoutPart[] = [];
  const add = (x:number, y:number, z:number, a:number, b:number, c:number, color:string, solid=false) => {
    parts.push({shape:"box", position:[x/w,y/h,z/d], size:[a/w,b/h,c/d], color, solid});
  };
  const roof = h * .68, front = d/2 - 2.3, back = -d/2, span = front - back;
  add(0,.12,-1.15,w,.24,span,trim,true);
  add(0,roof/2,back+.16,w,roof,.32,brick,true);
  for (const side of [-1,1]) {
    add(side*(w/2-.16),roof/2,-1.15,.32,roof,span,brick,true);
    add(side*(w/2-.18),1.15,-1.15,.39,1.75,span,"#71685e");
  }
  add(0,roof/2,front,w,roof,.28,brick,true);
  add(0,roof,-1.15,w,.4,span,"#525c60",true);
  // A high glazed lantern breaks the long roof silhouette.
  const lantern = hall.id === "north-market-galleria" ? w*.38 : w*.62;
  add(0,(roof+h)/2-.1,-1,lantern,h-roof,6.3,"#668c96",true);
  add(0,h-.18,-1,lantern+.46,.36,6.8,trim,true);
  for (let i=0;i<=6;i++)
    add(lantern*(i/6-.5), (roof+h)/2,2.22,.16,h-roof,.18,trim);
  // Alternating storefront glass and transoms, a canopy and recessed-looking
  // paired entrance doors. Only the structural wall carries facade collision.
  const bays = hall.id === "north-market-galleria" ? 8 : 10;
  const module = (w-1.5)/bays;
  for (let i=0;i<bays;i++) {
    const x=(i+.5-bays/2)*module;
    add(x,2.55,front+.19,module-.24,4.35,.16,"#5c838d");
    add(x,3.7,front+.31,module-.24,.1,.12,trim);
    add(x,2.55,front+.32,.12,4.35,.12,"#495659");
    add(x,.48,back-.045,module-.45,.32,.1,"#685c51");
  }
  for(const x of [-w*.40,-w*.14,w*.14,w*.40])
    add(x,2.47,front+1.80,.22,4.94,.25,trim,true);
  add(0,5,front+1.08,w+.1,.28,2.55,trim,true);
  add(0,6.5,front+.23,w*.72,1.75,.25,"#284749");
  for(const side of [-1,1]) {
    add(side*(w*.34),roof+.52,back+3.7,3.2,1.04,2.5,"#909b96");
    add(side*(w*.34),roof+1.1,back+3.7,2.9,.16,2.2,"#495658");
  }
  return {id:hall.id,label:hall.name,category:"buildings",collection:"Three Cities retail",
    description:"Independent shopping hall with glazed storefronts, canopy, clerestory and closed shell.",
    size:[w,h,d] as V3,color:brick,parts,
    destruction:{enabled:true,hp:1500,smallArms:0,cannon:1,bomb:1.5,rubble:"clear"}};
});
