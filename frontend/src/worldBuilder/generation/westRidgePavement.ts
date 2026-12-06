import type { V3, WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { excavationRun } from "./excavationProfile.ts";

const approaches = ["west-ridge-harbor", "west-ridge-pacific"];
export const pavementLift = .11;
export const contactLift = (i:number,last:number) => i===0 || i===last ? .012 : pavementLift;

// The sheared boxes still define lane sockets, markings and editable road
// segments. One shared asphalt trimesh carries the tires across their end faces.
export function ridgePavement(key:string, name:string, points:V3[]) {
  const rows=points.map(([x,y,z],i)=>{
    const prev=points[Math.max(0,i-1)], next=points[Math.min(i+1,points.length-1)];
    const dir=(ax:number,az:number,bx:number,bz:number)=>{
      const len=Math.hypot(bx-ax,bz-az);
      return len?[(bx-ax)/len,(bz-az)/len]:[0,0];
    };
    const before=dir(prev[0],prev[2],x,z), after=dir(x,z,next[0],next[2]);
    const dx=before[0]+after[0],dz=before[1]+after[1], len=Math.hypot(dx,dz);
    const tangent=i===points.length-1?before:after;
    const width=6.14/Math.max(.9,(dx*tangent[0]+dz*tangent[1])/len);
    return [-width,0,width].map((side):V3=>[x+side*dz/len,y+contactLift(i,points.length-1),z-side*dx/len]);
  });
  const surface=terrainPatch(key+"-pavement",name+" continuous pavement",rows,"#424749","terrain-grid","firm");
  return surface;
}

// A saved edit may remove, disable or move one of the independent slabs.
// Drop a stale derived surface on export so the old street cannot carry a car
// across that gap. Its remaining editable solids retain native tire contact.
export function currentRidgePavement(layout:WorldLayout):WorldLayout {
  const district=layout.groups?.find(group=>group.id==="west-ridge" && group.kind==="district");
  if (!district) return layout;
  const objects=new Map(layout.objects.map(o=>[o.id,o]));
  const stale=new Set<string>();
  for (const key of approaches) {
    const surface=objects.get(key+"-pavement");
    if (surface?.terrain?.columns!==3 || !district.objectIds.includes(surface.id)) continue;
    const points=surface.terrain.points.filter((_,i)=>i%3===1);
    const fits=(p:V3,i:number)=>{
      const q=points[i],a=surface.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      return Math.hypot(p[0]-surface.position[0]-c*q[0]*surface.size[0]-s*q[2]*surface.size[2],
        p[1]+contactLift(i,points.length-1)-surface.position[1]-q[1]*surface.size[1],
        p[2]-surface.position[2]+s*q[0]*surface.size[0]-c*q[2]*surface.size[2])<.015;
    };
    for (let i=0;i<points.length-1;i++) {
      const road=objects.get(key+"-road-"+i);
      const run=road?.piece==="excavated-road" && road.solid && excavationRun(road);
      if (!run || Math.abs(run.width-9)>.01 || !fits(run.a,i) || !fits(run.b,i+1)) {stale.add(surface.id);break;}
    }
  }
  if (!stale.size) return layout;
  return {...layout,objects:layout.objects.filter(o=>!stale.has(o.id)),
    ...(layout.tornadoRoute?.objectId && stale.has(layout.tornadoRoute.objectId) ? {tornadoRoute:undefined}:{}),
    groups:layout.groups?.map(group=>({...group,objectIds:group.objectIds.filter(id=>!stale.has(id))}))};
}
