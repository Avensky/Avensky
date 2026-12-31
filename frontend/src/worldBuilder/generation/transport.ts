import { addPiece, parseLayout, emptyLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { addScopeMembers } from "../document/layoutScopes.ts";
import { modelAsset, modelSolid } from "../models/modelCatalog.ts";
import { COASTAL_MAP_ID } from "./coastalMap.ts";

type Socket = {point:V3; yaw:number; width:number};
function rotate([x,y,z]:V3, yaw:number):V3 {
  const a=yaw*Math.PI/180;
  return [x*Math.cos(a)+z*Math.sin(a),y,z*Math.cos(a)-x*Math.sin(a)];
}

// Use the transverse edge of the collision ribbon. The chord through two
// stations has a half-step heading error on curves.
export function roadSocket(item:LayoutObject, end:boolean, deck=0):Socket {
  const asset=item.model && modelAsset(item.model.asset);
  const path=asset?.paths?.[deck];
  if (!asset || !path || !item.solid || !modelSolid("floor",item.model!)) throw Error("Choose a drivable deck");
  const before=asset.paths!.slice(0,deck).reduce((n,p)=>n+p.points.length-1,0);
  const offset=4*(before+(end?path.points.length-2:0));
  const verts=asset.colliders.find(c=>c.role==="floor")!.vertices;
  const transform=(v:V3)=>rotate(v.map((x,i)=>x*item.size[i]/asset.size[i]) as V3,item.yaw);
  const a=transform(verts[offset+(end?1:0)]), b=transform(verts[offset+(end?2:3)]);
  const x=b[0]-a[0], z=b[2]-a[2];
  return {width:Math.hypot(x,z),yaw:Math.atan2(-z,x)*180/Math.PI,
    point:item.position.map((n,i)=>n+(a[i]+b[i])/2) as V3};
}
export function measuredPiece(id:string,asset:string,position:V3) {
  const item=addPiece(emptyLayout(COASTAL_MAP_ID),"prefab-"+asset,position).objects.at(-1)!;
  return {...item,id};
}
export function fitPiece(item:LayoutObject, target:Socket, reverse=false, deck=0) {
  const input=roadSocket(item,reverse,deck);
  if (Math.abs(input.width-target.width)>.025) throw Error("Choose a matching deck width or add a transition");
  const oriented={...item,yaw:item.yaw+target.yaw-input.yaw+(reverse?180:0)};
  const start=roadSocket(oriented,reverse,deck);
  oriented.position=item.position.map((n,i)=>n+target.point[i]-start.point[i]) as V3;
  return oriented;
}
export function appendTransport(doc:WorldLayout, from:LayoutObject, asset:string, deck=0, atStart=false, reverse=false, toDeck=0) {
  const target=roadSocket(from,!atStart,deck);
  if (atStart) target.yaw+=180;
  const next=addPiece(doc,"prefab-"+asset,[0,0,0]);
  next.objects[next.objects.length-1]=fitPiece(next.objects.at(-1)!,target,reverse,toDeck);
  const parent=doc.groups?.find(group=>group.objectIds.includes(from.id));
  return parseLayout(parent ? addScopeMembers(next,parent.id,[next.objects.at(-1)!.id]) : next);
}
