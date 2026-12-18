import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { vehicleAsset } from "../vehicles/vehicleCatalog.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { accessId, dealerId, dealerLocations } from "./dealerLocations.ts";

const round = (v: number) => Number(v.toFixed(5));

// One solid, shallow sales building backs an open-air repair court. The
// central stop zone is clear. Cars use the existing decorative vehicle type.
// Keep the full architectural studies separate until the road budget permits.
export function dealerDistrict(objects: LayoutObject[]): LayoutObject[] {
  if (objects.some(o => o.id.startsWith("auto-row-"))) throw Error("Dealer district already installed");
  const land = objects.filter(o => o.terrain && o.id.startsWith("binational-land-"));
  const out: LayoutObject[] = [];
  for (const site of dealerLocations) {
    const a=site.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    const id=dealerId(site);
    function at(u: number,v: number): V3 {
      const x=round(site.x+c*u+s*v), z=round(site.z-s*u+c*v);
      const y=authoredSurfaceHeight(land,x,z);
      if (y===undefined || !Number.isFinite(y) || y<.5) throw Error("Missing dry ground at "+id);
      return [x,y,z];
    }
    const levels: number[] = [];
    for(let u=-16;u<=16;u+=4) for(let v=-18;v<=18;v+=3) levels.push(at(u,v)[1]);
    const y=round(Math.min(...levels)-.45);
    const height=round(Math.max(...levels)-y+(site.style==="sport"?9:site.style==="cycle"?6:7));
    out.push({ id, name:site.name, piece:"repair-shop", position:[site.x,y,site.z], size:[32,height,36],
      color:site.color, yaw:site.yaw, solid:true, locked:false,
      parts:[{shape:"box", position:[0,.5,-5/12], size:[1,1,1/6]}] });
    site.stock.forEach((asset,i)=>{
      const model=vehicleAsset(asset)!;
      const u=[-18,-13,13,18][i];
      const pos=at(u,3);
      pos[1]=round(pos[1]+.04);
      out.push({ id:id+"-stock-"+asset, name:site.name+" · "+model.label,
        piece:"vehicle-"+asset, position:pos, size:[...model.size], color:model.color,
        yaw:site.yaw+(i<2?15:-15), solid:false, locked:false, parts:[], vehicle:{asset,lod:"auto"} });
    });
  }

  // Perpendicular to Sweetwater's surveyed north edge, with a short seam
  // overlap. The low end is buried in the existing terrain. No new GPS edges.
  const edge=objects.find(o=>o.id==="south-bay-street-22-0-36");
  if (!edge?.terrain || edge.name!=="Sweetwater Road") throw Error("Review the Sweetwater access tie");
  const pt=(i:number)=>edge.terrain!.points[i].map((v,k)=>edge.position[k]+edge.size[k]*v);
  const [ax,ay,az]=pt(8), [bx,by,bz]=pt(10);
  const t=(600-ax)/(bx-ax), z=az+(bz-az)*t, high=ay+(by-ay)*t;
  if (!(t>0 && t<1) || Math.abs(z-620.517)>.05 || Math.abs(high-5.9865)>.05)
    throw Error("Sweetwater surface changed. Check the dealer approach.");
  const angle=Math.atan2(bz-az,bx-ax)+Math.PI/2;
  const run=112, overlap=.22, rise=4.62;
  out.push({id:accessId, name:"Mile of Cars · Sweetwater access", piece:"dealer-apron",
    position:[round(600+(overlap-run/2)*Math.cos(angle)),round(high-4-rise/2),round(z+(overlap-run/2)*Math.sin(angle))],
    size:[run,8,10], yaw:Number((-angle*180/Math.PI).toFixed(6)), color:"#48535a", solid:true, locked:false,
    parts:[{shape:"box", position:[0,.25,0], size:[1,.5,1], rise:rise/8}]});
  return out;
}
