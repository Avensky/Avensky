import { parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { podiumParking } from "./parkingStructure.ts";
import { downtownRoads } from "./downtownRoads.ts";
import { downtownBlocks } from "./downtownBlocks.ts";

export type DowntownRecipe={below:1|2; start:"grid"|"garage"; seed:number};
export const downtownDefault:DowntownRecipe={below:2,start:"garage",seed:41};

function cityGround() {
  const items:LayoutObject[]=[];
  function fill(id:string,left:number,right:number,near:number,far:number,y=-.12) {
    items.push(terrainPatch("land-"+id,id,[near,far].map(z=>[[left,y,z],[right,y,z]]),
      "#83897d","terrain-grid","firm"));
  }
  // Keep the garage's own courtyard and basement cut. The second opening
  // is a 16 m trench with a lid only between the two portal faces.
  fill("west",-330,-70,-214,186);
  fill("south",-70,70,-214,-116);
  fill("east",70,208,-214,186);
  fill("garden",-70,70,70,186);
  fill("north",-330,-70,186,390);
  fill("market",-70,208,186,390);
  fill("port",224,372,-214,186);
  fill("wharf",224,372,186,390);
  fill("entry",208,224,-214,-82);
  fill("exit",208,224,254,390);
  fill("plaza",208,224,38,134);
  return items;
}

export function downtownCircuit(recipe:DowntownRecipe=downtownDefault):WorldLayout {
  const {seed,below,start}=recipe;
  if (!Number.isInteger(seed) || seed<0 || seed>0xffffffff || (start!=="grid" && start!=="garage"))
    throw Error("Choose a valid neighborhood seed and starting point.");
  const base=podiumParking(below);
  const districts=[...downtownRoads(),{id:"city-ground",name:"Street level",items:cityGround()},...downtownBlocks(seed)];
  return parseLayout({...base,title:"Downtown Circuit · "+seed,
    objects:[...base.objects,...districts.flatMap(d=>d.items)],
    groups:[...base.groups!,...districts.map(({id,name,items})=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)}))],
    spawns:base.spawns!.map((spawn,i)=>({...spawn,
      position:start==="grid"?[-30-i*12,0,-119.84] as V3:[-1.76,-4*below,-42+i*12] as V3,yaw:start==="grid"?90:0}))});
}
