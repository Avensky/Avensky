import source from "../../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import { streetBlockKey } from "../worldBuilder/roads/streetBlockStream.ts";
import { faceElevation } from "./palmNorthGarden.ts";

type Face = number[][];
type Patch = {face:Face; owner?:string};
type Edge = [number[],number[]];
type Bin = {patches:Patch[]; banks:Edge[]};
const plan:{road:Face[];soil:Face[]}=source;
export function exit4Center([a,b,c]:Face) {
  return [(a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3] as const;
}

// Short bins keep the worker's terrain pass local even on the diagonal
// embankment. Road readiness and planting still require triangle coverage.
const size=20,maxRun=32;
// The freeway sits in a deeper cut than the surface streets. Ease its
// verge out to 32 m, returning to 20 m as the ramps climb out of the cut.
function bankRun(height:number) {
  const t=Math.max(0,Math.min(1,(5.5-height)/1.5));
  return 20+(maxRun-20)*t*t*(3-2*t);
}
let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
for(const faces of [plan.road,plan.soil])for(const face of faces)for(const [x,,z] of face) {
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);
  minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
}

export function nearExit4(x:number,z:number,pad=0) {
  // The worker can receive a tile touching only the graded verge.
  pad+=maxRun;
  return x>=minX-pad-.002 && x<=maxX+pad+.002 && z>=minZ-pad-.002 && z<=maxZ+pad+.002;
}

function index() {
  const bins=new Map<string,Bin>();
  const pending:Face[]=[];
  const bin=(i:number,j:number)=>{
    const id=i+":"+j;
    let bucket=bins.get(id);
    if(!bucket)bins.set(id,bucket={patches:[],banks:[]});
    return bucket;
  };
  for(const faces of [plan.road,plan.soil])for(const raw of faces) {
    const face=raw.map(p=>p.map(Math.fround));
    const owner=faces===plan.road ? "palm-exit4:"+streetBlockKey(...exit4Center(raw)) : undefined;
    const item={face,owner};
    const range=(axis:number)=>{
      const a=face.map(p=>p[axis]);
      return [Math.floor((Math.min(...a)-.001)/size),Math.floor((Math.max(...a)+.001)/size)];
    };
    const [w,e]=range(0),[n,s]=range(2);
    for(let i=w;i<=e;i++)for(let j=n;j<=s;j++)bin(i,j).patches.push(item);
    pending.push(face);
  }
  // Readiness and vegetation queries never need the grading perimeter.
  return {bins,prepareTerrain(){
    if(!pending.length)return;
    indexBanks(pending,bin);
    pending.length=0;
  }};
}

function indexBanks(faces:Face[],bin:(i:number,j:number)=>Bin) {
  // Assign one local ID per projected vertex, regardless of deck level.
  const ids=new Map<number,Map<number,number>>();
  const edges:Map<number,Edge>[]=[];
  const id=([x,,z]:number[])=>{
    let row=ids.get(x);
    if(!row)ids.set(x,row=new Map());
    let i=row.get(z);
    if(i===undefined) {
      row.set(z,i=edges.length);
      edges.push(new Map());
    }
    return i;
  };
  for(const face of faces) {
    const keys=face.map(id);
    for(let k=0;k<3;k++){
      const j=(k+1)%3,a=face[k],b=face[j],out=edges[keys[k]],old=out.get(keys[j]);
      if(!old || a[1]+b[1]<old[0][1]+old[1][1])out.set(keys[j],[a,b]);
    }
  }
  // Oppositely directed pairs are internal seams. Keep only the exposed
  // perimeter, using the lower backing when it shares an asphalt edge.
  for(const [u,out] of edges.entries())for(const [v,edge] of out){
    const [a,b]=edge;
    if(edges[v].has(u))continue;
    const run=bankRun(Math.min(a[1],b[1])-.40);
    const lo=(axis:number)=>Math.floor((Math.min(a[axis],b[axis])-run)/size);
    const hi=(axis:number)=>Math.floor((Math.max(a[axis],b[axis])+run)/size);
    for(let i=lo(0);i<=hi(0);i++)for(let j=lo(2);j<=hi(2);j++)bin(i,j).banks.push(edge);
  }
}

let lookup:ReturnType<typeof index>|undefined;
function candidates(x:number,z:number,terrain=false) {
  if(!nearExit4(x,z))return;
  lookup??=index();
  if(terrain)lookup.prepareTerrain();
  return lookup.bins.get(Math.floor(x/size)+":"+Math.floor(z/size));
}

// Use road triangles at either level. Fill cannot grant road access.
export function exit4KeyAt(x:number,z:number) {
  const nearby=candidates(x,z);
  if(nearby)for(const {face,owner} of nearby.patches)
    if(owner && faceElevation(face,x,z)!==undefined)return owner;
  return null;
}

// Match the visible top of the bank, excluding every level of pavement.
export function exit4PlantHeight(x:number,z:number) {
  let y=-Infinity;
  const nearby=candidates(x,z);
  if(nearby)for(const {face,owner} of nearby.patches) {
    const level=faceElevation(face,x,z);
    if(level===undefined)continue;
    if(owner)return;
    y=Math.max(y,level);
  }
  if(Number.isFinite(y))return y;
}

// Match the native earth-only trim, including where bank and asphalt meet.
export function exit4Earth(x:number,y:number,z:number) {
  const nearby=candidates(x,z,true);
  if(!nearby)return y;
  let cut=Infinity;
  for(const {face} of nearby.patches) {
    const level=faceElevation(face,x,z);
    if(level!==undefined)cut=Math.min(cut,level-.40);
  }
  if(cut!==Infinity)return Math.min(y,cut);
  // Only outside the mesh. Weight nearby heights by inverse distance so a
  // lower freeway cut cannot pull down the lip of an adjacent higher bank.
  // Apply a single smoothstep back to the untouched ground.
  let nearest=1,total=0,drop=0;
  for(const [a,b] of nearby.banks){
    const dx=b[0]-a[0],dz=b[2]-a[2],u=x-a[0],v=z-a[2];
    const t=Math.max(0,Math.min(1,(dx*u+dz*v)/(dx*dx+dz*dz)));
    const d2=(u-dx*t)**2+(v-dz*t)**2;
    if(d2>=maxRun*maxRun)continue;
    const h=a[1]+(b[1]-a[1])*t-.40;
    const relative=d2/bankRun(h)**2;
    if(relative>=1)continue;
    const w=((1-relative)/Math.max(d2,1e-6))**2;
    nearest=Math.min(nearest,relative);
    total+=w;
    drop+=w*Math.max(0,y-h);
  }
  if(!total)return y;
  const r=Math.sqrt(nearest);
  return y-drop/total*(1-r*r*(3-2*r));
}
