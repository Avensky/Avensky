import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";

export const streetsX=[-210,-98,0,42,110],streetsZ=[-416,-330,-244];
// Arcade's long western wall runs 17 degrees west of the block grid.
// Distances across the boulevard are measured normal to that frontage.
export const arcadeAngle=17;
const angle=arcadeAngle*Math.PI/180,cos=Math.cos(angle),slope=Math.tan(angle);
export const arcadeX=(z:number)=>-121-(z+330)*slope;
export function streetX(i:number,z:number,diagonal=false){
  return diagonal && i<2 ? (i===0?-260:arcadeX(z)) : streetsX[i];
}

export function parcelStreets(diagonal=false) {
  const items:LayoutObject[]=[];
  const road=(id:string,x:number,z:number,u:number,v:number,trimStart=6,trimEnd=6)=>{
    const span=Math.hypot(u-x,v-z),offset=(trimStart-trimEnd)/2/span;
    const angled=x!==u && z!==v;
    // Through slabs reach the cross-street axis. Stop the paint before
    // the entire skew mouth, including the obtuse corner on each side.
    const length=span-trimStart-trimEnd,paint=angled?1-18/length:1;
    const o=colliderBox("parcel-road-"+id,"road",[(u+x)/2+(u-x)*offset,-.3,(z+v)/2+(v-z)*offset],
      [12,.3,length],"#474e54",Math.atan2(u-x,v-z)*180/Math.PI);
    o.name=angled?"Arcade Boulevard":x===u?"Exchange Avenue":"Market cross street";
    for(const k of [-4.4,-.13,.13,4.4])o.parts.push({shape:"box",solid:false,position:[k/12,1.045,0],
      size:[.01,.06,paint],color:Math.abs(k)>1?"#f7f3de":"#ffbf53"});
    items.push(o);
  };
  const mouth=(i:number)=>diagonal && i===1?10:6;
  streetsZ.forEach((z,j)=>streetsX.forEach((_,i)=>{
    const x=streetX(i,z,diagonal),skew=diagonal && i===1;
    // Two actual intersecting corridors give the lane builder the same
    // crossing point as the slabs, without a phantom north/south spur.
    const junction=skew
      ? colliderBox("parcel-cross-"+i+"-"+j,"road",[x,-.302,z],[12,.3,20],"#474e54",90)
      : colliderBox("parcel-cross-"+i+"-"+j,"intersection",[x,-.3,z],[12,.3,12],"#474e54");
    items.push(junction);
    if(j)road("ns-"+i+"-"+j,streetX(i,streetsZ[j-1],diagonal),streetsZ[j-1],x,z,skew?0:6,skew?0:6);
    if(i && !(j===1 && i===3))road("ew-"+i+"-"+j,streetX(i-1,z,diagonal),z,x,z,mouth(i-1),mouth(i));
  }));
  road("civic",0,streetsZ[2],0,-122);
  return items;
}

export function arcadeWalk(id:string,i:number,a:number,b:number) {
  const rows=[a,b].map(z=>{
    const left=i===0?-254:arcadeX(z)+6/cos;
    const right=i===0?arcadeX(z)-6/cos:-6;
    return [[left,.04,z],[right,.04,z]] as V3[];
  });
  return terrainPatch(id,"Arcade sidewalk",rows,"#c1bbae","terrain-grid","firm");
}

export function alignFurniture(pad:LayoutObject,items:LayoutObject[]){
  if(!pad.terrain)return;
  const west=pad.position[0]<-150;
  for(const o of items){
    const [x,,z]=o.position;
    const edge=pad.position[0]+(west?1:-1)*pad.size[0]/2;
    if(Math.abs(x-edge)>10)continue;
    const inset=Math.abs(x-edge);
    o.position[0]=arcadeX(z)+(west?-1:1)*(6+inset)/cos;
    o.yaw-=arcadeAngle;
  }
}

// The scanned support extents along the street normal are 43.0 m for
// Foundry, 34.1 m for Mercantile, 38.2 m for Crown and 26.4 m for Arcade.
// Reserve the larger of the exterior and collision envelopes plus a walk.
export function frontageX(source:number,z:number){
  const distance=[-56,54,-49,41][source];
  return arcadeX(z)+distance/cos;
}

// Lightweight, editable buildings only in the wide ends of the four lots.
// Bounds use the complete landmark envelopes, including overhanging roofs.
export function infill(source:number,z:number,seed:number) {
  const items:LayoutObject[]=[];
  const strips=[[-242,-220],[],[-244],[-46,-20]][source];
  if(!strips.length)return items;
  for(const x of strips)for(const k of [-1,0,1]){
    const mix=Math.imul((seed+1)^((x+301)*13+k),0x9e3779b1)>>>0;
    const h=11+3.25*((mix>>>17)%10),w=source===2?11:16+(mix%4),d=17+((mix>>>8)%4);
    const color=["#957462","#9e9486","#737f88","#ad8668","#728485"][(mix>>>24)%5];
    const o=colliderBox("infill-"+source+"-"+(-x)+"-"+(k+1),"parcel-infill",[x,.04,z+k*22],[w,h,d],color);
    o.name="Arcade · "+(h>28?"Office tower":"Apartments");
    const roof=(dx:number,dz:number,y:number,width:number,depth:number,height:number,tint:string)=>{
      o.parts.push({shape:"box",position:[dx/w,1+y/h,dz/d],size:[width/w,height/h,depth/d],color:tint,solid:false});
    };
    roof(0,0,.14,w+.26,d+.26,.28,"#d4cab9");
    roof(0,0,.3,w-1,d-1,.16,mix%3?"#62686a":"#70865c");
    roof(w*.19,-d*.21,1.5,w*.32,d*.28,2.3,"#b3ad9d");
    for(const j of [-1,1])roof(-w*.26,d*.15+j*1.6,.78,2.5,2.4,.89,"#919a9b");
    items.push(o);
  }
  return items;
}
