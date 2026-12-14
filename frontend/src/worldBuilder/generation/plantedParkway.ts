import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { catalogPiece } from "./miniSanDiegoDestinations.ts";
import { landSurvey } from "./landSurvey.ts";
import type { freewayDiamond } from "./freewayInterchange.ts";

type Diamond=ReturnType<typeof freewayDiamond>;

/** The cross street stays open through each ramp terminal. Landscape islands start
 * past the far crosswalk, with a clear approach to the end roundabout. */
export function plantedParkway(diamond:Diamond,groundObjects:LayoutObject[]) {
  const street=diamond.crossStreet, result:LayoutObject[]=[];
  const ground=landSurvey(groundObjects);
  const gates=diamond.signalMouths, crossingX=(gates[0][0]+gates[1][0])/2;
  const end=street.points.at(-1)!;
  // The western taper connects the existing foothill street. Landscape begins on the level four-lane section.
  const level=street.points[1], y=level[1], z=end[2], half=street.width/2;
  const open=(x:number,margin:number)=>x>level[0]+margin && x<end[0]-margin &&
    gates.every(p=>Math.abs(x-p[0])>margin);
  const box=(name:string,piece:string,at:V3,size:V3,color:string,yaw=0,solid=true)=>{
    const o=colliderBox("sd-valley-"+name,piece,at,size,color,yaw,solid);
    result.push(o);return o;
  };
  for(let x=Math.ceil((level[0]+3)/9)*9;x<end[0]-7;x+=9) {
    if(!open(x,11))continue;
    for(const side of [-1,1]) {
      box("dash-"+x+"-"+side,"lane-paint",[x,y+.014,z+side*5.35],[3.2,.021,.13],"#e8e6d9",0,false);
    }
  }
  // Long islands are individual editable units; their groundcover is instanced separately.
  const breaks=[level[0]+4,...gates.map(p=>p[0]),end[0]];
  for(let i=0;i<breaks.length-1;i++) {
    const lo=breaks[i]+(i?13:2), hi=breaks[i+1]-(i===2?17:13);
    if(hi-lo<3)continue;
    for(const side of [0,-1,1]) {
      const pz=z+side*(half+1.6), mid=(hi+lo)/2, len=hi-lo;
      const h=side? .19:.20, w=side?2.3:2.7;
      const item=box("bed-"+i+"-"+(side+1),"parkway-planting-bed",[mid,y-.025,pz],[w,h,len],"#b7b29d",90);
      item.name=side?"Sidewalk planting strip":"Raised planted median";
      item.parts.push({shape:"box",position:[0,1.02,0],size:[1-.28/w,.08,1-.3/len],solid:false,color:"#647348"});
      for(let px=lo+4;px<=hi-3;px+=13.4){
        if(Math.abs(px-crossingX)<18 || !open(px,16))continue;
        const palm=catalogPiece("scene-valley-palm-"+i+"-"+(side+1)+"-"+Math.round(px),"coastal-feather-palm",
          [px,y+h-.04,pz],((px*13+side*33)%360),.81+(Math.abs(Math.floor(px))%4)*.055);
        result.push(palm);
      }
    }
  }
  for(const [i,gate] of gates.entries()){
    // Inbound ramp is on the north side of the west terminal and the south side of the east terminal.
    const approaches=[[1,0],[-1,0],i===0?[0,-1]:[0,1]];
    for(const [j,[dx,dz]] of approaches.entries()){
      const fore=j===2?half+2.35:9, shift=j===2?0:5.2;
      const cx=gate[0]+dx*fore+dz*shift,cz=gate[2]+dz*fore-dx*shift;
      const width=j===2?3.65:7.45;
      box("stopbar-"+i+"-"+j,"lane-paint",[cx,y+.019,cz],[dx?.45:width,.025,dx?width:.45],"#ecebe1",0,false);
      // Crosswalks on the arterial stop short of the median nose.
      if(j!==2)for(let k=-4;k<=4;k++)
        box("walkpaint-"+i+"-"+j+"-"+(k+4),"lane-paint",[gate[0]+dx*(fore-2),y+.017,z+k*1.94],
          [1.7,.022,.54],"#e7e4d7",0,false);
      const hx=gate[0]-dx*9+dz*(half+1.3),hz=z-dz*9-dx*(half+1.3);
      // Inbound poles stand clear of both decks. The terminal was graded to y.
      const object=catalogPiece("sd-valley-signal-"+i+"-"+j,j===2?"parkway-signal-side":"parkway-signal-main",
        [hx,Math.max(y, Math.min(y+.3,ground(hx,hz)??y)),hz],Math.atan2(dx,dz)*180/Math.PI);
      result.push(object);
    }
  }
  return result;
}
