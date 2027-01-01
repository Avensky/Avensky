import {exit4Axis} from "./palmExit4Sign.ts";
import {coronadoPlanting} from "./coronadoPlanting.ts";
import {gardenBrush} from "./palmGarden.ts";
import {bridgeFixtures, bridgeEdge} from "./coronadoBridgeFixtures.ts";
import details from "../../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import freeway from "../../../avenlab-server/src/world/palmFreewayPavement.json" with {type:"json"};
import plan from "../../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {streetBlockIndex} from "../worldBuilder/roads/streetBlockStream.ts";
import {avenueBrush} from "./palmAvenue.ts";
import {exit4Center,exit4PlantHeight} from "./palmExit4Surface.ts";
import {elevation} from "./palmNorthGarden.ts";
import {terminalLighting} from "./coronadoLighting.ts";
import {coronadoCenter,coronadoLanes} from "../worldBuilder/roads/centerTurnLane.ts";
import {freewayDivider} from "./freewayDivider.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Part=(g:Brush,full:boolean,plants:ReturnType<typeof gardenBrush>,instances:boolean,pavement:Brush)=>void;
const paint=details.paint as [number,number[],number[],number[]][];

// Turn the board toward approaching drivers and keep both steel rails
// behind its face. The placement follows the actual slant of southbound I-5.
function exitSign(add:(x:number,z:number,draw:Part)=>void) {
  // Only the dedicated exit lane gets the down arrow, beyond the taper.
  const {x,y,z,dx,dz}=exit4Axis();
  add(x,z,(g,full)=>{
    if(!full)return;
    const u=x-6.5*dz,v=z+6.5*dx;
    const foot=Math.min(y,elevation(plan.soil,u,v));
    const base=Number.isFinite(foot) ? foot-.19 : y-.8;
    g.post(8,u,base,v,.19,y+9-base);
    for(const h of [6.17,8.46]) {
      const end=(s:number,k:number)=>{
        const d=k<2 ? -.09 : .09;
        return [x-s*dz+dx*d,y+h+(k===1 || k===2 ? .08 : -.08),z+s*dx+dz*d];
      };
      for(let j=0;j<4;j++) {
        const k=(j+1)%4;
        g.quad(8,end(6.5,j),end(6.5,k),end(-3.5,k),end(-3.5,j));
      }
    }
    g.sign({kind:"exit",text:"Coronado Ave",number:"4",yaw:Math.atan2(-dx,-dz),
      position:[x-.16*dx,y+7.425,z-.16*dz],width:7.2,height:3.25});
  });
}

// Registration is separate from the earlier Palm grid. An older signed
// room must retain its original end of pavement and untouched terrain.
export function exit4Blocks() {
  const {blocks,add}=streetBlockIndex("palm-exit4",(parts:Part[],full,instances)=>{
    const g=avenueBrush(),pavement=avenueBrush(),plants=gardenBrush(5154,true);
    for(const emit of parts)emit(g,full,plants,instances,pavement);
    const layers=g.finish();
    // Keep drivable concrete separate from structural walls in both LODs.
    for(const part of pavement.finish()) {
      part.geometry.name="I-5 pavement";
      layers.push(part);
    }
    return [...layers,...plants.finish(layers[0]?.geometry)];
  });
  for(const faces of [plan.road,plan.soil])for(const [index,face] of faces.entries()) {
    const [a,b,c]=face;
    const layer=faces===plan.soil ? 5 : freeway.some(([start,end])=>index>=start && index<end) ? 7 : 2;
    add(...exit4Center(face),(g,_full,_plants,_instances,pavement)=>(layer===7?pavement:g).tri(layer,a,b,c));
  }
  for(const [layer,a,b,c] of paint)
    add(...exit4Center([a,b,c]),(g,full)=>{if(full)g.tri(layer,a,b,c);});
  for(const [x,y,z,dx,dz] of details.lamps)
    add(x,z,(g,full)=>{if(full)g.lamp(x,y,z,dx,dz);});
  for(const panels of [details.walks,details.curbs])for(const edge of panels)
    add(...exit4Center(edge),(g,full)=>bridgeEdge(g,edge,full));
  for(const [a,b] of details.walkEnds) {
    const lower=([x,y,z]:number[])=>[x,y-.51,z];
    add((a[0]+b[0])/2,(a[2]+b[2])/2,g=>g.quad(7,a,b,lower(b),lower(a)));
  }
  freewayDivider(add);
  bridgeFixtures(add);
  for(const site of coronadoPlanting())add(site.x,site.z,(g,full,plants,instances)=>{
    if(full||instances)site.draw(g,plants,instances);
  });
  exitSign(add);
  const ramp=details.arrowGroups.at(-1)!;
  const x=ramp.centers[ramp.movements.indexOf("through")][0],z=15475.615;
  add(x,z,(g,full)=>{
    if(full)terminalLighting(g,x,z,coronadoCenter().width,coronadoLanes,ramp,exit4PlantHeight);
  });
  return blocks;
}
