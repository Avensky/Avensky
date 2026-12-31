import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { excavationRun } from "./excavationProfile.ts";
import { landSurvey } from "./landSurvey.ts";

/** Extend the heading and grade of the real last road panel into a compact
 * dirt turnout. The terrace bears on the hillside all the way to its outer toe. */
export function torreyOverlook(roads: LayoutObject[],land: LayoutObject[]) {
  const end=roads.filter(o=>o.id.startsWith("sd-torrey-scenic-road-")).at(-1);
  const deck=end && excavationRun(end);
  if (!deck) throw Error("The gliderport turnout requires its approach road");
  const {a,b}=deck, run=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const dx=(b[0]-a[0])/run,dz=(b[2]-a[2])/run,grade=(b[1]-a[1])/run;
  const length=15,width=16,along=length/2-.25;
  const x=b[0]+dx*along,z=b[2]+dz*along,top=b[1]+grade*along-.012;
  const yaw=-Math.atan2(dz,dx)*180/Math.PI;
  const low=landSurvey(land).footprint(x,z,length,width,yaw)?.low ?? top;
  const h=Math.max(1,top-low+length*Math.abs(grade)/2+.25);
  const turnout=colliderBox("sd-gliderport-overlook","bluff-turnout",[x,top-h,z],[length,h,width],"#9d866b",yaw);
  turnout.name="Torrey Pines Gliderport overlook";
  turnout.parts[0].rise=grade*length/h;
  // The edge rail and mast are solid in Free Drive and in the editor.
  const corner=1+grade*(length/2-.4)/h;
  turnout.parts.push({shape:"box",position:[.47,corner+.52/h,0],size:[.026,.22/h,.94],color:"#756853",solid:true});
  const mastX=.29, mastZ=-.40, mastHeight=5.0;
  const mastBase=1+grade*mastX*length/h;
  turnout.parts.push({shape:"box",position:[mastX,mastBase+mastHeight/h/2,mastZ],size:[.008,mastHeight/h,.008],color:"#a6a599",solid:true});
  return turnout;
}

/** World position of the windsock swivel on the editable mast. */
export function windsockSwivel(item: LayoutObject): V3 | undefined {
  const mast=item.parts[2];
  if (item.piece !== "bluff-turnout" || !mast || mast.solid === false) return;
  const angle=item.yaw*Math.PI/180,px=mast.position[0]*item.size[0],pz=mast.position[2]*item.size[2];
  return [item.position[0]+px*Math.cos(angle)+pz*Math.sin(angle),
    item.position[1]+(mast.position[1]+mast.size[1]/2)*item.size[1],
    item.position[2]-px*Math.sin(angle)+pz*Math.cos(angle)];
}
