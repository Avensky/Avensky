import type { plantingGround } from "./coastalPlanting.ts";
import { geoGrid, landCoverAt, region, waterAt } from "./binationalGeo.ts";

export const meadowModels = ["SwampGrass02", "GrassBigDetail01", "WormwoodFlowerDetail01"] as const;
export type MeadowModel = typeof meadowModels[number];
export const meadowPath = (name: MeadowModel) => "/models/nature/swamp-forest/" + name + ".glb";
export const meadowCell = 8;
export type MeadowPlant = { x:number; y:number; z:number; yaw:number; size:number; straw:number; model:MeadowModel };

// Test just the WorldCover cells touched by the view. Most urban windows
// can skip the private models and the entire fine-grained planting pass.
export function nearMeadow(x:number, z:number, reach:number) {
  const {west,north}=region.bounds,{dx,dz,columns,rows}=geoGrid;
  const right=Math.min(columns-1,Math.floor((x+reach-west)/dx));
  const bottom=Math.min(rows-1,Math.floor((z+reach-north)/dz));
  for(let i=Math.max(0,Math.floor((x-reach-west)/dx));i<=right;i++)
    for(let j=Math.max(0,Math.floor((z-reach-north)/dz));j<=bottom;j++)
      if(landCoverAt(west+(i+.5)*dx,north+(j+.5)*dz)===30)return true;
  return false;
}

function sample(i:number,j:number,salt:number) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + salt | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

export function regionalMeadow(ground: Pick<ReturnType<typeof plantingGround>, "surface"|"blocked">) {
  let previous = new Map<string,MeadowPlant[]>();
  function grow(col:number,row:number) {
    const plants:MeadowPlant[]=[];
    const divisions=9, step=meadowCell/divisions;
    for(let i=col*divisions;i<(col+1)*divisions;i++) for(let j=row*divisions;j<(row+1)*divisions;j++){
      const x=(i+.12+.76*sample(i,j,17))*step, z=(j+.12+.76*sample(i,j,917))*step;
      if(!nearMeadow(x,z,0) || waterAt(x,z)) continue;
      const patch=.5+.25*Math.sin(.21*x+.28*z)+.25*Math.sin(.55*z-.16*x);
      if(sample(i,j,523)>.28+.7*patch) continue;
      const y=ground.surface(x,z);
      if(y===undefined || y<1.65) continue;
      const kind=sample(i,j,312);
      const model=meadowModels[kind<.32 ? 0 : kind<.91 ? 1 : 2];
      const size=(.26+.35*sample(i,j,851))*(.89+.34*patch)*(model===meadowModels[0] ? .84 : 1);
      // Conservative enclosing radii for the three metre-scaled source meshes.
      const radius=size*(model===meadowModels[0]?2.4:model===meadowModels[1]?1.75:1.0);
      if(ground.blocked(x,y,z,radius)) continue;
      const edges=[ground.surface(x-radius,z),ground.surface(x+radius,z),
        ground.surface(x,z-radius),ground.surface(x,z+radius)];
      if(edges.some(h=>h===undefined || Math.abs(h-y)>.32*radius)) continue;
      const straw=.5+.23*Math.sin(x*.14+z*.09)+.17*Math.cos(z*.23)+.1*sample(i,j,281);
      plants.push({x,y,z,size,model,straw,yaw:Math.PI*2*sample(i,j,69)});
    }
    return plants;
  }

  // Reuse adjacent tiles and discard the old window on a teleport.
  return function* collect(cx:number,cz:number,reach:number,limit:number) {
    const current=new Map<string,MeadowPlant[]>(), local:{plant:MeadowPlant; d:number}[]=[];
    const cell=(v:number)=>Math.floor(v/meadowCell);
    // Carry partially generated tiles into the next window when the camera
    // moves before a cold load finishes. Never retain more than one window.
    const prior=previous;
    previous=current;
    for(let c=cell(cx-reach);c<=cell(cx+reach);c++) for(let r=cell(cz-reach);r<=cell(cz+reach);r++){
      const key=c+","+r, plants=prior.get(key) ?? grow(c,r);
      current.set(key,plants);
      for(const plant of plants){
        const d=(plant.x-cx)**2+(plant.z-cz)**2;
        if(d<reach**2 && sample(Math.floor(plant.x*8),Math.floor(plant.z*8),66)<1-.94*d/reach**2) local.push({plant,d});
      }
      yield;
    }
    return local.sort((a,b)=>a.d-b.d).slice(0,limit).map(p=>p.plant);
  };
}
