import { sweep } from "../worldBuilder/props/californiaArm.ts";
import { headings, type CaliforniaPlan, type Face } from "../worldBuilder/roads/californiaApproach.ts";
import type { avenueBrush } from "./palmAvenue.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Point=[number,number,number];
const steel=8,graphite=15,trim=20,white=17;

// The offline compiler records the exact hardware emitted by the approach
// builder. The GPU uses these placements, keeping only paint on the road.
export function signalParts() {
  return {posts:[] as number[][], boxes:[] as number[][], arms:[] as number[][], heads:[] as number[][]};
}
export type SignalParts=ReturnType<typeof signalParts>;
export const armHeight=(t:number)=>5.37+2.12*(1-(1-t)**2)-.13*t**4;

// Positive r is right in the driver's view, depth is toward the driver.
// Bake the tubes, fittings, faces and panels into the existing road batches.
export function californiaSignals(g:Brush,site:number,{heading,street,masts,axis}:CaliforniaPlan,
    {twoPhase=false,referenceGreen,hardware}:{hardware?:SignalParts;twoPhase?:boolean;referenceGreen?:(face:Face)=>boolean}={}) {
  const [fx,fz]=axis??headings[heading];
  const yaw=Math.atan2(-fx,-fz);
  const post:Brush["post"]=hardware ? (layer,x,y,z,r,h)=>{
    hardware.posts.push([x,y,z,r,h,layer]);
  }:g.post;
  for(const {site:[x,y,z],steelBase,span,lamp,heads,plates,streetOffset=0,noLeftOrU,mount} of masts) {
    const p=(r:number,h:number,depth=0):Point=>[x-fz*r-fx*depth,y+h,z+fx*r-fz*depth];
    function box(layer:number,r:number,h:number,d:number,w:number,height:number,thickness:number) {
      if(hardware) {
        hardware.boxes.push([...p(r,h+height/2,d),yaw,w,height,thickness,layer]);
        return;
      }
      if(!axis)return g.box(layer,...p(r,h,d),fx?thickness:w,height,fx?w:thickness);
      // The housing and backplate turn with the lamp, including on an
      // oblique mast. Keep the existing axis-aligned geometry unchanged.
      const ring=(up:number)=>[-1,1,1,-1].map((u,i)=>p(r+u*w/2,h+up,d+(i<2?-1:1)*thickness/2));
      const a=ring(0),b=ring(height);
      g.quad(layer,a[0],a[1],a[2],a[3]);
      for(let i=0;i<4;i++)g.quad(layer,a[i],b[i],b[(i+1)%4],a[(i+1)%4]);
    }
    const height=(r:number)=>armHeight(r/span);
    const top=lamp?7.45:span?5.8:4.58;
    if(mount!=="existing-post") {
      post(steelBase?steel:7,x,y-.24,z,.25,.4);
      post(steel,x,y+.12,z,.18,.46);
      post(steel,x,y+.55,z,span?.126:.085,top-.55);
      post(steel,x,y+top-.06,z,.14,.11);
    }
    if(lamp) {
      g.mastLight(x,y+top,z,fz,-fx,y,false,post);
      const h=streetOffset?height(streetOffset)-.06:4.85;
      box(steel,streetOffset,h-.24,.115,.13,.45,.23);
      g.sign({kind:"street",color:"blue",text:street,position:p(streetOffset,h,.25),
        width:street.length>8?3.18:2.63,height:.64,yaw});
    }
    if(noLeftOrU!==undefined) {
      const h=height(noLeftOrU);
      box(steel,noLeftOrU,h-.2,.1,.15,.4,.2);
      g.sign({kind:"no-left-or-u",width:1.05,height:1.05,position:p(noLeftOrU,h,.22),yaw});
    }
    if(span && hardware) {
      hardware.arms.push([x,y,z,yaw,span]);
    } else if(span) {
      const tube=sweep(span,height,.126,.06);
      const a=tube.getAttribute("position"),indices=tube.index!;
      const point=(i:number)=>{const k=indices.getX(i);return p(a.getX(k),a.getY(k),a.getZ(k));};
      for(let i=0;i<indices.count;i+=3)g.tri(steel,point(i),point(i+1),point(i+2));
      tube.dispose();
    }
    if(span)post(steel,x,y+5.14,z,.156,.46);
    for(const {r,face,low} of heads) {
      const movement=heading==="north" || heading==="south"?heading:face;
      const center=low?3.43:Math.max(6.3,height(r)-.31);
      // Leave room for the perpendicular backplate on a paired post.
      const reach=mount?.24:0;
      box(steel,r,low?center-.24:height(r)-.15,.105+reach/2,.135,low?.48:.3,.26+reach);
      box(trim,r,center-.845,.212+reach,.74,1.69,.085);
      box(graphite,r,center-.8,.362+reach,.66,1.60,.258);
      if(hardware) {
        // Centre of the middle lens. All three visors share the same yaw.
        hardware.heads.push([...p(r,center,.493+reach),yaw,site,+(heading==="east" || heading==="west"),
          twoPhase?-1:["through","left","right","north","south"].indexOf(movement),
          ["through","left","right"].indexOf(face)]);
        continue;
      }
      for(let k=0;k<3;k++) {
        const cy=center+(k-1)*.49;
        g.visor(...p(r,cy,.493+reach),-fx,-fz);
        const disc=(layer:number,depth:number,radius:number)=>{
          const edge=(i:number)=>p(r+Math.cos(i*Math.PI/8)*radius,cy+Math.sin(i*Math.PI/8)*radius,depth+reach);
          for(let i=0;i<16;i++)g.tri(layer,p(r,cy,depth+reach),edge(i),edge(i+1));
        };
        disc(trim,.498,.18);
        g.lens(site,heading==="east" || heading==="west",k,layer=>{
          if(face==="through")return disc(layer,.506,.162);
          const tip=(u:number,v:number)=>p(r+u*(face==="left"?-1:1),cy+v,.506+reach);
          g.quad(layer,tip(-.151,-.045),tip(.01,-.045),tip(.01,.045),tip(-.151,.045));
          g.tri(layer,tip(.009,-.137),tip(.17,0),tip(.009,.137));
        },twoPhase?undefined:movement,referenceGreen?.(face));
      }
    }
    for(const {r,arrows} of plates) {
      const h=height(r)-.04;
      box(graphite,r,h-.52,.126,1.22,1.04,.1);
      box(white,r,h-.48,.18,1.14,.96,.022);
      for(const [i,arrow] of arrows.entries()) {
        const dir=arrow==="left"?-1:1;
        const at=(a:number,b:number)=>p(r+(i-.5)*.53+dir*a,h+b,.2);
        const stroke=(a:number,b:number,c:number,d:number)=>{
          const k=.047/Math.hypot(c-a,d-b),u=(b-d)*k,v=(c-a)*k;
          g.quad(graphite,at(a+u,b+v),at(c+u,d+v),at(c-u,d-v),at(a-u,b-v));
        };
        if(arrow==="through") {
          stroke(0,-.33,0,.16);
          g.tri(graphite,at(-.15,.12),at(0,.36),at(.15,.12));
        } else {
          stroke(-.136,-.33,-.136,.05);
          stroke(-.136,.03,-.026,.18);
          stroke(-.05,.165,.08,.165);
          g.tri(graphite,at(.03,.32),at(.24,.165),at(.03,.01));
        }
      }
    }
  }
}
