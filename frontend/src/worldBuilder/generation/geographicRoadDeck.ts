import type { V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { floorOverlap } from "./excavationProfile.ts";
import { paintHighway } from "./lakeAster.ts";
const radians=Math.PI/180;
const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
export function makeDeck(id:string,a:V3,b:V3,width:number) {
  // Keep the exact authored endpoints in the standard excavation envelope.
  // fitBendJoints subsequently adjusts the visible floor and paint at a miter.
  const length=distance(a,b), envelope=length+floorOverlap(width), outer=width/Math.cos(Math.PI/6)+2;
  const rise=(b[1]-a[1])*envelope/length, scale=Math.max(.6,(.55+Math.abs(rise)*.5)/1.9);
  const yaw=Math.atan2(b[0]-a[0],b[2]-a[2])/radians;
  const p:V3=[(a[0]+b[0])/2,(a[1]+b[1])/2-.5,(a[2]+b[2])/2];
  const deck=colliderBox(id,"excavated-road",p,[outer,.5,envelope],"#424749",yaw);
  if (Math.abs(rise)>1e-8) {
    deck.yaw-=90;deck.size=[envelope,scale,outer];
    deck.parts[0]={shape:"box",position:[0,.25/scale,0],size:[1,.5/scale,1],rise:rise/scale,solid:true};
  }
  paintHighway(deck,width);
  return deck;
}
