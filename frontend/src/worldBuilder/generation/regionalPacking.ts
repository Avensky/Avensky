import type { LayoutObject,V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";

function ends(o:LayoutObject) {
  const angle=o.yaw*Math.PI/180;
  const [x,y,z]=o.position;
  const tip=(sign:number):V3=>[x+sign*o.size[0]*Math.cos(angle)/2,
    y+sign*o.size[1]*(o.parts[0].rise??0)/2,z-sign*o.size[0]*Math.sin(angle)/2];
  return [tip(-1),tip(1)];
}

// Use longer runs for continuous road edges. Never bridge an opening, cut
// across a tight bend or bypass a crest. Panel fitting still happens per 3.6 m.
function railSeries(series:LayoutObject[]) {
  const rails:LayoutObject[]=[];
  const tips=series.map(ends);
  for(let i=0;i<series.length;i++){
    const a=tips[i][0];
    let j=i;
    for(;j+1<series.length;j++){
      const p=tips[j][1], q=tips[j+1][0], b=tips[j+1][1];
      if(Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>.001)break;
      const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
      if(length>300 || length<1 || Math.abs(b[1]-a[1])>4)break;
      if(tips.slice(i,j+1).some(([,r])=>{
        const x=r[0]-a[0], z=r[2]-a[2], t=(x*dx+z*dz)/(length*length);
        return t<0 || t>1 || Math.abs(x*dz-z*dx)>.32*length || Math.abs(r[1]-a[1]-(b[1]-a[1])*t)>.065;
      }))break;
    }
    const o=series[i], b=tips[j][1];
    if(i!==j){
      o.position=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
      o.size[0]=Math.hypot(b[0]-a[0],b[2]-a[2]);
      o.yaw=-Math.atan2(b[2]-a[2],b[0]-a[0])*180/Math.PI;
      o.parts[0].rise=(b[1]-a[1])/o.size[1];
    }
    rails.push(o);
    i=j;
  }
  return rails;
}

// Repeated paint has no collision or return pose. Keep every stripe in a
// single editable parent per row, with its original world transform and tint.
function paintRow(id:string,row:LayoutObject[]){
  const first=row[0], last=row.at(-1)!;
  const [x,y,z]=first.position, [u,,v]=last.position;
  const length=Math.hypot(u-x,v-z);
  const span=length+first.size[2];
  const o=colliderBox(id,"bay-stripe",[(x+u)/2,y,(z+v)/2],[first.size[0],first.size[1],span],
    first.color,Math.atan2(u-x,v-z)*180/Math.PI,false);
  o.parts=row.map(line=>({...line.parts[0],color:line.color,
    position:[0,.5,(Math.hypot(line.position[0]-x,line.position[2]-z)-length/2)/span],
    size:[1,1,line.size[2]/span]}));
  return o;
}

export function regionalPacking(items:LayoutObject[]) {
  const rails=new Map<string,LayoutObject[]>(), paint=new Map<string,LayoutObject[]>();
  const result:LayoutObject[]=[];
  for(const o of items){
    const series=o.piece==="highway-guardrail" && /^(ridge-rail-|airfield-edge-|city-rail-|sky-rail-).*\d+$/.test(o.id)
      ? rails : o.piece==="bay-stripe" && /(?:-line-|^median-)\d+$/.test(o.id)?paint:null;
    if(!series){result.push(o);continue;}
    const key=o.id.replace(/-\d+$/,"");
    if(!series.has(key))series.set(key,[]);
    series.get(key)!.push(o);
  }
  for(const group of rails.values())result.push(...railSeries(group));
  for(const [id,group] of paint)result.push(paintRow(id,group));
  return result;
}
