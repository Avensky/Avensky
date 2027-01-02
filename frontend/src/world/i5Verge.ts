import { groundAt, type roadRows } from "./bayGround.ts";
import type { BufferGeometry } from "three";
import { attachVerge, type PlantPlacement } from "./palmPlacements.ts";
import beds from "./i5Verge.json" with { type:"json" };

type Rows = ReturnType<typeof roadRows>;
type Layer = { layer:number; geometry:BufferGeometry };

// Stable sites from the GIS pass. Neither the camera nor the tile origin
// seeds a bed. Each accepted root belongs to one 160 m cell.
const cell=(v:number)=>Math.floor(v/160);
const cells=new Map<string,number[][]>();
for(const site of beds) {
  const key=cell(site[5])+"/"+cell(site[6]);
  const group=cells.get(key)??[];
  group.push(site);
  cells.set(key,group);
}

function supportsRoad(rows:Rows,x:number,z:number) {
  for(const d of [-5,0,5]) {
    const bands=rows.get(Math.round(z)+d);
    const road=bands?.find(b=>!b.overlap && b.hi-b.lo>=12 && b.hi-b.lo<=46 &&
        x>=b.lo-1 && x<=b.hi+1);
    if(!bands || !road)return false;
    const level=(road.left+road.right)/2;
    // Hold the whole section at stacked approaches, even when the upper
    // deck stops short of an individual root. Check both carriageways.
    if(bands.some(b=>b!==road && b.hi>=x-38 && b.lo<=x+38 &&
      (b.overlap || Math.abs((b.left+b.right)/2-level)>2.5)))return false;
  }
  return true;
}

export function i5Verge(layers:Layer[],cx:number,cz:number,rows:Rows,earth:BufferGeometry[]) {
  const plants:PlantPlacement[]=[];
  // Cover the full 225 m low-plant range plus camera snap and fade margin.
  for(let i=cell(cx-272);i<=cell(cx+272);i++)for(let j=cell(cz-272);j<=cell(cz+272);j++){
    const sites=cells.get(i+"/"+j);
    if(!sites)continue;
    for(const [side,station,slot,roadX,roadZ,x,z,level] of sites) {
      if(Math.abs(x-cx)>272 || Math.abs(z-cz)>272 || !supportsRoad(rows,roadX,roadZ))continue;
      // Every level must clear the bed. An asphalt ramp or overpass above
      // the sampled terrain is still a reason to leave a break.
      let blocked=false;
      for(let r=Math.floor(z-5);r<=Math.ceil(z+5);r++)
        if(rows.get(r)?.some(b=>b.hi>=x-5 && b.lo<=x+5)){blocked=true;break;}
      if(blocked)continue;
      const y=groundAt(earth,x,z);
      if(!(y>.5 && Math.abs(y-level)<1.5))continue;
      if(![[.7,0],[-.7,0],[0,.7],[0,-.7]].every(([u,v])=>
        Math.abs(groundAt(earth,x+u,z+v)-y)<.38))continue;
      const seed=(Math.imul(station+side,73856093)^Math.imul(slot+1,1640531527))>>>0;
      const height=.55+.38*((seed%97)/96);
      plants.push({x,y,z,height,radius:.82*height,yaw:seed*(2*Math.PI/4294967296),
        kind:slot%3===0 ? "bush" : "flower"});
    }
  }
  if(plants.length)attachVerge(layers,plants);
  return layers;
}
