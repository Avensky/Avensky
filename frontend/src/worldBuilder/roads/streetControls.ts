import {scenicJunction,scenicStop} from "./scenicBoulevard.ts";
import type { LayoutObject, Piece, V3 } from "../document/layoutDocument.ts";
import { armRegulation, controlFixture, profilePoint, roadProfile, streetProgram } from "./roadProfiles.ts";
import { dedicatedMovement, movementIndication, type Movement, type StreetProgram } from "../props/trafficSignal.ts";

type Regulation="stop"|"signal"|"yield";
export type StreetControl = { program?:StreetProgram; movement?:Movement; pitch?:number; laneCount?:number; anchor:V3; facing:number; group:0|1; rule:Regulation; stopLine:V3; inbound:[number,number] };
const controls=["parkway-signal-main","parkway-signal-side"] as const;
export const yieldSignOffset=3.6;
export const yieldSignPiece:Piece={id:"roundabout-yield-sign",label:"Yield sign",category:"city-props",collection:"Street junctions",
  description:"An inverted red and white triangle on a galvanized post. Local +Z faces approaching traffic.",
  size:[1.04,3.05,.20],color:"#939c98",parts:[
    {shape:"box",position:[0,.17,-.13],size:[.078,1.30,.42],solid:true},
    {shape:"box",position:[0,.865,0],size:[.66,.05,.16],solid:true},
    {shape:"box",position:[0,.793,0],size:[.34,.075,.16],solid:true}]};
export const controlPieces:Piece[]=controls.map((id,i)=>({
  id,label:i?"Ramp approach traffic signal":"Boulevard traffic signal",category:"city-props",collection:"Street junctions",
  description:"Timed three-aspect head above a curbside mast. The approach faces local +Z.",size:[7.2,5.8,.48],color:"#818b84",
  parts:[{shape:"box",position:[.205,.43,0],size:[.025,.86,.32],solid:true},
    {shape:"box",position:[-.225,.86,0],size:[.89,.028,.32],solid:true}]
}));
controlPieces.push(yieldSignPiece, {id:"regional-stop",label:"Stop sign",category:"city-props",collection:"Street junctions",
  description:"Near-right stop sign for a marked inbound approach.",size:[1.2,2.9,.18],color:"#a1a5a6",
  parts:[{shape:"box",position:[0,.44,0],size:[.085,.88,.6],solid:true}]});
export function streetControls(item:LayoutObject):StreetControl[] {
  if(item.piece==="regional-stop"){
    const [x,y,z]=item.position,facing=item.yaw*Math.PI/180,s=Math.sin(facing),c=Math.cos(facing);
    return [{rule:"stop",group:0,facing,anchor:[x+.09*s,y+2.25,z+.09*c],inbound:[-s,-c],
      stopLine:[x-3.6*c-.12*s,y-.08,z+3.6*s-.12*c]}];
  }
  const profile=roadProfile(item.piece);
  if(profile && profile.control!=="through") {
    return profile.arms.flatMap(([dx,dz]):StreetControl[]=>{
      const rule=armRegulation(profile.control,[dx,dz]);
      if(rule==="through")return [];
      const sign=controlFixture([dx,dz],profile.width,profile.piece.size[2],rule,profile.shoulder);
      const top=profile.pavement+(profile.control==="signal"?(profile.lanes>2?5.71:5.39):2.2);
      const at=item.piece===scenicJunction?scenicStop:profile.piece.size[2]/2-1.35;
      const shift=profile.median/2+profile.laneWidth*profile.lanes/4;
      const facing=item.yaw*Math.PI/180+Math.atan2(dx,dz);
      return [{anchor:profilePoint(item,profile,[sign.head[0],top,sign.head[1]]),facing,
        program:rule==="signal"?streetProgram(item,profile):undefined,
        laneCount:profile.lanes/2,pitch:profile.laneWidth*item.size[dx?2:0]/profile.piece.size[dx?2:0],
        group:dx?0:1,rule,inbound:[-Math.sin(facing),-Math.cos(facing)],
        stopLine:profilePoint(item,profile,[dx*at+dz*shift,profile.pavement,dz*at-dx*shift])}];
    });
  }
  if(item.piece===yieldSignPiece.id){
    const [x,y,z]=item.position, facing=item.yaw*Math.PI/180, sx=Math.sin(facing),sz=Math.cos(facing);
    return [{anchor:[x,y+item.size[1]*.805,z],facing,group:0,rule:"yield",inbound:[-sx,-sz],
      stopLine:[x-yieldSignOffset*sz,y,z+yieldSignOffset*sx]}];
  }
  const which=controls.findIndex(id=>id===item.piece);
  if(which<0)return [];
  const facing=item.yaw*Math.PI/180, sx=Math.sin(facing),sz=Math.cos(facing);
  const left=item.size[0]*.21;
  const anchor:V3=[item.position[0]-left*sz,item.position[1]+item.size[1]*.79,item.position[2]+left*sx];
  const back=which===0 ? 18 : 22.35;
  const lateral=which===0 ? -7.1 : -12.3;
  return [{anchor,facing,group:which as 0|1,rule:"signal",inbound:[-sx,-sz],
    stopLine:[item.position[0]+back*sx+lateral*sz,item.position[1],item.position[2]+back*sz-lateral*sx]}];
}

// The detector remains one per approach. Only repeat the visual housings.
export function controlFaces(item:LayoutObject, fitted=false):StreetControl[] {
  const spec=roadProfile(item.piece);
  if(fitted && spec?.control==="signal")return [];
  return streetControls(item).flatMap(h=>{
    if(h.rule!=="signal")return [h];
    const pitch=h.pitch??3.1,count=h.laneCount??2;
    return Array.from({length:count},(_,i)=>({...h,
      movement:h.program?.dedicated?dedicatedMovement(i,count):undefined,
      anchor:[h.anchor[0]-i*pitch*Math.cos(h.facing),h.anchor[1],h.anchor[2]+i*pitch*Math.sin(h.facing)] as V3}));
  });
}

/** Signed distance from an approaching vehicle's front bumper. Excludes parallel traffic and other decks. */
export function controlledApproach(controls:StreetControl[],at:V3,direction:[number,number],seconds:number) {
  let nearest: {distance:number;control:StreetControl;indication:"stop"|"yield"|"red"|"amber"|"green"}|undefined;
  for(const control of controls){
    const [dx,dz]=control.inbound, x=control.stopLine[0]-at[0], z=control.stopLine[2]-at[2];
    const distance=x*dx+z*dz, offset=x*dz-z*dx;
    const pitch=control.program?.dedicated?control.pitch:undefined;
    const half=(control.laneCount??3)/2;
    const outer=(half-1)*(pitch??0);
    const movement=pitch?(offset< -outer?"left":offset>outer?"right":"through"):undefined;
    if (dx*direction[0]+dz*direction[1]<.77 || Math.abs(at[1]-control.stopLine[1])>3 ||
        Math.abs(offset)>(pitch?half*pitch:5) || distance<-.1 || distance>36 || nearest && nearest.distance<distance) continue;
    nearest={control,distance,indication:control.rule==="signal"?movementIndication(control.group,seconds,control.program,movement):control.rule};
  }
  return nearest;
}
