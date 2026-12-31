import {streetSection, type DirectedLanes, type StreetLanes} from "./streetSection.ts";
import {boulevardParts, isScenicRoad, scenicJunction, scenicStreet} from "./scenicBoulevard.ts";
import type { LayoutObject, LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";
import type { Socket } from "../mapKit/catalog.ts";

export type TrafficSocket = Socket & {traffic?:{inbound:number;outbound:number}};

type Family = "street" | "freeway" | "viaduct";
type Control = "through" | "stop" | "signal" | "minor-stop";
type Axis = readonly [number,number];
export type RoadProfile = {
  piece: Piece; family: Family; lanes: number; width: number; laneWidth: number;
  median: number; shoulder: number; pavement: number; arms: Axis[]; sockets: TrafficSocket[]; control: Control;
  flow?: DirectedLanes;
};
// Both axes use the same lane recipe. The west and north mouths enter in
// the positive axis direction. Scenic pieces retain their dedicated bays.
function incoming([x,z]:Axis,lanes:number,flow?:DirectedLanes) {
  return flow ? (x+z<0 ? flow.forward : flow.backward) : z===-1 ? Math.ceil(lanes/2) : Math.floor(lanes/2);
}
export function inboundLanes(spec:RoadProfile,arm:Axis) {
  return incoming(arm,spec.lanes,spec.flow);
}
const north: Axis=[0,-1], east: Axis=[1,0], south: Axis=[0,1], west: Axis=[-1,0];
const specs=new Map<string,RoadProfile>();
export function armRegulation(control: Control, [dx]: Axis) {
  return control === "minor-stop" ? dx === 0 ? "stop" : "through" : control;
}
export const signalMastHeight=(lanes:number)=>lanes>=6?8:lanes===4?7.65:7;
export const streetLaneWidth=3.35;
export const turnJunction="junction-cross-arrows-6";
export function streetProgram(item:LayoutObject,spec:RoadProfile) {
  const scale=Math.max(item.size[0]/spec.piece.size[0],item.size[2]/spec.piece.size[2]);
  return {dedicated:item.piece===turnJunction||item.piece===scenicJunction,clearance:Math.ceil(spec.width*scale)+2};
}
function profile(family: Family, lanes: number, arms: Axis[], control: Control, id: string, label: string, bikes=false, flow?:DirectedLanes) {
  const street=family==="street", intersection=control!=="through" || arms[0]===west;
  const scenic=isScenicRoad(id);
  const section=street && !scenic ? streetSection({lanes:flow??lanes as StreetLanes,bikes,left:"none",right:"none"}) : null;
  const laneWidth=section?.laneWidth ?? (street ? streetLaneWidth : 3.65);
  const shoulder=section?.shoulder ?? (scenic ? 2.8 : 1.45);
  const median=section?.median ?? (street ? 2.8 : 1.6);
  const width=(scenic?10:lanes)*laneWidth+2*shoulder+median;
  const span=scenic ? (intersection?150:42) : intersection ? width+12 : 36;
  const pavement=family==="viaduct" ? 8.4 : .34;
  // Keep the saved vertical scale reference stable for existing pavement and sockets.
  const size: V3=[intersection ? span : width,pavement+(control==="signal" ? 5.8 : control==="stop" || control==="minor-stop" ? 3.1 : 1.2),span];
  const parts: LayoutPart[]=[];
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=true) {
    parts.push({shape:"box",position:[x/size[0],y/size[1],z/size[2]],size:[w/size[0],h/size[1],d/size[2]],color,solid});
  }
  const thickness=family==="viaduct" ? .65 : .34;
  if(!scenic)box(0,pavement-thickness/2,0,size[0],thickness,span,"#44484a");
  // To local +Z the right-hand carriageway lies on the -X side.
  const negative=incoming(north,lanes,flow), positive=lanes-negative;
  const split=(negative-positive)*laneWidth/2;
  if(scenic)boulevardParts(box,arms,intersection,span/2,width/2,pavement);
  else if (!intersection) {
    for (const side of [-1,1]) {
      const count=side<0 ? negative : positive;
      const paint=(x:number,z:number,length:number,color:string)=>box(x,pavement+.013,z,.12,.025,length,color,false);
      paint(side*(width/2-shoulder+.18),0,span,"#e9e8de");
      if(median)paint(split+side*(median/2+.11),0,span,"#e3b94b");
      for(let i=1;i<count;i++) for(let z=-span/2+2;z<span/2;z+=9)
        paint(split+side*(median/2+i*laneWidth),z,3.2,"#e9e8de");
    }
    if (median>1 && street) {
      box(split,pavement+.075,0,median,.15,span,"#c7bfaa");
      box(split,pavement+.151,0,median-.32,.028,span-.16,"#6b7852",false);
    }
    if (!street) {
      for(let i=0;i<6;i++) {
        const z=(i-2.5)*span/6;
        box(split,pavement+.14,z,.79,.28,span/6-.055,"#b0aa99");
        box(split,pavement+.58,z,.49,.60,span/6-.055,"#c3beae");
      }
    }
    if (family==="viaduct") {
      box(0,pavement-1.075,0,width-.85,.85,span,"#a6a598");
      for(const side of [-1,1]) {
        box(side*width*.24,(pavement-1.5)/2,0,1.35,pavement-1.5,2.05,"#a4a498");
        box(side*(width/2-.23),pavement+.43,0,.46,.86,span,"#c3c0b3");
      }
    }
  } else {
    for(const [dx,dz] of arms) {
      const rule=armRegulation(control,[dx,dz]);
      const count=incoming([dx,dz],lanes,flow);
      if(rule!=="through" && count) {
        const fixture=controlFixture([dx,dz],width,span,rule);
        const poleHeight=control==="signal" ? signalMastHeight(lanes) : 2.6;
        box(fixture.base[0],pavement+poleHeight/2,fixture.base[1],.16,poleHeight,.16,"#929a95");
        if(control==="signal") {
          const reach=1.05+shoulder+laneWidth*(count-.5);
          const x=fixture.base[0]-dz*reach/2,z=fixture.base[1]+dx*reach/2;
          box(x,pavement+(lanes>2?6.3:5.9),z,Math.max(.15,Math.abs(dz)*reach),.1,
            Math.max(.15,Math.abs(dx)*reach),"#8d9591",false);
        }
      }
      const stopAt=span/2-1.35;
      const d=stopAt-1.1, across=count*laneWidth;
      // One stop bar only across inbound lanes. The far side stays open to an exiting vehicle.
      if(rule!=="through") {
        const shift=width/2-shoulder-across/2;
        if(count)box(dx*stopAt+dz*shift,pavement+.018,dz*stopAt-dx*shift,
          Math.abs(dz)*across+Math.abs(dx)*.4,.028,Math.abs(dx)*across+Math.abs(dz)*.4,"#eceadf",false);
        for(let i=-lanes;i<=lanes;i++){
          const k=i*laneWidth/2;
          box(dx*d+dz*k,pavement+.015,dz*d-dx*k,Math.abs(dz)*.5+Math.abs(dx)*1.35,.025,
            Math.abs(dx)*.5+Math.abs(dz)*1.35,"#dfded3",false);
        }
      }
    }
    // Curb the corners and close unused mouths. There is no driving socket on a closed edge.
    // Recess the inside corner of each sidewalk for the swept width of a car.
    // Three stepped curb returns use ordinary solid boxes in the saved piece.
    const half = span/2, edge = width/2, radius = Math.min(3.4, half-edge);
    // A T has just two turning corners. Keep the opposite curb continuous
    // across the entire through street instead of paving a fourth stub.
    const tee=arms.length===3 && !arms.includes(south);
    if(tee)box(0,pavement+.075,(half+edge)/2,span,.15,half-edge,"#c5bfaf");
    for(const sx of [-1,1]) for(const sz of tee?[-1]:[-1,1]) {
      for (let i=0;i<4;i++) {
        const start = edge+radius*i/3, end = i===3 ? half : edge+radius*(i+1)/3;
        const setback = radius*(1-Math.sqrt(1-(1-i/3)**2));
        const inner = edge+setback;
        box(sx*(half+inner)/2,pavement+.075,sz*(start+end)/2,half-inner,.15,end-start,"#c5bfaf");
      }
    }
    for(const side of [north,east,south,west]) if(!tee && !arms.includes(side))
      box(side[0]*(span/2-.4),pavement+.095,side[1]*(span/2-.4),side[0] ? .8 : width,.19,side[1] ? .8 : width,"#bfb9a9");
  }
  const sockets=arms.map(([x,z]):TrafficSocket=>{
    const inbound = incoming([x,z],lanes,flow);
    return { position:[x*span/2,pavement,z*span/2], forwardXZ:[x,z], widthM:width,
      traffic:scenic?{inbound:3,outbound:3}:{inbound,outbound:lanes-inbound} };
  });
  const piece:Piece={id,label,category:"roads",collection:intersection?"Street junctions":"Road cross sections",size,parts,
    color:"#44484a",description:scenic ? "Palm median, cycle tracks, curb parking and three through lanes each way." : intersection ? "Right-hand traffic with sockets at the open approaches." :
      lanes+" total traffic lanes with matching pavement sockets."};
  const value={piece,family,lanes,width,laneWidth,median,shoulder,pavement,arms,sockets,control,flow};
  specs.set(id,value);
  return value;
}
for(const family of ["street","freeway","viaduct"] as const) {
  const options=family==="street" ? [2,4,6,8] : [2,3,4,5,6,7,8];
  for(const lanes of options) profile(family,lanes,[north,south],"through",`section-${family}-${lanes}`,
    `${lanes}-lane ${family}`);
}
for(const lanes of [2,4,6,8]) {
  for (const [key,arms] of [["tee",[west,east,north]],["cross",[west,east,north,south]]] as const)
    profile("street",lanes,[...arms],"minor-stop",`junction-${key}-minor-stop-${lanes}`,
      `${key==="tee"?"T-junction":"Four-way junction"} · side street stops · ${lanes} lanes`);
  profile("street",lanes,[west,north],"through",`junction-bend-${lanes}`,`Two-road bend · ${lanes} lanes`);
  for(const [key,arms] of [["bend",[west,north]],["tee",[west,east,north]],["cross",[west,east,north,south]]] as const)
    for(const control of ["stop","signal"] as const) profile("street",lanes,[...arms],control,
      `junction-${key}-${control}-${lanes}`,`${key==="bend"?"Two-road turn":key==="tee"?"T-junction":"Four-way junction"} · ${control==="stop"?"all-way stop":"signals"} · ${lanes} lanes`);
}
// Existing six-lane saves retain their shared through lanes.
profile("street",6,[west,east,north,south],"signal",turnJunction,
  "Four-way junction · left, straight and right arrows · 6 lanes");
