import { useEffect, useMemo } from 'react';
import { Group } from 'three';
import baked from '../generation/regionalBanks.json';
import { eStreetVerge } from '../generation/eStreetVerge.mjs';
import { batches, type BayPart } from './sweetwaterGeometry';
import type { LayoutObject, V3 } from '../document/layoutDocument';

type Strip = [number,number,number,number,number,number,number[][]];
const banks=baked as unknown as Record<string,Strip>;

// Match each strip to its own streamed pavement. Do not leave banks behind
// when the editor moves a road, or enable collision on scenic side faces.
function bankFaces(objects:readonly LayoutObject[]) {
  const parts:BayPart[]=[];
  for(const o of objects) {
    const row=banks[o.id];
    if(!Array.isArray(row)||o.yaw||!o.terrain||!o.solid)continue;
    if([...o.position,...o.size].some((x,i)=>Math.abs(x-(row[i] as number))>.001))continue;
    for(const strip of row[6]){
      const vertex=(i:number):V3=>[strip[i]/1000,strip[i+1]/1000,strip[i+2]/1000];
      for(let j=12;j<strip.length;j+=12){
        for(const offset of [0,6]){
          const i=j+offset;
          const a=vertex(i-12),b=vertex(i),c=vertex(i-9),d=vertex(i+3);
          const slope=Math.abs(a[1]-c[1])/Math.max(.01,Math.hypot(a[0]-c[0],a[2]-c[2]));
          const color=slope>1.15?'#9c8c73':slope>.75?'#958964':'#939461';
          const band={group:'verge',shape:'triangle',detail:0,color} as const;
          parts.push({...band,points:[a,b,c]},{...band,points:[c,b,d]});
        }
      }
    }
  }
  return parts;
}

export default function RoadBanks({objects,low,includeBase}:{
  objects:LayoutObject[];low:boolean;includeBase:boolean;
}){
  const drawing=useMemo(()=>{
    const root=new Group(),parts=bankFaces(objects);
    if(objects.some(o=>/^south-bay-ramp-(?:sr54-e-street|e-street-signal)-/.test(o.id)))
      parts.push(...eStreetVerge(objects,{includeBase}));
    const draw=batches(root,parts);
    return {root,draw};
  },[objects,includeBase]);
  useEffect(()=>()=>drawing.draw.release(),[drawing]);
  useEffect(()=>drawing.draw.set(low?1:2),[drawing,low]);
  return <primitive object={drawing.root} dispose={null}/>;
}
