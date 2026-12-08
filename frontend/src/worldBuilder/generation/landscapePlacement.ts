import { parseLayout, type LayoutGroup, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { isWaterRegion } from "./waterRegions.ts";
import { scopeBounds, scopeObjects } from "../document/layoutScopes.ts";
import { withLayoutMap, type MapDocument } from "../document/mapDocument.ts";
import { fitWaterfrontOcean } from "./waterfrontOcean.ts";

export const sides=["North","East","South","West"] as const;
type Side=typeof sides[number];
export const livePieceLimit=2048;
export const landscapeDecoration=(o:LayoutObject)=>o.piece==="scenic-pine" || o.piece==="scenic-rock" ||
  (!o.solid && o.piece.startsWith("stage-tree-") && /(?:^|-)aster-pine-\d+-\d+$/.test(o.id));

// Reserve authored land, planned districts and spawns. The harbor's ambient ocean
// can surround the addition. Rivers and lakes keep their own water and bed.
function occupied(base:WorldLayout) {
  const objects=base.objects.filter(o=>!(o.piece==="coastal-water-visual" && o.id.startsWith("sea-")) &&
    !(o.piece==="harbor-seabed" && o.id.startsWith("bed-sea-")));
  const bounds=scopeBounds({...base,objects},null);
  const points=base.spawns?.map(s=>s.position) ?? [];
  const extent=bounds ?? (points.length ? {min:[...points[0]] as V3,max:[...points[0]] as V3} : null);
  if (extent) for (const p of points) for (const i of [0,2]) {
    extent.min[i]=Math.min(extent.min[i],p[i]-6);
    extent.max[i]=Math.max(extent.max[i],p[i]+6);
  }
  return extent;
}

export function placeLandscape(base:WorldLayout, source:WorldLayout, side:Side, map?:MapDocument|null, anchor:string|null=null) {
  const area=scopeBounds(source,null);
  if (!area) throw Error("This landscape has no pieces.");
  const previous=anchor ? scopeBounds(base,anchor) : occupied(base);
  const shift:V3=[0,0,0];
  if (previous) {
    const axis=side==="East" || side==="West" ? 0 : 2;
    const cross=2-axis;
    shift[axis]=side==="East" || side==="South" ? Math.ceil(previous.max[axis]+12-area.min[axis])
      : Math.floor(previous.min[axis]-12-area.max[axis]);
    shift[cross]=Math.round((previous.max[cross]+previous.min[cross]-area.max[cross]-area.min[cross])/2);
  }
  // Keep the shoreline and its physical bed above a flat support plane on legacy drafts.
  const water=source.objects.find(isWaterRegion);
  const waterfront=source.objects.some(o=>o.id==="waterfront-bed" && o.terrain);
  if (water && base.ground!==false) {
    let floor=water.position[1];
    if (waterfront ||
        (water.piece==="excavated-water" && !source.objects.some(o=>o.piece==="harbor-seabed"))) {
      for (const o of source.objects) if (o.terrain && o.solid) floor=Math.min(floor,o.position[1]);
    }
    shift[1]=Math.max(0,(map?.surface.road_y??0)+.2-floor);
  }
  const move=(point:V3)=>point.map((n,i)=>n+shift[i]) as V3;
  if (anchor) {
    const owned=new Set(scopeObjects(base,anchor,{recursive:true}).map(o=>o.id));
    const min=move(area.min),max=move(area.max);
    const overlaps=(a:V3,b:V3)=>[0,2].every(k=>a[k]<max[k] && b[k]>min[k]);
    for (const o of base.objects) {
      if (owned.has(o.id) || o.piece==="harbor-seabed" || o.piece==="coastal-water-visual") continue;
      const angle=o.yaw*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
      const [x,,z]=o.position,w=(o.size[0]*c+o.size[2]*s)/2,d=(o.size[2]*c+o.size[0]*s)/2;
      if(overlaps([x-w,0,z-d],[x+w,0,z+d])) throw Error("This side overlaps "+o.name+". Choose another direction.");
    }
    if(base.spawns?.some(p=>overlaps(p.position,p.position))) throw Error("This side covers a spawn. Choose another direction.");
    if(base.groups?.some(g=>g.bounds && overlaps(g.bounds.min,g.bounds.max))) throw Error("This side overlaps a planned area.");
  }
  const ids=new Set([...base.objects,...(base.groups??[])].map(o=>o.id));
  let n=1;
  while ([...ids].some(id=>id==="land-"+n || id.startsWith("land-"+n+"-"))) n++;
  const id="land-"+n;
  let host=base;
  if (waterfront && water) {
    const shoreBounds=scopeBounds(source,"waterfront-shore");
    const inset=fitWaterfrontOcean(base,shoreBounds??area,shift,id);
    host=inset.host;
    if (inset.level!==undefined) {
      const offset=inset.level-(water.position[1]+water.size[1]);
      if (base.ground!==false && offset < shift[1]-.001)
        throw Error("The harbor water is too low for this map's flat ground. Choose another side.");
      shift[1]=offset;
    }
  }
  const names=new Set(base.groups?.filter(g=>g.kind==="district").map(g=>g.name));
  let name=source.title;
  for(let i=2;names.has(name);i++) name=source.title.slice(0,70)+" ("+i+")";
  // The naval launcher looks up one named berth per team. Adopt the first
  // authored berth when adding a marina, and retain an existing world's berths.
  const newBerths = new Set(source.objects.filter(o => o.piece === "naval-berth" &&
    /^naval-berth-(red|blue)$/.test(o.id) && !ids.has(o.id)).map(o => o.id));
  const key=(key:string)=>newBerths.has(key) ? key : id+"-"+key;
  // Reduce only incoming decoration when the live piece or shape budget is tight.
  // Preserve the existing project, road panels, water, terrain and tunnel geometry.
  const decor=source.objects.filter(landscapeDecoration);
  const omit=new Set<string>();
  const reserve=Math.max(0,host.objects.length+source.objects.length-livePieceLimit);
  const thin=(n:number)=>{
    omit.clear();
    for(let i=0;i<n;i++) omit.add(decor[Math.floor(i*decor.length/n)].id);
  };
  if (reserve<=decor.length) thin(reserve);
  const assemble=()=>{
    const objects=source.objects.filter(o=>!omit.has(o.id)).map(o=>({...o,id:key(o.id),position:move(o.position)}));
    const members=new Set(source.groups?.flatMap(g=>g.objectIds));
    const groups:LayoutGroup[]=[
      ...(host.groups??[]),
      {id,kind:"district",parentId:null,name,
        objectIds:source.objects.filter(o=>!omit.has(o.id) && !members.has(o.id)).map(o=>key(o.id))},
      ...(source.groups??[]).map((g):LayoutGroup=>{
        // An inserted waterfront occupies one district. Keep each dock under
        // its slip group in the next available level of the editor hierarchy.
        const parent = waterfront && g.kind === "block" && g.parentId ? key(g.parentId) : id;
        return {
          id:key(g.id),name:g.name,kind:parent === id ? "block" : "building",parentId:parent,
          objectIds:g.objectIds.filter(member=>!omit.has(member)).map(key),
          ...(g.bounds ? {bounds:{min:move(g.bounds.min),max:move(g.bounds.max)}} : {}),
        };
      }),
    ];
    const empty=!base.objects.length && !base.spawns?.length && base.base==="replace";
    return parseLayout({...host,groups,objects:[...host.objects,...objects],
      ...(empty ? {spawns:source.spawns?.map(s=>({...s,position:move(s.position)}))} : {}),
      ...(base.base==="replace" && base.repeat!==false ? {repeat:false} : {}),
    });
  };
  let doc:WorldLayout;
  try { doc=assemble(); }
  catch(error) {
    if (!(error instanceof Error) || !/Layout limit: .* shapes/.test(error.message) || !decor.length) throw error;
    thin(decor.length);
    doc=assemble();
  }
  const bytes=new TextEncoder().encode(JSON.stringify(map ? withLayoutMap(map,doc) : doc)).length;
  return {base,doc,id,shift,previous,omitted:omit.size,area:{min:move(area.min),max:move(area.max)},
    live:doc.objects.length<=livePieceLimit && bytes<=2*1024*1024};
}
