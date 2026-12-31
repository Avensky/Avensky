import source from "../../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import { streetBlockKey } from "../worldBuilder/roads/streetBlockStream.ts";
import { faceElevation } from "./palmNorthGarden.ts";

type Face = number[][];
type Patch = {face:Face; owner?:string};
const plan:{road:Face[];soil:Face[]}=source;
export function exit4Center([a,b,c]:Face) {
  return [(a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3] as const;
}

// Short bins keep the worker's terrain pass local even on the diagonal
// embankment. The actual cut and readiness use triangle coverage.
const size=20;
let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
for(const faces of [plan.road,plan.soil])for(const face of faces)for(const [x,,z] of face) {
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);
  minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
}

export function nearExit4(x:number,z:number,pad=0) {
  return x>=minX-pad-.002 && x<=maxX+pad+.002 && z>=minZ-pad-.002 && z<=maxZ+pad+.002;
}

function index() {
  const bins=new Map<string,Patch[]>();
  for(const faces of [plan.road,plan.soil])for(const raw of faces) {
    const face=raw.map(p=>p.map(Math.fround));
    const owner=faces===plan.road ? "palm-exit4:"+streetBlockKey(...exit4Center(raw)) : undefined;
    const item={face,owner};
    const range=(axis:number)=>{
      const a=face.map(p=>p[axis]);
      return [Math.floor((Math.min(...a)-.001)/size),Math.floor((Math.max(...a)+.001)/size)];
    };
    const [w,e]=range(0),[n,s]=range(2);
    for(let i=w;i<=e;i++)for(let j=n;j<=s;j++) {
      const key=i+":"+j;
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key)!.push(item);
    }
  }
  return bins;
}

let bins:ReturnType<typeof index>|undefined;
function candidates(x:number,z:number) {
  if(!nearExit4(x,z))return;
  bins??=index();
  return bins.get(Math.floor(x/size)+":"+Math.floor(z/size));
}

// Use road triangles at either level. Fill cannot grant road access.
export function exit4KeyAt(x:number,z:number) {
  const nearby=candidates(x,z);
  if(nearby)for(const {face,owner} of nearby)
    if(owner && faceElevation(face,x,z)!==undefined)return owner;
  return null;
}

// Match the visible top of the bank, excluding every level of pavement.
export function exit4PlantHeight(x:number,z:number) {
  let y=-Infinity;
  const nearby=candidates(x,z);
  if(nearby)for(const {face,owner} of nearby) {
    const level=faceElevation(face,x,z);
    if(level===undefined)continue;
    if(owner)return;
    y=Math.max(y,level);
  }
  if(Number.isFinite(y))return y;
}

// Match the native earth-only trim, including where bank and asphalt meet.
export function exit4Earth(x:number,y:number,z:number) {
  const nearby=candidates(x,z);
  if(nearby)for(const {face} of nearby) {
    const level=faceElevation(face,x,z);
    if(level!==undefined)y=Math.min(y,level-.40);
  }
  return y;
}
