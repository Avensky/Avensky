// Offline only. Use the installed room's complete 10 m cuts, including
// dependency faces. No source triangles, private assets or camera state
// enter the published fixture list.
import { closeSync, fstatSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { bayStreetFurniture } from "./src/world/bayStreetFurniture.ts";
import { loganScenery } from "./src/world/loganScenery.ts";
import { plantPlacements } from "./src/world/palmPlacements.ts";
import { onCaysBay, trimCaysBayLayers } from "./src/world/caysBaySurface.ts";
import { strandFootprint } from "./src/world/strandFootprint.ts";
import { onPalmRainbow, palmRainbow } from "./src/world/palmRainbow.ts";
import { palmLampSites } from "./src/world/palmAvenue.ts";
import { roadSigns } from "./src/world/roadSigns.ts";
import { signalParts } from "./src/world/californiaSignals.ts";
import { strandSignalPlans } from "./src/world/strandSignals.ts";
import rainbow from "../avenlab-server/src/world/rainbowFixtures.json" with {type:"json"};

// Rebuild with the cell boundaries shifted by half a cell and the
// neighbour order reversed. This mode must reproduce the normal output.
const verifySeams=process.argv.includes("--verify-seams");
if(verifySeams && process.argv.includes("--write"))throw Error("Verify the existing inventory without --write");
const shift=verifySeams ? 80 : 0;
const grid=value=>Math.floor((value-shift)/160);
const origin=index=>index*160+shift;

// Index offsets first. Read only the active strips back into memory.
const file=openSync(process.argv[2],"r"),length=fstatSync(file).size;
const hash=createHash("sha256"),cache=Buffer.alloc(1<<20);
let base=-1;
function page(start,size){
  if(base<0 || start<base || start+size>base+cache.length){
    base=start;
    const n=readSync(file,cache,0,cache.length,base);
    if(n<size)throw Error("Short read");
  }
  return cache.subarray(start-base,start-base+size);
}
for(let pos=0;pos<length;pos+=cache.length)hash.update(page(pos,Math.min(cache.length,length-pos)));
const collision=hash.digest("hex");
const header=Buffer.from(page(0,32));
if(header.toString("ascii",0,8)!=="AVMIX001" ||
   collision!=="3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c")
  throw Error("Use the pinned Point Loma collision pack");
const tiles=new Map(),key=(i,j)=>i+":"+j;
let cursor=32;
for(let n=header.readUInt32LE(24);n;n--) {
  const tile=page(cursor,12);
  const x=tile.readInt32LE(0)-header.readDoubleLE(8);
  const z=-tile.readInt32LE(4)-header.readDoubleLE(16);
  const flags=tile.readUInt32LE(8);
  cursor+=12;
  const i=grid(x),j=grid(z),id=key(i,j);
  for(const layer of [1,2])if(flags&layer) {
    const counts=page(cursor,8),nv=counts.readUInt32LE(0),nf=counts.readUInt32LE(4);
    cursor+=8;
    if(x<4580 && x> -2700 && z>1240 && z<14930) {
      if(!tiles.has(id))tiles.set(id,{i,j,parts:new Map()});
      const {parts}=tiles.get(id);
      if(!parts.has(layer))parts.set(layer,[]);
      parts.get(layer).push([cursor,nv,nf]);
    }
    cursor+=12*(nv+nf);
  }
}
if(cursor+16*header.readUInt32LE(28)!==length)throw Error("Truncated room");
const pages=new Map();
// Bound the number of resident spatial indexes during a long rebuild.
function load(id) {
  if(pages.has(id))return pages.get(id);
  if(!tiles.has(id))return;
  const layers=[...tiles.get(id).parts].map(([layer,chunks])=>{
    const points=[],indices=[];
    for(const [offset,nv,nf] of chunks){
      const base=points.length/3,bytes=page(offset,12*(nv+nf));
      for(let k=0;k<3*nv;k++)points.push(bytes.readFloatLE(4*k));
      for(let k=0;k<3*nf;k++)indices.push(base+bytes.readUInt32LE(12*nv+4*k));
    }
    const geometry=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points,3)).setIndex(indices);
    geometry.computeBoundingSphere();
    return {layer,geometry};
  });
  trimCaysBayLayers(layers,true);
  if(pages.size>=32)pages.delete(pages.keys().next().value);
  pages.set(id,layers);
  return layers;
}

const signals=signalParts();
const approach=palmRainbow(signals);
const planted=plantPlacements(approach).filter(p=>p.kind!=="agave");
const lamps=[], palms=[], rails=[], piers=[], edges=[];
const reserved=[...palmLampSites(approach),...planted,
  ...strandSignalPlans().flatMap(({plan})=>plan.masts.map(({site:[x,,z]})=>({x,z}))),
  {x:rainbow.stop[0],z:rainbow.stop[2]}];
