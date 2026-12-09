import type { Movement, StreetProgram } from "../props/trafficSignal.ts";
import { regionalHead } from "./regionalSignals.ts";
import { partTransform, makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { controlFixture, profilePoint, roadProfile, signalMastHeight, streetProgram } from "./roadProfiles.ts";

export type SignalPart = LayoutObject & { signalGroup?:0|1; lampExtension?:number;
  program?:StreetProgram; movement?:Movement; adjacentId?:string; repeater?:boolean };

// Reuse the measured Roadworks post and head pivots. Positive reach goes
// left from the far-right mast, as seen by the approaching driver.
export function signalAssembly(id:string, angle:number, mount:(reach:number,y:number)=>V3,
  insets:number[], lanes=2, group?:0|1) {
  const post=pieceById("downtown-signal-post")!;
  const pole:SignalPart=makePieceObject(post,id.replace("-head-","-post-"),"Traffic signal",mount(.443*post.size[0],0),angle+180);
  const wide=lanes>2;
  if(wide){
    pole.size[1]=signalMastHeight(lanes);
    pole.lampExtension=lanes===4?1.6:2.7;
  }
  const bottom=wide?5.1:4.85;
  const heads=insets.map((inset,i)=>{
    const head:SignalPart=makePieceObject(pieceById("downtown-signal-head")!,i?id+"-"+i:id,"Signal head",mount(inset,bottom),angle+90);
    if(group!==undefined)head.signalGroup=group;
    head.size=head.size.map(v=>v*(wide?1.65:1.45)) as V3;
    head.parts=[{shape:"box",position:[.16,.5,-.16],size:[.48,1,.66],solid:false}];
    return head;
  });
  const [w,h,d]=pole.size, head=heads[0];
  // A shared pair of rails supports all heads. The tip meets the clip on
  // the innermost housing. No extra collision boxes hang in the travel path.
  const reach=Math.max(...insets)-head.size[2]*.44;
  for(const level of [.02,.98]){
    pole.parts.push({shape:"box",solid:false,
      position:[reach/2/w-.443,(bottom+level*head.size[1])/h,.16*head.size[0]/d],
      size:[reach/w,(wide?.10:.072)/h,.078/d]});
  }
  return [pole,...heads];
}

// Visuals belong to their parent piece. No duplicate saved objects or lanes.
export function profileSignals(item:LayoutObject):SignalPart[] {
  const spec=roadProfile(item.piece);
  if(spec?.control!=="signal")return [];
  // World Builder can name the two local axes as "East St & North Ave".
  // Only explicit pairs produce signage, never the generic piece label.
  const streets=item.name.split(" & ").map(name=>name.trim());
  return spec.arms.flatMap(([x,z],slot)=>{
    const {base}=controlFixture([x,z],spec.width,spec.piece.size[2],"signal");
    const angle=item.yaw+Math.atan2(x,z)*180/Math.PI;
    const center=profilePoint(item,spec,[base[0],spec.pavement,base[1]]);
    const scale=item.size[x?2:0]/spec.piece.size[x?2:0];
    const mount=(reach:number,y:number):V3=>[center[0]-Math.cos(angle*Math.PI/180)*reach,
      center[1]+y,center[2]+Math.sin(angle*Math.PI/180)*reach];
    const insets=Array.from({length:spec.lanes/2},(_,i)=>
      scale*(1.05+spec.shoulder+spec.laneWidth*(i+.5)));
    const program=streetProgram(item,spec);
    const [post,...heads]=signalAssembly("profile-head-"+slot,angle,mount,insets,spec.lanes,x?0:1);
    if(streets.length===2 && streets.every(Boolean))post.name="Signal · "+streets[x?1:0];
    const movements=["right","through","left"] as const;
    const parts:SignalPart[]=[post,...heads.map((head,i)=>({...head,program,
      movement:program.dedicated?movements[i]:undefined}))];
    // A return on the same pole faces the street on the driver's left.
    // At a T, never show a light toward the missing fourth arm.
    if(spec.lanes>=4 && spec.arms.some(([u,v])=>u===-z && v===x)){
      parts.push({...sideHead(post,angle-90,true),signalGroup:x?1:0,program,
        movement:program.dedicated?"through":undefined});
    }
    return parts.map(child=>({...child,id:item.id}));
  });
}

// The second housing and its supports turn together around the same shaft.
// It belongs to the mast in the editor, but reads the adjacent approach.
function sideHead(pole:LayoutObject,facing:number,wide:boolean):SignalPart {
  const [x,,z]=partTransform(pole,pole.parts[0]).position;
  const yaw=facing+90, a=yaw*Math.PI/180, reach=.68;
  const head:SignalPart=makePieceObject(pieceById("downtown-signal-head")!,pole.id,"Cross-street signal",
    [x,pole.position[1]+(wide?5.1:4.85),z],yaw);
  head.repeater=true;
  head.size=head.size.map(v=>v*(wide?1.65:1.45)) as V3;
  const [w,h,d]=head.size;
  head.position[0]+=Math.sin(a)*reach-Math.cos(a)*.16*w;
  head.position[2]+=Math.cos(a)*reach+Math.sin(a)*.16*w;
  head.parts=[{shape:"box",position:[.16,.5,-.16],size:[.48,1,.66],solid:false}];
  for(const y of [.02,.98]){
    head.parts.push({shape:"box",position:[.16,y,-reach/(2*d)-.1],size:[.08/w,.075/h,reach/d-.2],solid:false});
  }
  return head;
}

export function regionalRepeaters(items:LayoutObject[],network:LayoutObject[]=items):SignalPart[] {
  const poles=items.filter(o=>o.piece==="downtown-signal-post" && regionalHead(o.id.replace("-post-","-head-")));
  if(!poles.length)return [];
  const bars=network.filter(o=>o.piece==="lane-paint" && o.id.includes("-signal-line-"));
  return poles.flatMap(pole=>{
    const prefix=pole.id.split("-post-")[0];
    // Bar yaw is the actual street bearing minus 90 degrees. Search within
    // the junction, so the diagonal Barrio Logan arm keeps its own phase.
    const bar=bars.find(b=>b.id.startsWith(prefix+"-line-") && Math.cos((b.yaw-pole.yaw)*Math.PI/180)>.75);
    if(!bar)return [];
    const adjacentId=prefix+"-head-"+bar.id.split("-line-")[1].split("-")[0];
    if(!regionalHead(adjacentId))return [];
    return [{...sideHead(pole,bar.yaw+90,false),adjacentId}];
  });
}

export type WalkFace={arm?:number; id:string; position:V3; yaw:number; site?:NonNullable<ReturnType<typeof regionalHead>>; program?:StreetProgram};
export function walkFaces(item:LayoutObject):WalkFace[] {
  const spec=roadProfile(item.piece);
  if(spec?.control==="signal"){
    const program=streetProgram(item,spec);
    const d=spec.piece.size[2]/2-1.65;
    return spec.arms.flatMap(([x,z])=>[-1,1].map(side=>{
      const k=side*(spec.width/2+1.2);
      return {id:item.id,program,position:profilePoint(item,spec,[d*x+z*k,spec.pavement,d*z-x*k]),
        yaw:item.yaw*Math.PI/180+Math.atan2(x,z)-side*Math.PI/2};
    }));
  }
  if(item.piece!=="lane-paint")return [];
  const line=/^(bin-.+-signal)-line-(\d+)-\d+$/.exec(item.id);
  const site=line && regionalHead(line[1]+"-head-"+line[2]);
  if(!site)return [];
  const yaw=item.yaw*Math.PI/180;
  return [-1,1].map(side=>{
    const {position}=partTransform(item,{shape:"box",position:[-1/item.size[0],0,-side*(.5+1.05/item.size[2])],size:[1,1,1]});
    return {id:item.id,site,position,yaw:yaw+(side===1?0:Math.PI)};
  });
}
