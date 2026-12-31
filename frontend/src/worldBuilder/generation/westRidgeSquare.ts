import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { signParts } from "./buildingSigns.ts";
import {excavationRun} from "./excavationProfile.ts";
import { colliderBox } from "./excavation.ts";
import { geoRoads } from "./geoRoads.ts";
import type { StreetGraph } from "./geoStreets.ts";
import type { landSurvey } from "./landSurvey.ts";
import { placePiece, publicBuilding } from "./waterfrontCivics.ts";

export const blockDepth = 78;

// Reuse the fitted commercial shells from the native Three Cities C2-B2 block.
// Their measured collision and optional art share the same catalog transform.
const frontages = [
  ["laundromat","West Ridge Laundromat","commercial-laundromat",-1,50,.8274],
  ["bookstore","West Ridge Bookstore","commercial-bookstore-b",-1,21,1],
  ["corner-shops","Ridge Corner Shops","commercial-com-low-01-2x2-level-1",1,50,1],
  ["market","Library Square Market","commercial-com-low-01-2x3-level-1",1,21,1],
] as const;

export function ridgeSquare(west: number, east: number, front: number, y: number, floor: ReturnType<typeof landSurvey>, approaches:LayoutObject[]) {
  const back = front-blockDepth, center = (west+east)/2;
  const roads=approaches.filter(o=>o.piece==="excavated-road" && o.position[2]<front+75)
    .map(o=>excavationRun(o)!);
  // Feather the fill into the old park at its southern face. Keep a measured
  // trench beneath both approach pavements where they climb onto the terrace.
  const xs=[west-30,west-19,west-9];
  for (let x=west-5;x<east+8;x+=4) xs.push(x);
  xs.push(east+9,east+19,east+30);
  const zs=[back-32,back-19,back-9,front+7];
  for (let z=front+9;z<front+62;z+=4) zs.push(z);
  const rows=zs.map(z=>xs.map((x):V3=>{
    const rim=Math.min(1, Math.max(0,(west-9-x)/21,(x-east-9)/21,(back-9-z)/23,(z-front-9)/51));
    const t=rim*rim*(3-2*rim);
    let h=(y-.35)*(1-t)+((floor(x,z) ?? y-2)-.05)*t;
    if (z>front+6) for (const {a,b} of roads) {
      const dx=b[0]-a[0],dz=b[2]-a[2],len2=dx*dx+dz*dz;
      const u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/len2));
      const gap=Math.hypot(x-a[0]-u*dx,z-a[2]-u*dz);
      if (gap<13) h=Math.min(h,a[1]+(b[1]-a[1])*u-.65);
    }
    return [x,h,z];
  }));
  const ground=terrainPatch("west-ridge-terrace","Library Square terrace",rows,"#82906c","terrain-grid","grass");
  const graph: StreetGraph = { origin:[0,0], nodes:[[west,front],[east,front],[west,back],[east,back]],
    edges:[{a:0,b:1,name:"Library Square"}, {a:0,b:2,name:"Reading Room Lane"},
      {a:2,b:3,name:"West Ridge Service Lane"}, {a:3,b:1,name:"Market Lane"}], blocks:[] };
  const streets = geoRoads(graph,{height:()=>y,stations:[],groundHeight:()=>y-.18,items:[]});
  for (const [i,pieces] of streets.objectsByEdge.entries()) {
    for (const piece of pieces) {
      piece.id = piece.id.replace("geo-"+i+"-0",["west-ridge-square","west-ridge-reading","west-ridge-service","west-ridge-market-lane"][i]);
    }
  }
  for (const [i,apron] of streets.junctions.entries()) apron.id="west-ridge-junction-"+i;
  const network=[ground,...streets.roads,...streets.walks,...streets.junctions];
  const plaza: LayoutObject[]=[];
  function paving(id:string,name:string,x:number,z:number,w:number,d:number,base:number,top:number,color:string) {
    const piece=colliderBox("west-ridge-"+id,"sidewalk",[x,base,z],[w,top-base,d],color);
    piece.name=name;
    plaza.push(piece);
  }
  paving("lot","Library Square lot",center,(back+front)/2,east-west-16,blockDepth-16,y-.21,y+.08,"#b9ac96");
  paving("courtyard","Library reading courtyard",center,front-15.3,36,14.6,y+.06,y+.12,"#d2bd9c");
  paving("promenade","Library pedestrian entrance walk",center,front-13.55,4,11.2,y+.08,y+.14,"#dfcfad");
  paving("library-entrance","West Ridge Library doorstep",center,front-20,4.8,2,y+.09,y+.15,"#ece3c9");
  const library=colliderBox("west-ridge-library","waterfront-library",[center,y+.08,front-27],[25.2,7.6,16],"#ded3b9");
  library.name="West Ridge Library";
  library.parts=[];
  publicBuilding(library,"waterfront-library");
  const sign = colliderBox("west-ridge-library-sign", "building-sign",
    [center, library.position[1] + 4.325, library.position[2] + 5.865],
    [21.17, 1.55, .28], "#194b40", library.yaw, false);
  sign.name = "West Ridge Library entrance sign";
  sign.parts = signParts("WEST RIDGE LIBRARY", sign.size[0], sign.size[1]);
  plaza.push(library, sign);
  for (const [key,name,asset,side,setback,scale] of frontages) {
    const ref="prefab-"+asset;
    const store=placePiece("west-ridge-"+key,ref,[center+side*34,y+.08,front-setback],-side*90,scale);
    store.model=structuredClone(pieceById(ref)!.model!);
    store.name=name;
    plaza.push(store);
  }
  for (const side of [-1,1]) {
    const suffix=side<0?"west":"east";
    const p=(x:number,z:number):V3=>[center+side*x,y+.12,front-z];
    plaza.push(placePiece("west-ridge-table-"+suffix,"harbor-table",p(11,15)),
      placePiece("west-ridge-chair-in-"+suffix,"harbor-chair",p(9.65,15),90*side),
      placePiece("west-ridge-chair-out-"+suffix,"harbor-chair",p(12.35,15),-90*side),
      placePiece("west-ridge-lamp-"+suffix,"harbor-lamp",p(15,19),90*side),
      placePiece("west-ridge-bin-"+suffix,"harbor-bin",p(15,10)));
    for (const [i,setback] of [34,62].entries()) {
      plaza.push(placePiece("west-ridge-tree-"+suffix+"-"+i, i?"stage-tree-birch-1":"stage-tree-maple-2",
        [center+side*14,y+.08,front-setback],side*37,.57));
    }
  }
  return { network,plaza };
}
