// Group four 160 m regional cells in one draw batch. Render ownership is
// independent of the native 10 m collision pages and their player interests.
export const streetBlockSize = 320;
export const streetBlockReach = 832;
const extent = Math.ceil(streetBlockReach/streetBlockSize);
export const streetBlockKey = (x:number,z:number) =>
  Math.floor(x/streetBlockSize)+":"+Math.floor(z/streetBlockSize);

type Page = {key:string; x:number; z:number};
export type StreetBlock<T> = Page & {build:(full:boolean,instances:boolean)=>T};

// Store recipes, never inactive meshes. One owner emits a whole panel even
// when it straddles a cell edge. Neighbours share the original endpoint rows.
export function streetBlockIndex<Part,T>(prefix:string,draw:(parts:Part[],full:boolean,instances:boolean)=>T) {
  const buckets=new Map<string,Part[]>(), blocks=new Map<string,StreetBlock<T>>();
  function add(x:number,z:number,part:Part) {
    if(!Number.isFinite(x) || !Number.isFinite(z))throw Error("Missing street block coordinates.");
    const id=streetBlockKey(x,z);
    let parts=buckets.get(id);
    if(!parts) {
      const items:Part[]=[];
      parts=items;
      buckets.set(id,items);
      blocks.set(id,{
        key:prefix+":"+id,
        x:Math.floor(x/streetBlockSize)*streetBlockSize,
        z:Math.floor(z/streetBlockSize)*streetBlockSize,
        build:(full,instances)=>draw(items,full,instances),
      });
    }
    parts.push(part);
  }
  return {blocks,add};
}

// Keep the lamp reach (440 m) inside the detailed tier, and the longest
// plant impostor (650 m) inside the coarse tier. Hysteresis avoids rebuilding
// a block each time a parked vehicle rocks across a threshold.
export function streetBlockWindow<T>(blocks:ReadonlyMap<string,StreetBlock<T>>,instances:boolean,
    put:(key:string,data:T)=>void,drop:(key:string)=>void) {
  const active=new Map<string,boolean>();
  let cx=NaN,cz=NaN;
  function update(x:number,z:number) {
    if(!Number.isFinite(x) || !Number.isFinite(z))return;
    const px=Math.round(x/32)*32,pz=Math.round(z/32)*32;
    if(px===cx && pz===cz)return;
    const next=new Map<string,boolean>();
    const i=Math.floor(px/streetBlockSize),j=Math.floor(pz/streetBlockSize);
    // Fixed query cost even with distant cities or a teleport across the map.
    for(let di=-extent;di<=extent;di++)for(let dj=-extent;dj<=extent;dj++) {
      const page=blocks.get((i+di)+":"+(j+dj));
      if(!page)continue;
      const dx=Math.max(0,page.x-px,px-page.x-streetBlockSize);
      const dz=Math.max(0,page.z-pz,pz-page.z-streetBlockSize);
      const distance=Math.hypot(dx,dz);
      const old=active.get(page.key);
      if(distance>(old===undefined?768:streetBlockReach))continue;
      const full=distance<=(old?544:480);
      next.set(page.key,full);
      if(old!==full) {
        put(page.key,page.build(full,instances));
        active.set(page.key,full);
      }
    }
    // Install destination and replacements before releasing old owners.
    for(const key of active.keys())if(!next.has(key)) {
      drop(key);
      active.delete(key);
    }
    cx=px;cz=pz;
  }
  return {update,active:active as ReadonlyMap<string,boolean>};
}
