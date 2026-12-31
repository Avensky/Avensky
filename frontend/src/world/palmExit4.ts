import {coronadoPlanting} from "./coronadoPlanting.ts";
import {gardenBrush} from "./palmGarden.ts";
import {bridgeFixtures, bridgeEdge} from "./coronadoBridgeFixtures.ts";
import details from "../../../avenlab-server/src/world/palmExit4Paint.json" with {type:"json"};
import plan from "../../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {streetBlockIndex} from "../worldBuilder/roads/streetBlockStream.ts";
import {avenueBrush} from "./palmAvenue.ts";
import {exit4Center} from "./palmExit4Surface.ts";
import {elevation} from "./palmNorthGarden.ts";
import {southboundMast} from "./palmSignals.ts";
import {freewayDivider} from "./freewayDivider.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Part=(g:Brush,full:boolean,plants:ReturnType<typeof gardenBrush>,instances:boolean)=>void;
const paint=details.paint as [number,number[],number[],number[]][];

// Turn the board toward approaching drivers and keep both steel rails
// behind its face. The placement follows the actual slant of southbound I-5.
function exitSign(add:(x:number,z:number,draw:Part)=>void) {
  // Only the dedicated exit lane gets the down arrow, beyond the taper.
  const route=plan.routes.exit4West,z=15095;
  const i=route.findIndex(p=>p[2]>=z);
  if(i<1)return;
  const a=route[i-1],b=route[i],t=(z-a[2])/(b[2]-a[2]);
  const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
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

function terminal(g:Brush) {
  // Face the three pockets at the north stop bar. A green right arrow
  // leads to the installed westbound route, with other exits held red.
  const {centers,movements}=details.arrowGroups.at(-1)!;
  const x=centers[movements.indexOf("through")][0],z=15492.3;
  // Land outside the eastern parking lane and its curved return.
  const base=x+15;
  const ground=elevation(plan.soil,base,z)-.06;
  const heads=(open:boolean)=>centers.filter((_,i)=>(movements[i]==="right")===open).map(p=>p[0]);
  southboundMast(g,base,ground,z,heads(true),heads(false));
  g.sign({kind:"street",text:"CORONADO AVE",yaw:Math.PI,
    position:[x,ground+7.48,z-.12],width:4.35,height:.81});
}

// Registration is separate from the earlier Palm grid. An older signed
// room must retain its original end of pavement and untouched terrain.
export function exit4Blocks() {
  const {blocks,add}=streetBlockIndex("palm-exit4",(parts:Part[],full,instances)=>{
    const g=avenueBrush(),plants=gardenBrush(5154,true);
    for(const emit of parts)emit(g,full,plants,instances);
    const layers=g.finish();
    return [...layers,...plants.finish(layers[0]?.geometry)];
  });
  for(const faces of [plan.road,plan.soil])for(const face of faces) {
    const [a,b,c]=face,layer=faces===plan.road ? 2 : 5;
    add(...exit4Center(face),g=>g.tri(layer,a,b,c));
  }
  for(const [layer,a,b,c] of paint)
    add(...exit4Center([a,b,c]),(g,full)=>{if(full)g.tri(layer,a,b,c);});
  for(const [x,y,z,dx,dz] of details.lamps)
    add(x,z,(g,full)=>{if(full)g.lamp(x,y,z,dx,dz);});
  for(const panels of [details.walks,details.curbs])for(const edge of panels)
    add(...exit4Center(edge),(g,full)=>bridgeEdge(g,edge,full));
  freewayDivider(add);
  bridgeFixtures(add);
  for(const site of coronadoPlanting())add(site.x,site.z,(g,full,plants,instances)=>{
    if(full||instances)site.draw(g,plants,instances);
  });
  exitSign(add);
  add(7379.97,15475.615,(g,full)=>{if(full)terminal(g);});
  return blocks;
}
