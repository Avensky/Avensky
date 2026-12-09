import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { controlFixture, profilePoint, roadProfile, signalMastHeight } from "./roadProfiles.ts";

export type SignalPart = LayoutObject & { signalGroup?:0|1; lampExtension?:number };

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
  return spec.arms.flatMap(([x,z],slot)=>{
    const {base}=controlFixture([x,z],spec.width,spec.piece.size[2],"signal");
    const angle=item.yaw+Math.atan2(x,z)*180/Math.PI;
    const center=profilePoint(item,spec,[base[0],spec.pavement,base[1]]);
    const scale=item.size[x?2:0]/spec.piece.size[x?2:0];
    const mount=(reach:number,y:number):V3=>[center[0]-Math.cos(angle*Math.PI/180)*reach,
      center[1]+y,center[2]+Math.sin(angle*Math.PI/180)*reach];
    const insets=Array.from({length:spec.lanes/2},(_,i)=>
      scale*(1.05+spec.shoulder+spec.laneWidth*(i+.5)));
    return signalAssembly("profile-head-"+slot,angle,mount,insets,spec.lanes,x?0:1)
      .map(child=>({...child,id:item.id}));
  });
}
