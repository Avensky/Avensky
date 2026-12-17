import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import type { PassRecipe } from "./mountainPass.ts";
import { half } from "./passParking.ts";
import { railChord } from "./roadEdges.ts";

const north=392, south=-150, landing=-220;
export const summitSplit=52;
const arcSteps=32, turnSteps=14;
const sample=<T>(count:number,at:(t:number)=>T)=>Array.from({length:count+1},(_,i)=>at(i/count));
const ease=(t:number)=>Math.sin(Math.PI/2*Math.max(0,Math.min(1,t)))**2;
const arc=(angle:number,r:number,y:number):V3=>[-90+r*Math.cos(angle),y,north+r*Math.sin(angle)];
const turn=(angle:number,r:number,y:number):V3=>[-110-r*Math.cos(angle),y,south-r*Math.sin(angle)];

/** The plan, lane graph and ground all sample the same route. Keep the
 * city socket and garage cross aisle fixed across seeds and biomes. */
export function summitPath(seed:number,biome:PassRecipe["biome"]) {
  const phase=((Math.imul(seed,1664525)+1013904223)>>>0)/4294967296*2*Math.PI;
  const crest=biome==="hills"?19:31+3*Math.sin(phase);
  const bend=sample(arcSteps,t=>arc(Math.PI*t,90,9*ease(t)));
  // Include the river, portal and city breaks in the bank rows. No
  // interpolated shoulder can cut across a valley or the tunnel roof.
  const stations=[north,342,330,280,220,85,25,south];
  const zs=[north,...[6,2,6,7,16,7,20].flatMap((n,i)=>
    sample(n,t=>stations[i]+t*(stations[i+1]-stations[i])).slice(1))];
  const ridge=zs.map((z):V3=>{
    const t=(north-z)/(north-south);
    const wave=Math.sin(Math.PI*t)**2;
    const x=-180+wave*(22*Math.sin(4*Math.PI*t+phase)+9*Math.sin(7*Math.PI*t-phase));
    return [x,9*(1-ease(t))+wave*(crest-4.5),z];
  });
  const runout=sample(turnSteps,t=>turn(Math.PI*t/2,70,0));
  runout.push(...sample(9,(t):V3=>[-110+91*t,0,landing]).slice(1),[-half,0,landing]);
  return {bend,ridge,runout};
}

