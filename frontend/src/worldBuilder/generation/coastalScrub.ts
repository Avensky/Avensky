import type { Planting, ShrubPlant } from "./coastalPlanting.ts";
import { plantingGround, plantingRadius, plantingTileSize } from "./coastalPlanting.ts";
import * as localSurvey from "./miniSanDiegoGeo.ts";

type Ground = ReturnType<typeof plantingGround>;
const tile = (n: number) => Math.floor(n/plantingTileSize);

// A root is anchored to its world cell for the life of an edited layout. Walking
// across a streaming boundary leaves the nearby plants in exactly the same places.
function noise(x: number, z: number) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 0x100000000;
}

export function coastalScrub(ground: Ground, flowers: Planting[],
    {landCoverAt,waterAt}: Pick<typeof localSurvey,"landCoverAt"|"waterAt"> = localSurvey) {
  const gardens = new Map<string, Planting[]>();
  for (const p of flowers) {
    const key = tile(p.x)+","+tile(p.z);
    const batch = gardens.get(key);
    if (batch) batch.push(p); else gardens.set(key,[p]);
  }
  // Retain only tiles in the requested window. Crossing the map never grows
  // permanent state, and revisiting a tile reproduces it from the same seed.
  let previous = new Map<string,ShrubPlant[]>();
  function grow(col: number, row: number) {
    const plants: ShrubPlant[]=[];
    const nearby: Planting[]=[];
    for (let c=col-1;c<=col+1;c++) for (let r=row-1;r<=row+1;r++)
      nearby.push(...gardens.get(c+","+r) ?? []);
    const divisions=5, spacing=plantingTileSize/divisions;
    for(let i=0;i<divisions;i++) for(let j=0;j<divisions;j++) {
      const u=col*divisions+i, v=row*divisions+j;
      const x=(u+.22+.56*noise(u,v))*spacing;
      const z=(v+.22+.56*noise(v,u+918))*spacing;
      const cover=landCoverAt(x,z);
      const wild=cover===10 || cover===20 || cover===30;
      // Forest, shrubland and grassland all support an understory here. Built
      // cover needs a nearby verge. Beaches, mudflats and open water stay open.
      if (!wild && (cover!==50 || !ground.atRoadMargin(x,z))) continue;
      if (waterAt(x,z)) continue;
      if (ground.islands.some(island=>Math.hypot(x-island.position[0],z-island.position[2]) < Math.max(island.size[0],island.size[2])*.5+1)) continue;
      const y=ground.surface(x,z);
      if (y===undefined || y < (wild ? 1.65 : .65)) continue;
      const patch=.5+.25*Math.sin(.083*x+.041*z)+.25*Math.sin(.058*z-.029*x);
      if (noise(u+510,v)> (wild ? .51+.43*patch : .37+.38*patch)) continue;
      const species=noise(u-765,v+312) < .23 + .21*patch ? "laurel-sumac" : "chamise";
      const size=(wild ? 1 : .8)*(.86+1.03*noise(v-612,u))*(species==="laurel-sumac" ? 1.31 : 1);
      const radius=.72*size;
      if (ground.blocked(x,y,z,radius)) continue;
      const north=ground.surface(x,z-radius), south=ground.surface(x,z+radius);
      const west=ground.surface(x-radius,z), east=ground.surface(x+radius,z);
      if ([north,south,west,east].some(h=>h===undefined || Math.abs(h-y)>radius*.72)) continue;
      if (nearby.some(p=>Math.hypot(x-p.x,z-p.z) < .82*(radius+plantingRadius(p.species,p.size)))) continue;
      plants.push({species,x,y,z,size,yaw:2*Math.PI*noise(v+125,u-47)});
    }
    return plants;
  }

  return (cx: number, cz: number, reach: number, limit: number) => {
    const current = new Map<string,ShrubPlant[]>();
    const local: {plant: ShrubPlant; distance: number}[] = [];
    for (let c=tile(cx-reach); c<=tile(cx+reach); c++) for (let r=tile(cz-reach); r<=tile(cz+reach); r++) {
      const key=c+","+r, batch=previous.get(key) ?? grow(c,r);
      current.set(key,batch);
      for (const plant of batch) {
        const distance=Math.hypot(plant.x-cx,plant.z-cz);
        if (distance>reach) continue;
        // Thin the farther vegetation by stable, spatially dispersed cells.
        const fraction=distance/reach, retain=1-.77*fraction*fraction;
        if (noise(Math.floor(plant.x),Math.floor(plant.z))<retain) local.push({plant,distance});
      }
    }
    previous=current;
    local.sort((a,b)=>a.distance-b.distance);
    return local.slice(0,limit).map(p=>p.plant);
  };
}
