import { buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { footprint, MAX_LAYOUT_OBJECTS, parseLayout, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { roadSurvey } from "./autoRoad.ts";
import { parkingStructure, type ParkingRecipe } from "./parkingStructure.ts";

// Align the entry driveway to the outgoing tangent at an open two-way socket.
// Reject occupied sites before adding anything. In particular, never place
// underground parking through a global floor or an existing terrain sheet.
export function parkingSites(base:WorldLayout,recipe:ParkingRecipe,floor:number) {
  if (base.base!=="replace" || base.repeat!==false) throw Error("Use a standalone, non-repeating map to attach a garage.");
  if (recipe.below && base.ground!==false) throw Error("Basements need a clear site with Support ground off. Choose a separate project or remove the basements.");
  const {sockets}=roadSurvey(buildDrivingMap(base.objects));
  const hulls=base.objects.map(footprint);
  const sites=sockets.flatMap(({point:[x,y,z],exits:[[u,v,w]]})=>{
    if (Math.abs(y-v)>.05 || (base.ground!==false && Math.abs(y-floor)>.05)) return [];
    const angle=Math.atan2(x-u,z-w), c=Math.cos(angle),s=Math.sin(angle);
    const half=base.ground===false?70:34, length=base.ground===false?186:151;
    for (const hull of hulls) {
      let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity;
      for (const [i,j] of hull) {
        const a=(i-x)*c-(j-z)*s,b=(i-x)*s+(j-z)*c;
        left=Math.min(left,a);right=Math.max(right,a);near=Math.min(near,b);far=Math.max(far,b);
      }
      // The editor envelope of an excavated road includes a small overlap.
      if (left<half && right>-half && near<length && far>1.1) return [];
    }
    return [{x,y,z,angle}];
  });
  if (!sites.length) throw Error("No clear level road end. Extend a straight road into open space or create a separate project.");
  return sites;
}

export function attachParking(base:WorldLayout,recipe:ParkingRecipe,floor:number,index:number) {
  const sites=parkingSites(base,recipe,floor);
  const site=sites[index];
  if (!site) throw Error("Choose an available road end.");
  const {x,y,z,angle}=site,c=Math.cos(angle),s=Math.sin(angle);
  const garage=parkingStructure(recipe);
  let n=1;
  const ids=[...base.objects,...(base.groups??[])].map(o=>o.id);
  while (ids.some(id=>id.startsWith("plaza-"+n+"-"))) n++;
  const prefix="plaza-"+n+"-", id=prefix+"site";
  const added=garage.objects.filter(o=>base.ground===false || !o.terrain).map(o=>{
    const [u,v,w]=o.position, d=w+116;
    const position:V3=[x+c*u+s*d,v+y,z-s*u+c*d];
    return {...o,id:prefix+o.id,position,yaw:o.yaw+angle*180/Math.PI};
  });
  if (added.length+base.objects.length>MAX_LAYOUT_OBJECTS) throw Error(`This garage exceeds the live limit of ${MAX_LAYOUT_OBJECTS.toLocaleString("en-US")} objects. Try fewer floors.`);
  const kept=new Set(added.map(o=>o.id));
  const groups=garage.groups!.map(g=>({...g,id:prefix+g.id,parentId:g.parentId?prefix+g.parentId:null,
    objectIds:g.objectIds.map(key=>prefix+key).filter(key=>kept.has(key))}));
  const doc=parseLayout({...base,objects:[...base.objects,...added],groups:[...(base.groups??[]),...groups]});
  const graph=buildDrivingMap(doc.objects);
  const joins=(fromNew:boolean)=>graph.lanes.some(l=>
    (fromNew ? l.road===prefix+"park-drive" : !kept.has(l.road)) &&
    l.next.some(i=>fromNew ? !kept.has(graph.lanes[i].road) : graph.lanes[i].road===prefix+"park-drive"));
  if (!joins(true) || !joins(false)) throw Error("The driveway is blocked. Choose another road end.");
  return {base,doc,id,count:sites.length,index,site};
}
