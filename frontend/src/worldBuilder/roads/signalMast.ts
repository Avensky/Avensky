import { partTransform, type V3 } from "../document/layoutDocument.ts";
import type { SignalPart, WalkFace } from "./downtownFixtures.ts";

// Horizontal distances start at the shaft and increase over the road.
// The saved top rail supplies the measured lane span even on rotated streets.
export function mastHardware(post:SignalPart) {
  const rail=post.parts?.[2];
  if(post.piece!=="downtown-signal-post" || !rail || rail.solid!==false) return;
  const [w,h]=post.size;
  const wide=!!post.lampExtension;
  const length=rail.size[0]*w+.63*.332*(wide ? 1.65 : 1.45);
  const tip=rail.position[1]*h;
  const rise=Math.min(.84,length*.14);
  const elevation=(x:number)=>tip-rise*(1-x/length)**2;
  // Leave the outer lane head clear, including on a short single-lane arm.
  const bladeWidth=wide ? Math.min(1.98,length*.32) : Math.min(1.85,length*.60);
  const center=wide ? Math.min(length*.28,1.79) : length*.49;
  const height=wide ? .54 : .46;
  const hangers=[center-bladeWidth*.36,center+bladeWidth*.36];
  const top=elevation(hangers[0])-.30;
  const plate:V3=[-.443+center/w,(top-height/2)/h,0];
  const lampReach=.813*w+(post.lampExtension??0);
  const lampHeight=.974*h+1.34;
  return {length,elevation,plate,width:bladeWidth,height,hangers,top,lampReach,lampHeight};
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
    const arm=.50*side;
    const position:V3=[p.foot[0]+arm*Math.cos(f.yaw),p.base,p.foot[2]-arm*Math.sin(f.yaw)];
    return {...f,position,arm};
  });
}
