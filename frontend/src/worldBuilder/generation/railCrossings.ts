import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { excavationRun } from "./excavationProfile.ts";

type Street = {id:string; points:V3[]; width:number; elevated:boolean; tunnel?:boolean; freeway?:boolean};
export const lengthXZ=(a:V3,b:V3)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
export const lerp=(a:V3,b:V3,t:number):V3=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
export function projectAlong(a:V3,b:V3,x:number,z:number){
  return ((x-a[0])*(b[0]-a[0])+(z-a[2])*(b[2]-a[2]))/lengthXZ(a,b)**2;
}

// XZ overlap alone would place gates on viaducts. Compare the two grades
// and leave space for a gate on each approach, clear of either road end.
export function atGradeCrossings(rail:V3[],roads:Street[]){
  const hits:{road:string;point:V3;along:number;dx:number;dz:number;offset:number;side:number}[]=[];
  let distance=0;
  for(let i=1;i<rail.length;i++){
    const c=rail[i-1],d=rail[i],span=lengthXZ(c,d);
    if(!span)continue;
    const rx=(d[0]-c[0])/span,rz=(d[2]-c[2])/span;
    for(const road of roads){
      if(road.elevated||road.tunnel||road.freeway)continue;
      for(let j=1;j<road.points.length;j++){
        const a=road.points[j-1],b=road.points[j],length=lengthXZ(a,b);
        if(!length)continue;
        const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length,det=dx*rz-dz*rx;
        if(Math.abs(det)<.5)continue;
        const x=c[0]-a[0],z=c[2]-a[2],s=(x*rz-z*rx)/det,t=(x*dz-z*dx)/det;
        if(t<0||t>span)continue;
        const side=road.width/2+1.3;
        const offset=(3.45+side*Math.abs(dx*rx+dz*rz))/Math.abs(det);
        if(Math.min(s,length-s)<offset+1)continue;
        const point=lerp(a,b,s/length);
        if(Math.abs(point[1]-lerp(c,d,t/span)[1])>.12||hits.some(h=>lengthXZ(h.point,point)<1))continue;
        hits.push({road:road.id,point,along:distance+t,dx,dz,offset,side});
      }
    }
    distance+=span;
  }
  return hits;
}

export function crossingGates(id:string,hit:ReturnType<typeof atGradeCrossings>[number]){
  const {point:[x,y,z],dx,dz,offset,side}=hit;
  return [-1,1].map(sign=>{
    const gate=makePieceObject(pieceById("stage-prop-43")!,id+(sign===1?"-a":"-b"),"Automatic rail crossing",
      [x+sign*dx*offset,y,z+sign*dz*offset],Math.atan2(sign*dx,sign*dz)*180/Math.PI);
    // Keep the measured roadside support. The stock second box would
    // permanently close the lane even with the animated boom upright.
    gate.parts=gate.parts.slice(0,1);
    const support=gate.parts[0];
    support.size=[.54/gate.size[0],4.5/gate.size[1],.62/gate.size[2]];
    support.position[1]=support.size[1]/2;
    const shift=side-gate.parts[0].position[0]*gate.size[0];
    gate.position[0]+=sign*dz*shift;
    gate.position[2]-=sign*dx*shift;
    return gate;
  });
}

export function trackRuns(items:LayoutObject[]){
  return items.filter(o=>o.id.startsWith("mts-track-")&&o.piece==="trolley-track")
    .sort((a,b)=>a.id.localeCompare(b.id)).flatMap(o=>{
      const run=excavationRun(o);
      return run?[{...run,id:o.id}]:[];
    });
}