export function summitTrail(recipe:PassRecipe,green:string,bankHeight:(x:number,z:number)=>number) {
  const {bend,ridge,runout}=summitPath(recipe.seed,recipe.biome);
  const trail:LayoutObject[]=[], ground:LayoutObject[]=[];
  const sections:V3[][]=[];
  const sand=recipe.biome==="desert";
  function patch(id:string,rows:V3[][],name?:string) {
    const item=terrainPatch(id,name??"Summit hillside",rows,name?(sand?"#dbb272":"#986c4c"):green,
      "terrain-grid",name?(sand?"sand":"dirt"):(sand?"dirt":"grass"));
    if(name) {
      item.terrain!.trail=true;
      trail.push(item);
      sections.push(...rows.slice(sections.length?1:0));
    } else ground.push(item);
  }
  // Facing west at the crest, the left edge of the ribbon is the
  // smaller radius. Rows wind in the same direction for both turns.
  const radial=bend.map(([,h],i)=> (r:number,y=h)=>arc(Math.PI*i/arcSteps,r,y));
  const corner=runout.slice(0,turnSteps+1).map((_,i)=>(r:number,y=0)=>turn(Math.PI*i/turnSteps/2,r,y));
  patch("summit-bend",radial.map(at=>[at(85),at(90),at(95)]),sand?"Mesa Bend":"Pine Bend");
  const along=ridge.map(([x,h,z])=>(d:number,y=h):V3=>[x-d,y,z]);
  const traverse=along.map(at=>[at(-5),at(0),at(5)]);
  // The traverse is longer than one 512 m editor piece. Start the last
  // approach early, keeping the three GPS destinations evenly distributed.
  const split=summitSplit;
  patch("summit-ridge",traverse.slice(0,split+1),sand?"Sandstone Ridge":"Summit Overlook");
  patch("summit-runout",[...traverse.slice(split),...corner.slice(1).map(at=>[at(65),at(70),at(75)]),
    ...runout.slice(turnSteps+1).map(([x])=>[-215,-220,-225].map((z):V3=>[x,0,z]))],
    sand?"Dune Run":"River Descent");

  // Share each edge with the adjacent bank. The inner shoulder eases
  // into the original valley, retaining its tunnel roof and river cut.
  function inner([x,h,z]:V3) {
    const xs=[0,4,20,40,60,80].map(d=>x+d);
    xs.push(...sample(7,t=>x+80+(-91-x)*t).slice(1));
    return xs.map((u):V3=>{
      const blend=ease((u-x-4)/55);
      const bank=bankHeight(-u,z);
      const y=bank>0 ? bank*(1-ease((z-north+42)/42))*ease((z+215)/40) : bank;
      return [u,h+(y-h)*blend,z];
    });
  }
  const relief=recipe.biome==="hills"?24:73;
  const offsets=[0,4,12,24,40,55];
  function outer(at:(r:number,y:number)=>V3,r:number,h:number,scale=1) {
    return offsets.map(d=>{
      const p=at(r+d,h);
      p[1]+=ease((d-4)/51)*scale*relief*(1+.28*Math.sin(p[0]*.061+p[2]*.035)+.15*Math.cos(p[2]*.082));
      return p;
    });
  }
  const top=radial.map(at=>[5,25,45,65,81,85].map(r=>{
    const p=at(r);
    p[1]*=1-ease((81-r)/55);
    return p;
  }));
  patch("summit-bowl",top);
  const core=top.map(row=>row[0]);
  const mid=arcSteps/2;
  patch("summit-meadow",[core.slice(0,mid+1),[[-90,0,north],...core.slice(mid+1).reverse()]]);
  patch("summit-skyline",radial.map((at,i)=>outer(at,95,bend[i][1],ease(i/6))));
  for (const [i,rows] of [along.slice(0,33),along.slice(32)].entries()) {
    patch("summit-west-"+i,rows.map(at=>outer(at,5,at(0)[1])));
    patch("summit-east-"+i,rows.map(at=>inner(at(-5)).reverse()));
  }
  patch("summit-cut",corner.map(at=>inner(at(65)).reverse()));
  patch("summit-spur",corner.map(at=>outer(at,75,0)));
  patch("summit-terrace",runout.slice(turnSteps,-1).map(([x])=>
    outer((r,y)=>[x,y,landing-r],5,0,ease((-19-x)/60))));
  const path=sections.map(row=>row[1]);
  // Interpolate the actual cross sections. A perpendicular offset from
  // the centerline would float above the grade on the winding traverse.
  function guard(column:0|2,first:number,end:number) {
    const edge=sections.map(row=>row[1].map((v,i)=>v+.9*(row[column][i]-v)) as V3);
    for(let i=first;i<end;i++)
      trail.push(railChord("summit-edge-"+column+"-"+i,edge[i],edge[i+1]));
  }
  guard(0,4,arcSteps+ridge.length-1+turnSteps);
  guard(2,4,arcSteps);
  const gate=colliderBox("summit-start","bay-stripe",[0,.012,-200],[10.8,.02,.55],"#fff7d1",0,false);
  gate.name="Summit Ridge Loop · start / finish";
  trail.push(gate);
  const clear=(x:number,z:number)=>path.every(([u,,v])=>(x-u)**2+(z-v)**2>19**2);
  const stations=[...ridge.map(p=>p[2]),...corner.slice(1).map(at=>at(65)[2])].reverse();
  return {ground,trail,clear,stations};
}
