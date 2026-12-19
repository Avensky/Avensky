import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox, passageObstructions } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { distance, railEdge, waterCheck } from "./linkCurves.ts";
import { canCut, mountainPass } from "./mountainLink.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";

type Height = ReturnType<typeof landSurvey>;
export type RoadSection = {kind:"Road"|"Bridge"|"Viaduct"|"Tunnel"; start:number; end:number; length:number};

// Use the same terrain triangles as the wheels. Structure costs replace
// deep fill/cut penalties, so a short detour can still beat an expensive bore.
export function surveySections(objects:LayoutObject[],height:Height,ground?:number) {
  const regions=objects.filter(isWaterRegion), water=waterCheck(regions,8), hills=objects.filter(canCut);
  return (points:V3[])=>{
    const pass=mountainPass(points,hills);
    const sections:RoadSection[]=[], tunnelSpans=new Set<number>(), ridge=new Set<number>();
    let cost=0;
    for (let i=0;i<points.length-1;i++) {
      const p=points[i],q=points[i+1],d=distance(p,q),samples=Math.ceil(d/3);
      // Clip the whole deck against rotated water, including narrow canals
      // that could fall between two centerline samples.
      let exposed=false,depth=0,drop=0,earth=0;
      const wet=water(p,q,(t,level)=>{
        const land=height(p[0]+(q[0]-p[0])*t,p[2]+(q[2]-p[2])*t);
        if (land===undefined || land<=level) exposed=true;
      });
      if (!Number.isFinite(wet)) return null;
      for (let j=0;j<samples;j++) {
        const t=(j+.5)/samples,x=p[0]+(q[0]-p[0])*t,z=p[2]+(q[2]-p[2])*t;
        const land=height(x,z,ground),level=wet ? waterSurfaceAt(regions,x,z) : null;
        if (level!==null && (height(x,z)??-Infinity)<=level) exposed=true;
        const surface=land??level;
        if (surface===null) return null;
        const cut=surface-(p[1]+(q[1]-p[1])*t);
        depth+=cut/samples;
        drop=Math.max(drop,-cut);
        earth+=cut*cut*(cut<0 ? 5 : 1)/samples;
      }
      const rock=pass?.tunnel && i>=pass.first && i<=pass.last;
      const kind=exposed ? "Bridge" : rock || depth>=10 ? "Tunnel" : drop>=5 ? "Viaduct" : "Road";
      if (kind==="Tunnel") {
        tunnelSpans.add(i);
        if (depth>=10) ridge.add(i);
      }
      cost+=d*(16+(kind==="Road"?earth:kind==="Tunnel"?28:18));
      const prev=sections.at(-1);
      if (prev?.kind===kind) {prev.end++;prev.length+=d;}
      else sections.push({kind,start:i,end:i+1,length:d});
    }
    // A clear span needs a landing on both sides. Longer navigable crossings
    // need an authored support plan. Never plant an automatic pier in water.
    if (sections.some(s=>s.kind==="Bridge" && (!s.start || s.end===points.length-1 || s.length>96))) return null;
    return {sections,tunnelSpans,ridge,cost};
  };
}

type Profile = NonNullable<ReturnType<ReturnType<typeof surveySections>>>;

// A grid is a single surface. Cutting its portals would pull the ridge down
// into the tunnel, so rebuild a separate solid cap from the pre-cut survey.
function cover(path:V3[],first:number,last:number,id:string,before:Height,after:Height) {
  const rows:V3[][]=[],faces:LayoutObject[]=[];
  for (let i=first;i<=last;i++) {
    const y=path[i+1][1];
    const row=[-12,-8,0,8,12].map(offset=>{
      const edge=railEdge(path,i+1,1,2*offset),[x,,z]=edge;
      edge[1]=Math.abs(offset)===12 ? Math.min(y-.3,(after(x,z)??y)-.12) :
        Math.max(y+8,(i===first || i===last)?y+8:before(x,z)??y+8);
      return edge;
    });
    rows.push(row);
    if (i===first || i===last) {
      const inner=row.map(([x,top,z],j):V3=>[x,j===0 || j===4?top-.5:y+7.3,z]);
      faces.push(terrainPatch(id+"-portal-"+i,"Tunnel portal",i===first?[inner,row]:[row,inner],"#9a9b94","tunnel-lining"));
    }
  }
  return [terrainPatch(id+"-mountain-cover","Tunnel ridge",rows,"#687b48","terrain-grid","grass"),...faces];
}

