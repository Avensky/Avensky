import { laneObstacles } from "../../navigation/lanes/laneObstacles.ts";
import { emptyLayout, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { excavateRoute } from "./excavation.ts";
import { distance } from "./linkCurves.ts";

export const canCut=(o:LayoutObject)=>o.piece.startsWith("mountain-segment-") && o.solid && !o.locked &&
  o.parts.every(p=>p.shape==="box" && !p.rise);

const point=([x,y,z]:V3)=>({x,y,z});

// Limit automatic excavation to one dry, straight approach. Other structures,
// locked pieces and sculpted terrain stay in the ordinary obstacle pass.
export function mountainPass(path:V3[],hills:LayoutObject[]) {
  if(!hills.length) return null;
  const hits=laneObstacles(hills,new Set(),6.8,8);
  let first=-1,last=-1;
  for(let i=0;i<path.length-1;i++) {
    if(!hits(point(path[i]),point(path[i+1]),"")) continue;
    if(first<0) first=i;
    if(last>=0 && i>last+1) return null;
    last=i;
  }
  if(first<1 || last>=path.length-2) return null;
  const points=path.slice(first,last+2);
  const length=distance(points[0],points.at(-1)!);
  if(length>384) return null;
  const touched=hills.filter(h=>{
    const test=laneObstacles([h],new Set(),6.8,8);
    return points.slice(1).some((p,i)=>test(point(points[i]),point(p),""));
  });
  if(!touched.length) return null;
  const top=Math.max(...touched.flatMap(o=>o.parts.filter(p=>p.solid!==false).map(p=>
    o.position[1]+(p.position[1]+p.size[1]/2)*o.size[1])));
  const tunnel=top-Math.max(...points.map(p=>p[1]))>=10;
  return {first,last,points,length,touched,tunnel,cost:tunnel?40+length*.35:14+length*.18};
}
export type MountainPass=NonNullable<ReturnType<typeof mountainPass>>;

export function carvePass(pass:MountainPass,id:string) {
  const {doc,changed,obstructions}=excavateRoute({...emptyLayout("coastal_district"),objects:pass.touched},
    {points:pass.points,kind:pass.tunnel?"tunnel":"road",width:9,height:7,depth:4,resolution:2,rails:false,waterfall:false});
  if(!changed || obstructions.length) return null;
  const retained=new Map(doc.objects.filter(canCut).map(o=>[o.id,o]));
  if(pass.touched.some(o=>!retained.has(o.id))) return null;
  const shell=doc.objects.filter(o=>!canCut(o) && o.piece!=="excavated-road");
  for(const o of shell) o.id=o.id.replace(/^route-1-(\d+)-/,(_,n)=>id+"-bore-"+(Number(n)+pass.first)+"-");
  return {retained,shell};
}
