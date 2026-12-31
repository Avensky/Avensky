import loop from "../../../avenlab-server/src/world/palmLoop.json" with { type: "json" };
import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import { avenueBrush, samplePalm } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";
import { elevation } from "./palmNorthGarden.ts";

type Point=[number,number,number];

export function onPalmBranch(x:number,z:number) {
  if(x>=6735 && x<=6935.635 && Math.abs(z-samplePalm(cycle.route,x)[2])<=samplePalm(cycle.widths,x)[1]) return true;
  return x>=6954 && x<=7070 && z>=14555 && z<=14765 && Number.isFinite(elevation(loop.deck,x,z));
}

// Trim the former shoulder below the graded loop, leaving the Palm
// carriageway and the upper connector independent of this terrain cut.
export function loopCut(x:number,y:number,z:number) {
  if(x<6947 || x>7068 || z<14548 || z>14647) return y;
  const [cx,cz]=loop.center;
  if(x>=7037 && z>14555) return Math.min(y,1.85);
  const theta=(Math.atan2(cx-x,z-cz)+2*Math.PI)%(2*Math.PI);
  if(theta>Math.PI*1.5 || Math.hypot(x-cx,z-cz)>53) return y;
  const i=theta*loop.count/(Math.PI*1.5);
  // Round down the ground to the lower end of this two-metre chord.
  return Math.min(y,loop.rows[Math.min(loop.count,Math.ceil(i))][1]-.45);
}

export function palmLoop() {
  const g=avenueBrush(), plants=gardenBrush(75154,true);
  const {rows,soil,deck,count}=loop;
  for(const [a,b,c] of deck) g.tri(2,a,b,c);
  for(const [a,b,c] of soil) g.tri(10,a,b,c);
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1], b=rows[i];
    const offset=([x,y,z,u,v]:number[],side:number,d:number,lift:number):Point=>{
      const k=side*(1+d/Math.hypot(u,v));
      return [x+u*k,y+lift,z+v*k];
    };
    for(const side of [-1,1]) {
      if(side===1 && a[2]>=14622 && i>count) continue;
      const mark=(r:number[],d:number)=>offset(r,side,d,.032);
      if(Math.hypot(b[3],b[4])>.47)
        g.quad(side===1?4:3,mark(a,-.42),mark(a,-.26),mark(b,-.26),mark(b,-.42));
      // Bind the lip of the asphalt to the actual soil profile on both sides.
      g.quad(7,offset(a,side,0,-.01),offset(a,side,0,-.23),
        offset(b,side,0,-.23),offset(b,side,0,-.01));
    }
    if(i>count) continue;
    // Follow the planted cut on the inside of the bend. Sample the built
    // triangles so the rock edging and roots stay seated through the grade.
    function place(d:number,side=-1):Point {
      const [x,,z]=offset(b,side,d,0);
      return [x,elevation(soil,x,z),z];
    }
    const {random,palm,bush,agave,mound}=plants;
    if(i%4===1) palm(place(5.8+random()*3),7.2+random()*4.4);
    if(i>11 && i<60 && i%6===0) palm(place(5.1,1),7.5+random()*3.5);
    const rock=2.3+.48*Math.sin(i*.37);
    for(let j=0;j<3;j++)
      mound(place(rock+j*.38),.23+random()*.27,.18+random()*.28,7,j===1?17:8);
    if(i%3===0) agave(place(1.27),.75+random()*.42);
    else bush(place(4.1+random()*.6),.82+random()*.6,i%4!==0);
    if(i>9 && i<65 && i%2) bush(place(2.1+random(),1),.85+random()*.55,i%5<2);
  }
  // Foundation for the trail, including the open span under the north ramp.
  const foot=([x,y,z]:number[],d:number)=>[x,y-.23,z+d];
  for(let i=1;i<cycle.route.length;i++) {
    const a=cycle.route[i-1], b=cycle.route[i];
    g.quad(7,foot(a,-2.4),foot(a,2.4),foot(b,2.4),foot(b,-2.4));
  }
  return [...g.finish(),...plants.finish()];
}
