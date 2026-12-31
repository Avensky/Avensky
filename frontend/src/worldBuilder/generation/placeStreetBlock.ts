import {
  degrees, layoutShapeCount, MAX_LAYOUT_BYTES, MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, parseLayout, partTransform,
  type LayoutObject, type V3, type WorldLayout,
} from "../document/layoutDocument.ts";
import { MAX_LAYOUT_GROUPS, scopeChildKind } from "../document/layoutScopes.ts";
import { snapKitSockets } from "../mapKit/sockets.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { profilePoint, roadProfile } from "../roads/roadProfiles.ts";
import { terrainFaces } from "./landSurvey.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { accessHeadroom, overlaps, projectsPastFootprint, type Site } from "./urbanFootprint.ts";

type StreetTemplate = { name: string; objects: LayoutObject[] };
type StreetPlacement = {
  layout: WorldLayout; objects: LayoutObject[]; groupId: string; origin: V3; yaw: number; snapped: boolean;
  previewOnly?: {objects: LayoutObject[]; reason: string};
};

function transform([x,y,z]: V3, yaw: number, origin: V3): V3 {
  const a=yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  return [origin[0]+c*x+s*z,origin[1]+y,origin[2]-s*x+c*z];
}

// Use the same width, traffic and height tests as dragging a street piece.
// Two profile mouths already meeting inside this block are not available.
function snapBlock(objects: LayoutObject[], existing: LayoutObject[], origin: V3, yaw: number, radius: number) {
  const targets=existing.filter(item=>item.solid);
  const mouths = objects.flatMap(item => {
    const profile=roadProfile(item.piece);
    return profile?.family==="street" ? profile.sockets.map((socket,index) =>
      ({item,index,point:profilePoint(item,profile,socket.position)})) : [];
  });
  let best: {origin: V3; yaw: number; distance: number} | undefined;
  for (const {item,index,point} of mouths) {
    if (mouths.some(m=>m.item!==item && point.every((v,i)=>Math.abs(v-m.point[i])<.001))) continue;
    const hit=snapKitSockets({...item,yaw:item.yaw+yaw},transform(item.position,yaw,origin),targets,radius);
    if (!hit || hit.lock.moving!==index || (best && best.distance<=hit.distance)) continue;
    const angle=degrees(hit.yaw-item.yaw);
    if (Math.abs(degrees(angle-yaw))>=90) continue;
    const offset=transform(item.position,angle,[0,0,0]);
    best={origin:hit.position.map((v,i)=>v-offset[i]) as V3,yaw:angle,distance:hit.distance};
  }
  return best;
}

// Two slabs may touch without their lanes actually connecting. Catch an
// attempted butt joint into a side wall, a closed T or a mismatched road.
function badJoint(moving: LayoutObject[], targets: LayoutObject[]) {
  const streets=targets.filter(o=>o.solid && roadProfile(o.piece)?.family==="street");
  for (const item of moving) {
    const profile=roadProfile(item.piece);
    if (!item.solid || profile?.family!=="street") continue;
    for (const [index,socket] of profile.sockets.entries()) {
      const [x,y,z]=profilePoint(item,profile,socket.position);
      const [dx,dz]=socket.forwardXZ, heading=item.yaw+Math.atan2(dx,dz)*180/Math.PI;
      const a=heading*Math.PI/180, u=Math.cos(a), v=Math.sin(a);
      for (const target of streets) {
        const side=Math.abs(degrees(heading-target.yaw));
        if (Math.abs(side-Math.round(side/90)*90)>.001) continue;
        const axis=Math.abs(side-90)<.001 ? 0 : 2;
        const xGap=target.position[0]-x,zGap=target.position[2]-z;
        if (Math.abs(xGap*v+zGap*u-target.size[axis]/2)>.001 ||
            Math.abs(xGap*u-zGap*v)>=target.size[2-axis]/2) continue;
        const other=roadProfile(target.piece)!;
        const elevation=target.position[1]+other.pavement*target.size[1]/other.piece.size[1];
        if (Math.abs(y-elevation)>.25) continue;
        const match=snapKitSockets(item,item.position,[target],.01);
        if (!match || match.lock.moving!==index ||
            Math.abs(degrees(match.yaw-item.yaw))>.001 || Math.abs(y-elevation)>.01) return true;
      }
    }
  }
  return false;
}

function bounds(item:LayoutObject) {
  const {min,max}=localBounds(item);
  const [x,,z]=transform([(min[0]+max[0])/2,0,(min[2]+max[2])/2],item.yaw,item.position);
  const a=item.yaw*Math.PI/180;
  return {x,z,u:Math.cos(a),v:-Math.sin(a),w:max[0]-min[0],d:max[2]-min[2],
    low:item.position[1]+min[1], high:item.position[1]+max[1]};
}

type StreetZone=Site & {ceiling:number};
function crossesTerrain(item:LayoutObject, zones:StreetZone[], floor:number) {
  for (const face of terrainFaces([item])) for (const site of zones) {
    const local=face.map(([x,y,z]): V3 => {
      const dx=x-site.x, dz=z-site.z;
      return [dx*site.u+dz*site.v,y,dz*site.u-dx*site.v];
    });
    const w=site.w/2-.0001, d=site.d/2-.0001;
    const clipped=clipFootprint(local,-w,w,-d,d);
    if (clipped.some(p=>p[1]>floor) && clipped.some(p=>p[1]<site.ceiling)) return true;
  }
  return false;
}

