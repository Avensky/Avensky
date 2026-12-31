import type { V3 } from "../document/layoutDocument.ts";
import { streetSection, type SectionOptions } from "./streetSection.ts";

// Use a corridor's existing longitudinal stations and crowned crossfall.
// Local X advances along the street and negative Z is the north curb.
// Supply the direction counts via the same cross section as the editor.
export type GradePoint={x:number; y:number; center:number; fall:number};
export function gradedStreet(points:GradePoint[],options:SectionOptions,
    offset:(x:number,dir:number)=>number=()=>0) {
  if(points.length<2 || points.some(({x,y,center,fall},i)=>
      !Number.isFinite(x+y+center+fall) || (i>0 && x<=points[i-1].x)))
    throw Error("Street grade requires ordered, finite stations");
  const section=streetSection(options);
  const split=(section.backward-section.forward)*section.laneWidth/2;
  function row(x:number) {
    let lo=0,hi=points.length-1;
    if(!Number.isFinite(x) || x<points[lo].x || x>points[hi].x)throw Error("Outside street survey");
    while(hi-lo>1) {
      const mid=(lo+hi)>>1;
      if(points[mid].x<x)lo=mid;
      else hi=mid;
    }
    const a=points[lo],b=points[hi],t=(x-a.x)/(b.x-a.x);
    const y=a.y+(b.y-a.y)*t,center=a.center+(b.center-a.center)*t;
    const fall=a.fall+(b.fall-a.fall)*t;
    return {center,divider:center+split,grade:(z:number)=>y-Math.abs(z-center)*fall};
  }
  function paths(start:number,end:number) {
    if(!(end>start))throw Error("A street section needs positive length");
    const stations=[start,...points.filter(p=>p.x>start && p.x<end).map(p=>p.x),end];
    return ([1,-1] as const).flatMap(dir=>{
      const count=dir>0?section.forward:section.backward;
      return Array.from({length:count},(_,lane)=>{
        const path=stations.map((x):V3=>{
          const {divider,grade}=row(x);
          const z=divider+dir*(section.edge(lane+.5)+offset(x,dir));
          return [x,grade(z),z];
        });
        if(dir<0)path.reverse();
        let length=0;
        for(let i=1;i<path.length;i++) {
          const [x,y,z]=path[i],a=path[i-1];
          length+=Math.hypot(x-a[0],y-a[1],z-a[2]);
        }
        return {dir,lane,length,path};
      });
    });
  }
  return {section,row,paths};
}
