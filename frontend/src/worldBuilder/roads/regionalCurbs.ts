import {gridCorner} from "./gridCorners.ts";
import type {LayoutObject, V3} from "../document/layoutDocument.ts";
import {colliderBox} from "../generation/excavation.ts";

// Pilot blocks use the existing street width, leaving two through lanes.
// The two approaches closest to the Horton bike grid are kept clear.
const parkingBlocks=new Map([
  ["bin-mid-city-0","North Park"],
  ["bin-ib-palm-3","Palm Avenue"],
]);
export const bayWidth=2.3;
export const hasCurbParking=(id:string)=>parkingBlocks.has(id) || id==="bin-city-plaza" || id==="bin-city-arcade";
const round=(v:number)=>Number(v.toFixed(6));
const degrees=180/Math.PI;

export function streetEdges(id:string,a:V3,b:V3,width:number,{start,end,gridStart,gridEnd}:{start:number;end:number;gridStart?:boolean;gridEnd?:boolean}) {
  const district=parkingBlocks.get(id);
  if(!district && !id.startsWith("bin-horton-"))return [];
  const result:LayoutObject[]=[];
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
  const grade=(b[1]-a[1])/(end-start), yaw=Math.atan2(dx,dz)*degrees;
  const elevation=(s:number)=>a[1]+(Math.max(start,Math.min(end,s))-start)*grade;
  const at=(along:number,side:number,up:number):V3=>
    [a[0]+dx*along+dz*side,elevation(along)+up,a[2]+dz*along-dx*side];
  const run=length-width-.1, scale=.22+Math.abs(run*grade)/3.5;
  if(run<12)throw Error("Sidewalk too short for ramps at "+id);
  for(const side of [-1,1]){
    const walk=colliderBox(id+"-walk-"+(side+1),"sidewalk",at(length/2,side*(width/2+1.1),-.2),
      [run,scale,2.2],"#b8afa2",yaw-90);
    walk.name=(district??"Downtown")+" · curb and crossings";
    walk.parts=[];
    // Local +X follows the grade. Lower both landings across the full
    // zebra stripe, then climb continuously back to the raised sidewalk.
    const panel=(start:number,end:number,h0:number,h1:number,cut=0)=>{
      const mid=(start+end-run)/2, span=end-start;
      const low=elevation((length-run)/2+start)+h0;
      const high=elevation((length-run)/2+end)+h1;
      const top=(low+high)/2-walk.position[1];
      const rise=round((high-low)/scale);
      walk.parts.push({shape:"box",position:[round(mid/run),round((top-.11)/scale),round(-side*cut/4.4)],
        size:[round(span/run),round(.22/scale),round(1-cut/2.2)],rise,solid:true});
      // In Horton the renderer batches this trim directly from the ramp.
      if(district && !cut)walk.parts.push({shape:"box",position:[round(mid/run),round((top+.004)/scale),round(side*(1.1-.09)/2.2)],
        size:[round(span/run),round(.008/scale),round(.18/2.2)],rise,solid:false,color:"#dfd8c9"});
    };
    const left=start?start-(length-run)/2:4.7;
    const right=end<length?length-end-(length-run)/2:4.7;
    panel(left,run-right,.15,.15);
    for(const end of [false,true]){
      const section=(x:number,y:number,h:number,k:number,cut=0)=>
        end?panel(run-y,run-x,k,h,cut):panel(x,y,h,k,cut);
      if(end?gridEnd:gridStart){
        const {radius,near,far,height,lip}=gridCorner;
        // This object's original envelope begins 5 cm after the curb line.
        // Stop precisely at the adjacent corner piece and share its elevation.
        section(radius-.05,near-.05,height,lip);
        section(near-.05,far-.05,lip,lip);
        section(far-.05,end?right:left,lip,height);
        continue;
      }
      // Two short setbacks turn the curb away from the swept corner.
      section(0,.3,.012,.012,.46);
      section(.3,.7,.012,.012,.12);
      section(.7,2.85,.012,.012);
      section(2.85,end?right:left,.012,.15);
    }
    result.push(walk);
    if(!district)continue;
    const depth=6.5,count=5;
    if(length/2-count*depth/2<12 || width-2*bayWidth<6 || Math.abs(grade)>.015)
      throw Error("Insufficient curb parking clearance at "+id);
    for(let i=0;i<count;i++){
      const d=length/2+(i-(count-1)/2)*depth;
      // Local +Z is the direction of travel. The existing reservation
      // system takes the car pose from the marker pivot, 3 mm above ground.
      const bay=colliderBox("curb-park-"+id+"-"+(side+1)+"-"+i,"parking-bay",
        at(d,side*(width-bayWidth)/2,.003),[bayWidth,.1,depth],"#eee7d4",yaw+(side>0?180:0),false);
      bay.name=district+" · "+(side*dx>0?"W":"E")+(i+1);
      bay.parts=(i===0?[-1,1]:[-side]).map(end=>({shape:"box",solid:false,
        position:[0,round((.018-end*side*grade*depth/2)/.1),end*.5],
        size:[.9,.12,.018]}));
      result.push(bay);
    }
  }
  return result;
}