// Emit each station only in the half-open cell containing its foot. The
// halo determines clearance, including the far half of a divided street.
// A cut may extend into a cell containing no tile origins of its own.
// Visit each possible owner once, even when all its ground is supplied
// by neighbours. An empty or unsupported cell still emits nothing.
const owners=new Map();
for(const {i,j} of tiles.values())
  for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++)owners.set(key(u,v),{i:u,j:v});
for(const {i,j} of [...owners.values()].sort((a,b)=>a.j-b.j || a.i-b.i)){
  const x=origin(i)+80,z=origin(j)+80;
  if(z<1550 || z>14800 || (z<4800 && x>2100))continue;
  const neighborhood=[];
  for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++){
    const page=load(key(u,v));
    if(page)neighborhood.push(page);
  }
  if(verifySeams)neighborhood.reverse();
  const own=p=>grid(p.x)===i && grid(p.z)===j &&
    strandFootprint(p.x,p.z) && !onCaysBay(p.x,p.z,true) && !onPalmRainbow(p.x,p.z) &&
    !reserved.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<3);
  const lights=[];
  const layers=bayStreetFurniture(x,z,neighborhood,false,lights);
  for(const p of lights.filter(own))lamps.push([p.x,p.y,p.z,p.dx,p.dz,+p.coastal]);
  for(const p of plantPlacements(layers).filter(own))palms.push([p.x,p.y,p.z,p.height,p.radius]);
}
for(let start=-1120;start<2701;start+=320){
  const bridge=[];
  for(const [id,{i,j}] of tiles) {
    if(origin(i)<start-160 || origin(i)>start+320 || origin(j)>3520)continue;
    const page=load(id);
    if(page.some(p=>p.geometry.boundingSphere.center.z<3650))bridge.push(page);
  }
  loganScenery(850,2400,bridge,true,undefined,{
    compileRange:[start,start+320],
    edge:(a,b,side)=>edges.push([...a,...b,side]),
    pier:(x,y,z,h,d,paint)=>piers.push([x,y,z,h,d,+paint]),
  });
}
closeSync(file);
// Fit contiguous edges with short chords. Never bridge a gap, a change of
// side or a grade break. Limit the lateral and vertical errors to 2 cm.
const order=(a,b)=>a[0]-b[0] || a[2]-b[2] || a[1]-b[1];
for(const side of [-1,1]){
  const line=edges.filter(e=>e[6]===side).sort(order);
  for(let i=0;i<line.length;i++){
    const a=line[i];let b=a;
    while(i+1<line.length && b[3]-a[0]<8){
      const c=line[i+1];
      if(c[0]!==b[3] || Math.abs(c[1]-b[4])>.001 || Math.abs(c[2]-b[5])>.001)break;
      const t=1/(c[3]-a[0]);
      if(line.slice(i-(b[0]-a[0]),i+1).some(p=>[1,2].some(k=>
        Math.abs(p[k+3]-a[k]-(p[3]-a[0])*t*(c[k+3]-a[k]))>.02)))break;
      b=c;i++;
    }
    rails.push([...a.slice(0,3),...b.slice(3,6),side]);
  }
}
// A skew or a narrow refuge can project two opposing sites onto one foot.
// Prefer a lamp over a palm, consistently across both owner cells.
const taken=[];
function spaced(list){
  return list.sort(order).filter(p=>{
    if(taken.some(q=>Math.abs(p[0]-q[0])<2.5 && Math.hypot(p[0]-q[0],p[2]-q[2])<2.5))return false;
    taken.push(p);return true;
  });
}
const lights=palmLampSites(approach).filter(l=>!rainbow.lamps.some(([,x,,z])=>x===l.x && z===l.z));
const signs=roadSigns(approach).map(s=>[...s.position,s.yaw,s.width,s.height]);
const data={signals,signs,lights,plants:planted,lamps:spaced(lamps),palms:spaced(palms),rails:rails.sort(order),piers:piers.sort(order)};
const json=JSON.stringify(data,(_,n)=>typeof n==="number"?Math.round(n*10000)/10000:n).replaceAll("],[","],\n[");
console.log(Object.fromEntries(Object.entries(data).map(([k,v])=>[k,Array.isArray(v)?v.length:Object.fromEntries(Object.entries(v).map(([name,a])=>[name,a.length]))])));
const dest=new URL("../avenlab-server/src/world/strandFurniture.json",import.meta.url);
if(process.argv.includes("--write"))writeFileSync(dest,json+"\n");
else if(readFileSync(dest,"utf8")!==json+"\n")throw Error("Stale Strand furniture");
