import type { LayoutObject, LayoutPart, V3 } from "../document/layoutDocument.ts";

// Reconstruct only the repeated visual markings of compact regional runways.
// Legacy layouts with explicit paint, user objects and all support slabs survive.
export function runwayParts(item: LayoutObject): LayoutPart[] {
  if (item.piece !== "runway" || !/^regional-runway-(?:san|myf|sdm|tij)$/.test(item.id) ||
      item.parts.length !== 1) return item.parts;
  const strip = { ...item, parts: item.parts.slice() };
  const [width, , length] = strip.size;
  function detail(o: LayoutObject, center: V3, size: V3, color: string) {
    o.parts.push({shape:"box",position:center.map((v,i)=>v/o.size[i]) as V3,
      size:size.map((v,i)=>v/o.size[i]) as V3,color,solid:false});
  }
  const white="#eeeece";
  for (const side of [-1,1]) {
    detail(strip,[side*(width/2-1),.255,0],[.32,.025,length-4],white);
    for (let lane=-3;lane<=3;lane++) if(lane) detail(strip,[lane*2.5,.255,side*(length/2-15)],[1.1,.025,13],white);
    for (let i=-6;i<=6;i++) detail(strip,[side*(width/2-.35),.29,i*(length-6)/12],[.6,.1,.65],i===-6||i===6?"#82e0aa":"#eee2b9");
  }
  for(let i=-4;i<=4;i++) detail(strip,[0,.255,i*length/12],[.65,.025,length/25],white);
  return strip.parts;
}
