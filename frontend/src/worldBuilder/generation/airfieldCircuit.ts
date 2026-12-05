import { parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { airfieldScenery } from "./airfieldScenery.ts";
import { fitBendJoints } from "./bendJoints.ts";
import { colliderBox } from "./excavation.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { distance } from "./linkCurves.ts";
import { parkingStructure } from "./parkingStructure.ts";
import { roadEdges } from "./roadEdges.ts";

export type AirfieldRecipe = { levels:3|5; start:"roof"|"grid" };
export const airfieldDefault:AirfieldRecipe={levels:5,start:"roof"};

// Intersecting tangents and corner radii in metres. Leave a 12 m gap on
// the terminal straight for the junction to the spiral parking plaza.
const turns = [
  [6,-122,0], [244,-122,56], [244,100,47], [145,202,58],
  [72,202,42], [6,138,45], [-80,138,48], [-155,210,47],
  [-252,210,55], [-252,56,43], [-164,-22,40], [-164,-122,35], [-6,-122,0],
];

export function airfieldAlignment() {
  const path:V3[]=[[6,0,-122]];
  const inside=new Map<number,number>();
  function straight(x:number,z:number) {
    const [u,,v]=path.at(-1)!;
    const n=Math.ceil(Math.hypot(x-u,z-v)/13);
    for(let i=1;i<=n;i++) path.push([u+(x-u)*i/n,0,v+(z-v)*i/n]);
  }
  for(let i=1;i<turns.length-1;i++) {
    const [x,z,r]=turns[i], [u,v]=turns[i-1], [a,b]=turns[i+1];
    const start=Math.atan2(z-v,x-u), end=Math.atan2(b-z,a-x);
    const sweep=Math.atan2(Math.sin(end-start),Math.cos(end-start));
    const d=r*Math.tan(Math.abs(sweep)/2), radius=r*Math.sign(sweep);
    straight(x-d*Math.cos(start),z-d*Math.sin(start));
    const [px,,pz]=path.at(-1)!;
    const steps=Math.ceil(Math.abs(sweep)/.16);
    for(let j=1;j<=steps;j++) {
      const angle=start+sweep*j/steps;
      inside.set(path.length-1,Math.sign(sweep));
      path.push([px+radius*(Math.sin(angle)-Math.sin(start)),0,pz-radius*(Math.cos(angle)-Math.cos(start))]);
    }
  }
  straight(-6,-122);
  // Grade by travelled distance, including the S bends. The crest spans
  // the inlet. Both ends of the viaduct are tangent to the level road.
  let length=0;
  const at=path.map((p,i)=>length+=i?distance(p,path[i-1]):0);
  const entry=at[path.findIndex(([x,,z])=>z>110 && x<185)];
  const exit=at[path.findIndex(([x,,z])=>z>110 && x< -220)];
  path.forEach((p,i)=>{
    if(at[i]>entry && at[i]<exit) p[1]=9*Math.sin(Math.PI*(at[i]-entry)/(exit-entry))**2;
  });
  return {path,inside,metres:length+12};
}

function course() {
  const {path,inside}=airfieldAlignment();
  const join:V3=[0,0,-122], neighbors:[V3,V3]=[join,join];
  const roads=landscapeRoad(path,"airfield",i=>{
    const [x,y,z]=path[i];
    return z< -119?"Terminal straight":y>0?"Inlet viaduct":x>0?"Marina sweep":"Hangar bends";
  });
  fitBendJoints(roads,path,neighbors);
  const rails=roadEdges(path,11,(side,i)=>"airfield-edge-"+side+"-"+i,neighbors);
  const supports:LayoutObject[]=[];
  roads.forEach((road,i)=>{
    const [x,y,z]=path[i], side=inside.get(i);
    if (side) {
      // Reuse the fitted shoulder stripe, including its miter and slope.
      const stripe=road.parts[side>0?1:4];
      stripe.color=i%2?"#f5ebd4":"#dc5341";
      stripe.size[stripe.rise?2:0]*=4;
    }
    if (y>1 && i%3===0 && (x< -37 || x> -1)) {
      const post=colliderBox("airfield-pier-"+i,"viaduct-pier",[x,-.2,z],[2,y-.18,6.8],"#c0baab",
        -Math.atan2(path[i+1][2]-path[i-1][2],path[i+1][0]-path[i-1][0])*180/Math.PI);
      supports.push(post);
    }
  });
  const junction=colliderBox("airfield-junction","intersection",[0,-.3,-122],[12,.3,12],"#424749");
  const end=colliderBox("airfield-wall","garage-parapet",[0,0,-127.5],[12,1.05,.4],"#cc7752");
  const gate=colliderBox("airfield-start","bay-stripe",[12,.046,-122],[9,.02,1.2],"#faf6e6",90,false);
  gate.name="Airfield Circuit · start / finish";
  gate.parts=[];
  for(let row=0;row<2;row++) for(let k=0;k<16;k++)
    gate.parts.push({shape:"box",position:[(k+.5)/16-.5,.5,row/2-.25],size:[1/16,1,.5],
      color:(row+k)%2?"#fbf6e2":"#192329",solid:false});
  return [gate,junction,end,...roads,...rails,...supports];
}

export function airfieldCircuit(recipe:AirfieldRecipe=airfieldDefault):WorldLayout {
  const {levels,start}=recipe;
  if (![3,5].includes(levels) || !["grid","roof"].includes(start)) throw Error("Choose a garage height and a starting point.");
  const garage=parkingStructure({above:levels,below:0});
  // A continuous airport site replaces the small stand-alone garden.
  const plaza=garage.objects.filter(o=>!o.terrain);
  const kept=new Set(plaza.map(o=>o.id));
  const groups=garage.groups!.map(g=>({...g,objectIds:g.objectIds.filter(id=>kept.has(id))}));
  const districts=[{id:"airfield-lap",name:"Circuit and viaduct",items:course()},...airfieldScenery()];
  return parseLayout({...garage,title:"Airfield Circuit · "+levels+" decks",
    objects:[...plaza,...districts.flatMap(d=>d.items)],
    groups:[...groups,...districts.map(({id,name,items})=>({id,name,kind:"district",parentId:null,objectIds:items.map(o=>o.id)}))],
    spawns:garage.spawns!.map((spawn,i)=>({...spawn,position:start==="roof"?[-1.8,4*(levels-1),-42+12*i]:[-28-12*i,0,-119.75],
      yaw:start==="roof"?0:90}))});
}