profile("street",10,[west,east,north,south],"signal",scenicJunction,"Scenic boulevard · 6 lanes + left and right pockets");
profile("street",6,[north,south],"through",scenicStreet,"Scenic boulevard · 6 lanes + curb parking");
/** A stop sign stands near-right of its own stop line. A signal is visible on the far side,
 * before the driver enters the intersection. All offsets are relative to the approach. */
export function controlFixture([dx,dz]:Axis,width:number,span:number,control:Control,shoulder=.45,laneWidth=streetLaneWidth) {
  const along=control==="signal" ? -width/2-1.4 : span/2-1;
  const verge=width/2+1.05, headOffset=control==="signal" ? width/2-shoulder-laneWidth/2 : verge;
  // Mount the back of the octagon on the driver-facing side of the 16 cm post.
  const face=control==="stop" ? along+.08+.045/2 : along;
  return {base:[dx*along+dz*verge,dz*along-dx*verge] as const,
    head:[dx*face+dz*headOffset,dz*face-dx*headOffset] as const};
}
export const roadProfilePieces=Array.from(specs.values(),v=>v.piece);
// Bicycle variants are generated by Streets & blocks. Keep them out of
// the loose-piece shelf but retain their sockets and lane paths on reload.
for(const spec of [...specs.values()]) {
  if(spec.family!=="street" || isScenicRoad(spec.piece.id) || spec.piece.id===turnJunction || spec.arms.length===2 && spec.arms[0]===west) continue;
  profile("street",spec.lanes,spec.arms,spec.control,spec.piece.id+"-cycle",spec.piece.label+" + bikes",true);
}
// A saved street must reconstruct the same sockets even after a cold reload.
// Generate only the splits actually used, without expanding the piece shelf.
export function roadProfile(id:string) {
  const known=specs.get(id);
  if(known)return known;
  const match=/^(section-street|junction-(tee|cross)-(signal|stop|minor-stop))-([0-4])x([0-4])(-cycle)?$/.exec(id);
  if(!match || match[4]===match[5])return;
  const [, ,shape,control,a,b,cycle]=match;
  const arms=shape==="tee"?[west,east,north]:shape==="cross"?[west,east,north,south]:[north,south];
  return profile("street",Number(a)+Number(b),arms,(control??"through") as Control,id,
    (shape?"Junction":"Street")+" · "+a+" + "+b+" lanes",!!cycle,{forward:Number(a),backward:Number(b)});
}

