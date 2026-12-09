import { partTransform, type LayoutPart, type V3 } from "../document/layoutDocument.ts";
import type { SignalPart, WalkFace } from "./downtownFixtures.ts";

// The source photo has the shaft on the left. The Downtown post already
// rotates local +X toward the driver's left from the right curb. Build the
// reflected hardware along that axis, leaving every readable face unflipped.
export function mastHardware(post:SignalPart) {
  const rail=post.parts[2];
  if(post.piece!=="downtown-signal-post" || !rail || rail.solid!==false) return;
  const [w,h,d]=post.size;
  const wide=!!post.lampExtension;
  const length=rail.size[0]*w+(wide?.332*1.65:.332*1.45)*.63;
  const bottom=rail.position[1]*h, depth=wide?.39:.29;
  const z=rail.position[2]*d;
  const box=(x:number,y:number,dx:number,dy:number,dz:number,color:string):LayoutPart=>({
    shape:"box",position:[x/w-.443,y/h,z/d],size:[dx/w,dy/h,dz/d],solid:false,color,
  });
  const steel="#66737a";
  const parts=[
    box(length/2,bottom,length,.084,.09,steel),
    box(length/2,bottom+depth,length,.071,.078,steel),
    box(0,bottom+depth/2,.29,depth+.22,.29,"#c8913a"),
  ];
  const count=Math.max(3,Math.ceil(length/.91));
  for(let i=1;i<=count;i++)
    parts.push(box(length*i/count,bottom+depth/2,.046,depth,.046,steel));
  // The blade sits on the approach side of the truss. Its short version
  // clears both the pole clamp and the outermost yellow visor.
  const width=Math.min(2.85,length-.42);
  const plate:V3=[-.443+(.22+width/2)/w,(bottom+depth/2)/h,-.16/d];
  return {parts,plate,width,height:wide?.54:.44};
}

// Locate the mast for this end of the crossing, including angled approaches.
// A missing corner of a T keeps its own upright. Never borrow another site's pole.
export function mountWalkFaces(faces:WalkFace[],items:SignalPart[]):WalkFace[] {
  if(!faces.length)return faces;
  const posts=items.filter(p=>p.piece==="downtown-signal-post" && p.parts.length>=3).map(p=>({
    id:p.id,foot:partTransform(p,p.parts[0]).position,base:p.position[1],
  }));
  return faces.map(f=>{
    let best=3.65, selected;
    for(const p of posts){
      if(f.program ? p.id!==f.id : p.id.split("-post-")[0]!==f.id.split("-line-")[0]) continue;
      const dx=f.position[0]-p.foot[0], dz=f.position[2]-p.foot[2];
      const dist=Math.hypot(dx,dz);
      if(dist>=best || Math.abs(p.base-f.position[1])>.65) continue;
      const side=dx*Math.cos(f.yaw)-dz*Math.sin(f.yaw);
      if(Math.abs(side)<.46) continue;
      best=dist;
      selected={p,side:Math.sign(side)};
    }
    if(!selected)return f;
    const {p,side}=selected;
    const arm=.72*side;
    const position:V3=[p.foot[0]+arm*Math.cos(f.yaw),p.base,p.foot[2]-arm*Math.sin(f.yaw)];
    return {...f,position,arm};
  });
}
