import { partTransform, type LayoutObject } from "../document/layoutDocument.ts";
import { inlandWaterSurface } from "./waterRegions.ts";

type V4 = [number, number, number, number];
/** Layout-space channel frames: x, z, downstream metres, half-width.
 * Adjacent strips share their end/start frame and tangent. The band describes
 * the strip's real across-flow boundaries, including a moved/rotated river. */
export type RiverFlow = { start:V4; end:V4; tangent:V4; band:V4 };
const cache = new WeakMap<readonly LayoutObject[], ReadonlyMap<string,RiverFlow>>();
const unit = (x:number,z:number):[number,number] => {
  const length=Math.hypot(x,z);
  return length>.00001 ? [x/length,z/length] : [0,1];
};

/** Call with the resident authored objects, before streaming, visibility or
 * editor selection removes any rows. The weak cache belongs to that immutable
 * snapshot, so it cannot accumulate an entry for every scene/tile ever seen. */
export function riverFlowField(objects:readonly LayoutObject[]):ReadonlyMap<string,RiverFlow> {
  const saved=cache.get(objects);
  if (saved) return saved;
  type Strip = { id:string; n:number; x:number; z:number; width:number; depth:number; axis:[number,number] };
  const rivers=new Map<string,Strip[]>(), result=new Map<string,RiverFlow>();
  for (const item of objects) {
    const match=/^(.*vale-water-)(\d+)$/.exec(item.id);
    if (!match || !item.parts[0] || !inlandWaterSurface(item,item.parts[0])) continue;
    const {position:[x,,z],size:[width,,depth],yaw}=partTransform(item,item.parts[0]);
    const rows=rivers.get(match[1]) ?? [];
    rows.push({id:item.id,n:Number(match[2]),x,z,width,depth,axis:[Math.sin(yaw),Math.cos(yaw)]});
    rivers.set(match[1],rows);
  }
  for (const rows of rivers.values()) {
    rows.sort((a,b)=>a.n-b.n);
    const frames:V4[]=rows.map((row,i)=>{
      const previous=rows[i-1];
      return previous ? [(previous.x+row.x)/2,(previous.z+row.z)/2,0,(previous.width+row.width)/4] :
        [row.x-row.axis[0]*row.depth/2,row.z-row.axis[1]*row.depth/2,0,row.width/2];
    });
    const last=rows[rows.length-1];
    frames.push([last.x+last.axis[0]*last.depth/2,last.z+last.axis[1]*last.depth/2,0,last.width/2]);
    for (let i=1;i<frames.length;i++) frames[i][2]=frames[i-1][2]+
      Math.hypot(frames[i][0]-frames[i-1][0],frames[i][1]-frames[i-1][1]);
    const directions=frames.map((_,i)=>{
      const a=frames[Math.max(0,i-1)],b=frames[Math.min(frames.length-1,i+1)];
      return unit(b[0]-a[0],b[1]-a[1]);
    });
    rows.forEach((row,i)=>result.set(row.id,{
      start:frames[i],end:frames[i+1],tangent:[...directions[i],...directions[i+1]],
      band:[...row.axis,row.x*row.axis[0]+row.z*row.axis[1]-row.depth/2,row.depth],
    }));
  }
  cache.set(objects,result);
  return result;
}

/** CPU counterpart of the shader's channel coordinates, useful to diagnose
 * joins and downstream direction without inferring either from a screenshot. */
export function riverFlowAt(flow:RiverFlow,x:number,z:number) {
  const t=Math.max(0,Math.min(1,(x*flow.band[0]+z*flow.band[1]-flow.band[2])/flow.band[3]));
  const frame=flow.start.map((v,i)=>v+(flow.end[i]-v)*t);
  const direction=unit(flow.tangent[0]+(flow.tangent[2]-flow.tangent[0])*t,
    flow.tangent[1]+(flow.tangent[3]-flow.tangent[1])*t);
  return {distance:frame[2],halfWidth:frame[3],direction,
    cross:(x-frame[0])*direction[1]-(z-frame[1])*direction[0]};
}