export function profilePoint(item:LayoutObject,spec:RoadProfile,[x,y,z]:V3):V3 {
  const a=item.yaw*Math.PI/180, [w,h,d]=item.size, size=spec.piece.size;
  const u=x*w/size[0], v=z*d/size[2];
  return [item.position[0]+Math.cos(a)*u+Math.sin(a)*v,item.position[1]+y*h/size[1],item.position[2]-Math.sin(a)*u+Math.cos(a)*v];
}
export function profileLanePaths(item:LayoutObject,spec:RoadProfile) {
  const {arms,lanes,laneWidth,median,pavement}=spec;
  const span=spec.piece.size[2], result:V3[][]=[];
  function laneEnd(arm:Axis,inbound:boolean,index:number):V3 {
    const [x,z]=arm;
    if(spec.flow) {
      const count=inbound?inboundLanes(spec,arm):lanes-inboundLanes(spec,arm);
      const k=(inbound?1:-1)*(spec.width/2-spec.shoulder-laneWidth*(count-index-.5));
      return [x*span/2+z*k,pavement,z*span/2-x*k];
    }
    const extra=lanes%2 ? laneWidth/2 : 0;
    const offset=item.piece===scenicStreet?1:0;
    const k=(inbound?1:-1)*(median/2+laneWidth*(index+offset+.5));
    return [x*span/2+z*k+extra,pavement,z*span/2-x*k];
  }
  for(const arm of arms) {
    const incoming=inboundLanes(spec,arm);
    // The side road at a T has no through exit. Feed its inner lanes into
    // the matching left-turn lanes and keep the last lane for an open right.
    const leftCount=spec.flow && arms.length===3 && arm===north
      ? Math.max(1,incoming-Number(spec.flow.backward>0)) : 1;
    for(const exit of arms) {
      if(arm===exit)continue;
      const outgoing=lanes-inboundLanes(spec,exit);
      if(!outgoing)continue;
      const cross=arm[0]*exit[1]-arm[1]*exit[0];
      for(let i=0;i<incoming;i++) {
        // A left turn departs the innermost lane; a right turn departs the outside lane.
        if(cross>0 && i>=leftCount || cross<0 && i!==incoming-1)continue;
        if(item.piece===turnJunction && cross===0 && i!==1)continue;
        const boulevard=item.piece===scenicJunction;
        if(boulevard && !cross && (i===0||i===incoming-1))continue;
        const through=boulevard?Math.min(3,Math.max(1,i)):i;
        const target=spec.flow && cross<0?outgoing-1:through;
        const entry=laneEnd(arm,true,through),end=laneEnd(exit,false,target);
        const local=[entry];
        let a=entry,b=end;
        if(boulevard&&cross){
          const at=(p:V3,[x,z]:Axis,d:number):V3=>[p[0]+x*(d-span/2),p[1],p[2]+z*(d-span/2)];
          const pocket=laneEnd(arm,true,i);
          a=at(pocket,arm,24); b=at(end,exit,24);
          local.push(at(entry,arm,62),at(pocket,arm,47),a);
        }
        if(cross!==0) {
          // Control is the intersection of the entry and exit tangents.
          const cx=arm[0] ? b[0] : a[0], cz=arm[1] ? b[2] : a[2];
          for(let j=1;j<8;j++){
            const t=j/8,u=1-t;
            local.push([u*u*a[0]+2*u*t*cx+t*t*b[0],pavement,u*u*a[2]+2*u*t*cz+t*t*b[2]]);
          }
        }
        if(b!==end)local.push(b);
        local.push(end); result.push(local.map(p=>profilePoint(item,spec,p)));
      }
    }
  }
  return result;
}

// Game metres. Keep the shoulder outside the through lanes, including the
// 17 cm intruding parapet lip. Narrow two-lane connectors keep their verge.
export function regionalDimensions(profile: RoadProfile) {
  const {lanes,laneWidth,median}=profile;
  const shoulder=profile.family!=="street" && lanes>=4 ? 3.35 : profile.shoulder;
  return {lanes,laneWidth,median,shoulder,width:lanes*laneWidth+median+2*shoulder};
}