// Copy the fitted slab's sheared longitudinal axis so both steel beams
// stay flush to its underside on grades, including the outer bend miter.
function beams(road:LayoutObject) {
  const slab=road.parts[0],cross=slab.rise?2:0;
  const parts=[-1,1].map(side=>{
    const part=structuredClone(slab);
    part.size[cross]=.65/road.size[cross];
    part.position[cross]=side*5.5/road.size[cross];
    part.position[1]-=slab.size[1]*1.3;
    part.size[1]=slab.size[1]*1.6;
    return part;
  });
  return {...road,id:road.id+"-beam",name:"Paired steel girders",piece:"bridge-girder",color:"#465868",parts};
}

export function buildSections(objects:LayoutObject[],roads:LayoutObject[],points:V3[],profile:Profile,before:Height,ground?:number,allowPier?:(x:number,z:number)=>boolean) {
  if (points.every(p=>p[1]===ground) && profile.sections.every(s=>s.kind==="Road")) return [];
  const after=landSurvey(objects),extras:LayoutObject[]=[];
  const extend=(p:V3,q:V3):V3=>[2*p[0]-q[0],p[1],2*p[2]-q[2]];
  const path=[extend(points[0],points[1]),...points,extend(points.at(-1)!,points.at(-2)!)];
  for (const {start,end,kind} of profile.sections) {
    const id=roads[start].id;
    if (kind==="Road") {
      if (points.slice(start,end+1).every(p=>p[1]===ground)) continue;
      const rows=points.slice(start,end+1).map((p,i)=>[-11,-7,7,11].map(offset=>{
        const edge=railEdge(path,start+i+1,1,2*offset);
        const land=after(edge[0],edge[2],ground);
        edge[1]=Math.abs(offset)===7 ? p[1]-.52 : Math.min(p[1]-.65,(land??p[1]-1)-.12);
        return edge;
      }));
      extras.push(terrainPatch(id+"-bank","Road embankment",rows,"#81795e","terrain-grid","dirt"));
      continue;
    }
    let unsupported=0;
    for (let i=start;i<end;i++) {
      const road=roads[i],a=points[i],b=points[i+1];
      road.name=kind+" · "+(i-start+1);
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
      if (kind==="Tunnel") {
        extras.push(colliderBox(road.id+"-light","pass-light",[(a[0]+b[0])/2,(a[1]+b[1])/2+6.85,(a[2]+b[2])/2],
          [3,.09,.28],"#fff0c6",yaw,false));
        if (profile.ridge.has(i) && !profile.ridge.has(i-1)) {
          let last=i+1;
          while (profile.ridge.has(last)) last++;
          extras.push(...cover(path,i,last,road.id,before,after));
        }
        continue;
      }
      extras.push(beams(road));
      if (kind==="Bridge") continue;
      unsupported+=distance(a,b);
      if (allowPier ? unsupported<24 && i+1<end : (i-start)%3!==Math.floor((end-start)/2)%3) continue;
      const x=(a[0]+b[0])/2,z=(a[2]+b[2])/2,land=after(x,z,ground);
      if (allowPier && !allowPier(x,z)) continue;
      const level=waterSurfaceAt(objects,x,z);
      if (land===undefined || (level!==null && land<=level)) continue;
      const base=land-.45,h=(a[1]+b[1])/2-base-1.2;
      if (h<=1) continue;
      const pier=colliderBox(road.id+"-pier","bridge-pier",[x,base,z],[12,h,2.2],"#818481",yaw);
      pier.parts=[{shape:"box",position:[0,.5,0],size:[.2,1,1]},
        {shape:"box",position:[0,1-.4/h,0],size:[1,.8/h,1],color:"#959891"}];
      const hits=passageObstructions(objects,[pier]);
      if (hits.length) throw Error("Viaduct support blocked by "+hits[0]+". Move a pin.");
      if (allowPier && unsupported>72) throw Error("Trolley viaduct needs a shorter clear span.");
      unsupported=0;
      extras.push(pier);
    }
    if (allowPier && unsupported>72) throw Error("Trolley viaduct needs a shorter clear span.");
  }
  return extras;
}
