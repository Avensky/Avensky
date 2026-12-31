import { emptyLayout, parseLayout, type LayoutGroup, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import type { MapDocument } from "../document/mapDocument.ts";
import { scopeChildren } from "../document/layoutScopes.ts";
import { validateValley, type ValleyRecipe } from "../document/valleyProfile.ts";
import { colliderBox } from "./excavation.ts";
import { lakeAster, landscapeRoad, type LakeRecipe } from "./lakeAster.ts";
import { parkPond, type PondKind } from "./parkPond.ts";
import { waterfrontDistrict, waterfrontNames, type WaterfrontStyle } from "./waterfrontDistrict.ts";
import { riverValley } from "./riverValley.ts";
import { placeLandscape, sides } from "./landscapePlacement.ts";
import { linkDistricts } from "./districtLink.ts";
import { isMooredMarinaBoat } from "../props/sceneryDetail.ts";

export type ChunkRecipe = {kind:"waterfront";style:WaterfrontStyle;seed:number;includeParking?:boolean} | {kind:"city";seed:number;blocks:2|3} |
  {kind:"pond";style:PondKind} | {kind:"lake";settings:LakeRecipe} | {kind:"river";settings:ValleyRecipe};
export type ChunkPlan = {version:1;recipe:ChunkRecipe;side:typeof sides[number];anchor:string|null;connect:boolean};

// Only accept generator parameters. No arbitrary meshes, URLs or instructions.
export function readChunkPlan(text:string):ChunkPlan {
  if(text.length>8192) throw Error("Use one chunk plan under 8 KB.");
  const p:ChunkPlan=JSON.parse(text);
  if(p?.version!==1 || !sides.includes(p.side) || typeof p.connect!=="boolean" ||
    (p.anchor!==null && (typeof p.anchor!=="string" || !/^[\w-]{1,96}$/.test(p.anchor))))
    throw Error("Check the plan version, anchor, direction and connection.");
  const recipe=p.recipe;
  if (recipe?.kind==="pond") {
    if (recipe.style!=="duck" && recipe.style!=="park") throw Error("Choose a duck pond or park pond.");
  } else if (recipe?.kind==="river") validateValley(recipe.settings);
  else {
    const seed=recipe?.kind==="lake"?recipe.settings?.seed:recipe?.seed;
    if (!Number.isSafeInteger(seed) || seed<0 || seed>4294967295) throw Error("Choose a whole seed from 0 to 4294967295.");
    if (recipe.kind==="city") {
      if (![2,3].includes(recipe.blocks)) throw Error("Choose a 2 × 2 or 3 × 3 city grid.");
    } else if (recipe.kind==="waterfront") {
      if (!Object.hasOwn(waterfrontNames, recipe.style)) throw Error("Choose a listed waterfront style.");
      if (recipe.includeParking !== undefined && typeof recipe.includeParking !== "boolean")
        throw Error("Visitor parking must be enabled or disabled.");
      if (recipe.includeParking && recipe.style !== "yacht-basin" && recipe.style !== "marina-cove")
        throw Error("Choose a marina style for visitor parking.");
    } else if (recipe.kind!=="lake" || !["sparse","dense"].includes(recipe.settings.forest) || !["hills","peaks"].includes(recipe.settings.relief))
      throw Error("Choose a city, lake, pond, river or waterfront recipe.");
  }
  return p;
}

export function cityGrid(seed:number,blocks:2|3) {
  const span=64, half=span*blocks/2, width=2*half+30;
  const objects:LayoutObject[]=[colliderBox("foundation","coastal-land",[0,-16,0],[width,15.78,width],"#687766")];
  objects[0].name="District foundation";
  const groups:LayoutGroup[]=[];
  let state=seed>>>0;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<=blocks;i++) for(const axis of [0,2]) {
    const points=Array.from({length:blocks+1},(_,j):V3=>axis===0 ? [i*span-half,0,j*span-half] : [j*span-half,0,i*span-half]);
    objects.push(...landscapeRoad(points,"street-"+axis+"-"+i,()=>(axis===0?"Avenue ":"Street ")+(i+1)));
  }
  groups.push({kind:"district",id:"streets",parentId:null,name:"Street grid",objectIds:objects.map(o=>o.id)});
  for(let x=0;x<blocks;x++) for(let z=0;z<blocks;z++) {
    const id="block-"+x+"-"+z,cx=(x+.5)*span-half,cz=(z+.5)*span-half;
    const lot=colliderBox(id+"-lot","harbor-forecourt",[cx,-.24,cz],[50,.29,50],"#928c7f");
    lot.name="Paved lot";
    const pieces=[lot];
    for(const side of [-1,1]) {
      const building=colliderBox(id+"-shop-"+side,"coastal-building",[cx+side*12,.05,cz+4],
        [14+rand()*4,7+Math.floor(rand()*5)*3,22+rand()*8],side<0?"#bbab94":"#929d9e");
      building.name=side<0?"Corner shop":"Commercial building";
      pieces.push(building);
    }
    objects.push(...pieces);
    groups.push({id,name:"Block "+String.fromCharCode(65+x)+(z+1),kind:"district",parentId:null,objectIds:pieces.map(o=>o.id)});
  }
  return parseLayout({...emptyLayout("coastal_district"),title:"City grid · "+seed,objects,groups,ground:false,repeat:false,
    spawns:[{id:"spawn-red-1",team:"red",position:[-half+16,0,-half+2],yaw:90},
      {id:"spawn-blue-1",team:"blue",position:[half-16,0,half-2],yaw:-90}]});
}

export function generateChunk(recipe:ChunkRecipe) {
  if (recipe.kind==="waterfront") return waterfrontDistrict(recipe.style, recipe.seed, recipe.includeParking);
  if (recipe.kind==="pond") return parkPond(recipe.style);
  if (recipe.kind==="city") return cityGrid(recipe.seed,recipe.blocks);
  if (recipe.kind==="river") return riverValley(recipe.settings);
  return lakeAster(recipe.settings);
}

// The UI and machine-authored plans share one non-mutating preview boundary.
export function previewChunk(base:WorldLayout,plan:ChunkPlan,map?:MapDocument|null) {
  const {recipe,side,anchor,connect}=readChunkPlan(JSON.stringify(plan));
  const districts=scopeChildren(base,null);
  if (anchor && !districts.some(g=>g.id===anchor)) throw Error("Choose an existing district.");
  const source = generateChunk(recipe);
  const rows = source.groups?.filter(group => group.parentId === "waterfront-slips");
  let moorings = null;
  if (rows?.length) {
    const boats = new Set(source.objects.filter(isMooredMarinaBoat).map(object => object.id));
    const slipBoats = rows.reduce((total, row) => total + row.objectIds.filter(id => boats.has(id)).length, 0);
    moorings = { docks:rows.length, slipBoats, sideTies:boats.size - slipBoats };
  }
  const placement = {...placeLandscape(base,source,side,map,anchor), moorings};
  const from=anchor??districts[0]?.id;
  if (!from || !connect) return {...placement,link:null,reason:""};
  try {
    const link=linkDistricts(placement.doc,from,placement.id,true);
    const doc=link.doc;
    return {...placement,doc,link,reason:"",omitted:placement.omitted+link.removed,
      live:doc.objects.length<=2048 && new TextEncoder().encode(JSON.stringify({...map,authored_layout:doc})).length<=2*1024*1024};
  } catch(e) {
    return {...placement,link:null,reason:e instanceof Error?e.message:"Cannot join these roads."};
  }
}
