import { forecourtBenches } from "../worldBuilder/roads/trolleyBenches.ts";
import { parkBenchParts } from "../worldBuilder/props/parkBench.ts";
import { stationPavilion } from "./stationPavilion.ts";
import type { avenueBrush } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; y:number; z:number };
type Lot = typeof import("../../../avenlab-server/src/world/palmStation.json").lot;
type Bed = Lot["beds"][number];
const concrete=7, sand=10, gravel=20;

// Follow the tangent of each bay group. The same radius is used for
// the curb, the inner planting mix and the strip of pale coping.
function planter(g:Brush,{x,y,z,w,d,yaw}:Bed) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  function rim(inset:number,h:number) {
    const r=d/2-inset;
    return Array.from({length:22},(_,i)=>{
      const sign=i<11?1:-1, a=Math.PI*((i%11)/10-.5);
      const u=sign*((w-d)/2+r*Math.cos(a)),v=sign*r*Math.sin(a);
      return [x+u*c+v*s,y+h,z-u*s+v*c];
    });
  }
  const base=rim(0,0), lip=rim(.035,.16), inner=rim(.205,.16), bed=rim(.205,.125);
  for(let i=0;i<base.length;i++) {
    const j=(i+1)%base.length;
    g.quad(concrete,base[i],lip[i],lip[j],base[j]);
    g.quad(concrete,lip[i],inner[i],inner[j],lip[j]);
    g.quad(8,inner[i],bed[i],bed[j],inner[j]);
    g.tri(gravel,bed[j],bed[i],[x,y+.125,z]);
  }
}

export function stationLandscape(g:Brush,rail:Rail,lot:Lot) {
  const garden=gardenBrush(74107,true);
  const {palm,bush,agave,mound,random}=garden;
  const {x,y,z}=rail;
  // Plant from the centre of the west verge, away from the wire supports.
  // Keep the crossing and both ends of the platform free of tall foliage.
  for(let i=0;i<8;i++) {
    const u=x-12.42, v=z-31-11*i, soil=y-.04;
    palm([u,soil,v],(i%3===1?6.7:9.1)+random()*1.3);
    for(const d of [-1,1]) {
      bush([u+d*1.06,soil,v+d*1.48],.64+random()*.32,(i+d)%3===0);
      agave([u-d*1.19,soil,v+d*2.28],.55+random()*.3);
      mound([u+d*.41,soil,v+d*3.1],.43,.29,concrete,sand);
    }
  }

  for(const p of lot.pavilions) stationPavilion(g,p.x,p.y,p.z,p.yaw);
  for(const [i,b] of lot.beds.entries()) {
    planter(g,b);
    const soil=b.y+.125;
    const point=(u:number):[number,number,number]=>[b.x+Math.cos(b.yaw)*u,soil,b.z-Math.sin(b.yaw)*u];
    const long=b.w>13;
    const roots=long?[-b.w*.29,b.w*.29]:[0];
    for(const u of roots) {
      if((i%3===0 || b.y>y) && !long) palm(point(u),7.6+random()*2.1);
      else garden.tree(point(u),5.6+random()*1.8);
    }
    if(long) {
      g.post(concrete,b.x,soil,b.z,.29,.17);
      g.lamp(b.x,soil+.17,b.z,0,i%2?1:-1);
    }
    const steps=Math.floor((b.w/2-.53)/1.48);
    for(let j=-steps;j<=steps;j++) {
      const u=j*1.48;
      if(!j || roots.some(v=>Math.abs(v-u)<.89)) continue;
      const scale=Math.min(.67,b.d*.225)*(.8+random()*.2);
      if(j%3===1) agave(point(u),scale);
      else bush(point(u),scale,j%2===0);
    }
  }

  for(const [i,[u,v]] of lot.arc.entries()) {
    const soil=y-.38;
    palm([u,soil,v],7.8+random()*2.8);
    for(const d of [-1,1]) {
      bush([u+d*.92,soil,v-d*.38],.56,i%2===0);
      agave([u+d*1.64,soil,v-d*.62],.46);
    }
  }
  // Paved forecourt with a clear line between the bus stop and
  // the main pavilion. Keep the cycle stands outside its roof line.
  const {level}=lot.plaza,mid=lot.pavilions[0].x;
  // Instance the catalog bench in the existing steel and timber batches.
  for(const {piece,yaw,position:[x,y,z],size:[w,h,d]} of forecourtBenches(lot.pavilions[0])) {
    // The street mesh is built in Palm space before block rotation.
    const facing=Math.cos(yaw*Math.PI/180);
    for(const [[u,v,q],[a,b,c],paint] of parkBenchParts(piece))
      g.box(paint==="#364956"?8:13,x+facing*u*w,y+(v-b/2)*h,z+facing*q*d,a*w,b*h,c*d);
  }
  const line=z-35.4;
  for(const d of [-1,1]) for(let i=0;i<6;i++) {
    const u=mid+d*(4.7+i*1.18);
    for(const k of [-1,1]) g.post(8,u,level,line+k*.49,.037,.82);
    g.box(17,u,level+.8,line,.074,.067,1.05);
  }
  g.post(8,mid+11.92,level,line,.066,2.65);
  g.sign({kind:"street",text:"BIKES",position:[mid+11.92,level+2.49,line],
    yaw:0,width:1.65,height:.5,both:true});
  return garden.finish();
}