// Touching ends are legal. Reserve the actual rotated parking bays and
// sidewalks as well as the road, leaving gaps for the rest of the block.
function obstruction(existing: LayoutObject[], objects: LayoutObject[], y: number) {
  const zones=objects.filter(item=>item.solid).map(item=>{
    const zone=bounds(item);
    const surface=item.piece==="sidewalk" ? zone.high : y;
    return {...zone,ceiling:Math.max(surface+accessHeadroom,zone.high)};
  });
  return existing.find(item=>{
    if (item.piece==="excavated-water" || item.piece==="coastal-water-visual") {
      const site=bounds(item);
      return site.high>=y-.25 && zones.some(zone=>overlaps(zone,site));
    }
    if (!item.solid) return false;
    const ground=item.piece==="coastal-land" || (item.terrain && !item.terrain.traffic &&
      !item.terrain.trail && item.terrain.surface!=="firm");
    const floor=y+(ground ? .001 : -.001);
    if (item.parts.length) {
      const frontage=item.piece==="parcel-shop" || item.piece==="city-building";
      return item.parts.some(part=>{
        if (part.solid===false && !(frontage && projectsPastFootprint(part))) return false;
        const {position:[x,py,z],size:[w,h,d],yaw}=partTransform(item,part);
        const reach=(h+Math.abs((part.rise??0)*item.size[1]))/2;
        if (py+reach<=floor) return false;
        const site={x,z,w,d,u:Math.cos(yaw),v:-Math.sin(yaw)};
        return zones.some(zone=>py-reach<zone.ceiling && overlaps(zone,site));
      });
    }
    const site=bounds(item);
    if (site.high<=floor) return false;
    const hits=zones.filter(zone=>site.low<zone.ceiling && overlaps(zone,site));
    if (item.terrain && item.piece==="terrain-grid" && hits.length) return crossesTerrain(item,hits,floor);
    return hits.length>0;
  });
}

export function previewStreetBlock(base: WorldLayout, template: StreetTemplate, parentId:string|null,
    origin:V3, yaw=0, magnetRadius=0): StreetPlacement {
  if (origin.length!==3 || !origin.every(Number.isFinite) || !Number.isFinite(yaw) ||
      !Number.isFinite(magnetRadius) || magnetRadius<0) throw Error("Enter a valid position, rotation and snap distance.");
  if (!template.objects.length) throw Error("Choose a street plan.");
  const kind=scopeChildKind(base,parentId);
  if (!kind) throw Error("Select a block, district or the world to add a street.");
  const groups=base.groups??[];
  const taken=new Set([...base.objects.map(o=>o.id),...groups.map(g=>g.id)]);
  let n=0,id:string;
  do { id="street-block-"+(++n); }
  while (taken.has(id) || template.objects.some((_,i)=>taken.has(id+"-"+(i+1))));
  const members=template.objects.map((o,i)=>({...o,id:id+"-"+(i+1)}));
  const hit=magnetRadius>0 ? snapBlock(members,base.objects,origin,yaw,magnetRadius) : undefined;
  origin=hit?.origin??origin;
  yaw=hit?.yaw??degrees(yaw);
  const objects=members.map(o=>({...o,position:transform(o.position,yaw,origin),yaw:degrees(yaw+o.yaw)}));
  const result={origin,yaw,objects,snapped:!!hit};
  const blocked=(why:string):StreetPlacement=>({...result,layout:base,groupId:"",
    previewOnly:{objects,reason:"Plan preview only. "+why}});
  const available=MAX_LAYOUT_OBJECTS-base.objects.length;
  if (objects.length>available) return blocked("This street needs "+objects.length+" pieces. The layout has "+available+" available.");
  if (kind!=="building" && groups.length>=MAX_LAYOUT_GROUPS) return blocked("The layout is at its geographic group limit.");
  const all=[...base.objects,...objects];
  const before=layoutShapeCount(base.objects),needed=layoutShapeCount(all)-before;
  if (before+needed>MAX_LAYOUT_PARTS) return blocked("This street needs "+needed+" collision shapes. The layout has "+(MAX_LAYOUT_PARTS-before)+" available.");
  const conflict=obstruction(base.objects,objects,origin[1]);
  if (conflict) return blocked("This street overlaps "+conflict.name+". Move or rotate the block.");
  if (badJoint(objects,base.objects) || badJoint(base.objects,objects))
    return blocked("Connect matching lanes at an open street end or add a junction.");
  const objectIds=objects.map(o=>o.id);
  // Streets in an existing block belong to that block, never a new building.
  const next=kind==="building" ? groups.map(g=>g.id===parentId ? {...g,objectIds:[...g.objectIds,...objectIds]} : g)
    : [...groups,{id,name:template.name,kind,parentId,objectIds}];
  const layout=parseLayout({...base,objects:all,groups:next});
  if (new TextEncoder().encode(JSON.stringify(layout,null,2)+"\n").length>MAX_LAYOUT_BYTES)
    return blocked("The saved layout would exceed the file size limit.");
  return {...result,layout,groupId:kind==="building" ? parentId! : id};
}

export function placeStreetBlock(...args:Parameters<typeof previewStreetBlock>) {
  const placement=previewStreetBlock(...args);
  if (placement.previewOnly) throw Error(placement.previewOnly.reason);
  return placement;
}
