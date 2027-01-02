import fixtures from "../../../avenlab-server/src/world/rainbowFixtures.json" with {type:"json"};
import { rainbowEnd, strandTaper } from "./strandAlignment.ts";
import openings from "../../../avenlab-server/src/world/ibPalmOpenings.json" with {type:"json"};
import plan from "../../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import { rainbowPoint as at } from "../worldBuilder/roads/palmRainbow.ts";
import { avenueBrush, glyphs, type LampSite } from "./palmAvenue.ts";
import { paintBeach } from "./palmBeach.ts";
import { seventhBend, seventhEdges, seventhOpening } from "../worldBuilder/roads/strandJunctions.ts";
import { paintStrandJunctions } from "./strandJunctions.ts";
import { bindPlantSites, type PlantPlacement } from "./palmPlacements.ts";
import { type SignalParts } from "./californiaSignals.ts";
import { strandSignals } from "./strandSignals.ts";
import { gardenBrush } from "./palmGarden.ts";

type Row=number[];
type Brush=ReturnType<typeof avenueBrush>;
const {street,deck,soil,beach,edge,path,lanes}=plan;
const concrete=7,steel=8,white=3,green=18;
export function onPalmRainbow(x:number,z:number) {
  if(x<2925 || x>4329 || z<13698 || z>14735) return false;
  const contains=([a,b,c]:Row[])=>{
    const side=(p:Row,q:Row)=>(q[2]-p[2])*(x-p[0])-(q[0]-p[0])*(z-p[2]);
    return side(a,b)>=-1e-5 && side(b,c)>=-1e-5 && side(c,a)>=-1e-5;
  };
  if(street.some(contains) || deck.some(contains)) return true;
  for(let i=plan.dirtStart;i<plan.dirtEnd;i++) if(contains(soil[i])) return true;
  return false;
}

// Keep the bench and sign inside the boarding strip and face westbound
// traffic. Both the painted cycle line and the walking bypass pass behind.
function stop(g:Brush) {
  const [x,y,z,dx,dz]=fixtures.stop;
  const local=(along:number,out:number,up:number)=>
    [x+dx*out+dz*along,y+up,z+dz*out-dx*along];
  const post=(k:number,t:number,h:number)=>{
    const [x,y,z]=local(k,t,-.1);
    g.post(steel,x,y,z,.048,h+.1);
  };
  post(0,.72,2.65);
  for(const k of [-4.9,-3.3]) post(k,1.15,.48);
  for(let i=0;i<5;i++) {
    const t=.88+i*.112;
    g.quad(13,local(-5.2,t,.48),local(-3,t,.48),local(-3,t+.10,.48),local(-5.2,t+.10,.48));
  }
  for(const h of [.58,.75,.92])
    g.quad(steel,local(-5.2,1.43,h),local(-3,1.43,h),local(-3,1.43,h+.14),local(-5.2,1.43,h+.14));
  function rect(color:number,t:number,h:number,w:number,l:number,d=-.075) {
    g.quad(color,local(d,t,h),local(d,t+w,h),local(d,t+w,h+l),local(d,t,h+l));
  }
  rect(9,.26,1.94,.92,.76,-.06);
  rect(16,.26,1.94,.92,.095);
  [..."BUS"].forEach((letter,i)=>glyphs[letter].forEach((bits,row)=>{
    for(let col=0;col<5;col++) if(bits&(16>>col))
      rect(17,.32+.045*(6*i+col),2.48-.045*row,.046,.046);
  }));
}

export type StrandApproach = { lights:LampSite[]; plants:PlantPlacement[]; signs:number[][] };
export function palmRainbow(hardware?:SignalParts,installed?:StrandApproach,shore=false) {
  const g=avenueBrush(installed && [...installed.lights,
    ...fixtures.lamps.map(([,x,y,z,dx,dz])=>({x,y,z,dx,dz}))]),plants=gardenBrush(7509,true);
  for(const [a,b,c] of street) g.tri(2,a,b,c);
  deck.forEach(([a,b,c],i)=>{
    if(!shore || !openings.remove.includes(i))g.tri(i<plan.asphaltStart?concrete:2,a,b,c);
  });
  if(shore)for(const [a,b,c] of openings.walk)g.tri(concrete,a,b,c);
  soil.forEach(([a,b,c],i)=>g.tri(i>=plan.dirtStart && i<plan.dirtEnd?25:27,a,b,c));
  paintBeach(g,beach);
  paintStrandJunctions(g,beach,edge);
  if(installed){
    let index=0;
    strandSignals({...g,sign:s=>{
      const [x,y,z,yaw,width,height]=installed.signs[index++];
      return g.sign({...s,position:[x,y,z],yaw,width,height});
    }},hardware);
  } else strandSignals(g,hardware);
  stop(g);
  // Each section key owns either a light or a planting.
  const poles=new Set(fixtures.lamps.map(([station])=>station));
  for(const [,x,y,z,dx,dz] of fixtures.lamps) g.lamp(x,y,z,dx,dz);
  const lip=(r:Row,k:number,h=0)=>at(r,r[5]+k,h+r[6]);
  for(let i=1;i<edge.length;i++) {
    const a=edge[i-1],b=edge[i],x=a[0];
    const cross=(x<=4189.635 && b[0]>=4177.635) || (x<=3958 && b[0]>=3952);
    if(!cross && (a[7] || b[7])) {
      for(const k of [0,1]) {
        if(k && b[0]===3916) continue;
        const side=(r:Row,h:number)=>lip(r,k*r[7],h);
        g.quad(concrete,side(a,0),side(b,0),side(b,-.33),side(a,-.33));
      }
    }
    if(x<=3942 && (a[5] || b[5]) && i%2) {
      g.quad(white,at(a,-.22,.045),at(b,-.22,.045),at(b,-.08,.045),at(a,-.08,.045));
    }
    if(b[0]>=3916) {
      // The full Palm buffer narrows to a 1.8 m shoulder. Interpolate at
      // each vertex so adjacent segments share both edges, then follow the
      // existing flush ramp away from the bus bay onto the raised bypass.
      const section=(r:Row)=>{
        const taper=strandTaper(r[0]), bypass=(r[8]+1.76)/4.96;
        const point=(d:number,h=.055)=>at(r,r[5]+d,h+(d<0?0:r[6]));
        if(r[0]>=4189.635) {
          // Follow the curb outside the right pocket. Resolve the angled
          // motor edge in the frontage frame, which runs along world Z.
          const [x,,z]=r,offset=seventhBend.offset(x,z);
          const gap=(offset-seventhEdges.NB[4])/(offset-seventhBend.offset(x,z+1));
          const t=seventhOpening(x),buffer=-3.65+(3.65-gap)*t;
          const inside=buffer+.55*(1-t),outside=-.42+.31*t;
          return {point,center:(inside+outside)/2,half:(outside-inside)/2,buffer};
        }
        const center=r[8]+(.86*taper-r[5])*(1-bypass);
        const half=1.34-.62*taper+.22*bypass;
        return {point,center,half,buffer:-3.65+1.85*taper};
      };
      const l=section(a), r=section(b);
      const stripe=(color:number,lo:number,hi:number,w:number,end=w,h=.055)=>
        g.quad(color,l.point(lo-w,h),r.point(hi-end,h),r.point(hi+end,h),l.point(lo+w,h));
      if(cross) stripe(green,l.center,r.center,Math.min(.86,l.half),Math.min(.86,r.half),.045);
      else if(x<3982) stripe(green,l.center,r.center,l.half-.08,r.half-.08,.045);
      if(!cross) {
        for(const sign of [-1,1]) stripe(white,l.center+l.half*sign,r.center+r.half*sign,.05);
        if(x>=3982 && !(b[0]>=4189.635 && x<=4204)) stripe(white,l.buffer-a[5],r.buffer-b[5],.06);
      }
    }
    if(!installed && !cross && (x>4197 || x<4170) && (x>3968 || x<3944) && x>3924 && i%4===1 && !poles.has(x)) {
      const [u,h,v]=lip(a,a[7]+2.45,-a[6]-.36);
      if(i%16===1) plants.palm([u,h,v],7+plants.random()*2);
      else plants.bush([u,h,v],.68,i%3===0);
    }
  }
  // The dirt link carries worn tracks. Mark opposing directions only on
  // the paved bike highway and leave an unobstructed turn at the junction.
  for(const route of [path,lanes]) for(let i=1;i<route.length;i++) {
    const a=route[i-1],b=route[i];
    const p=([l,r]:Row[],t:number)=>l.map((v,k)=>v+t*(r[k]-v)+(k===1?.024:0));
    const mark=(layer:number,t:number,w:number)=>
      g.quad(layer,p(a,t-w),p(a,t+w),p(b,t+w),p(b,t-w));
    if(route===path) {
      for(const t of [.27,.73]) mark(29,t,.056);
    } else {
      if(i%2) mark(4,.5,.014);
      if(a[0][0]!==4070) mark(white,.04,.013);
      mark(white,.96,.013);
    }
    if(!installed && i%3===1 && i>3 && i+3<route.length && Math.abs(a[0][0]-4068)>10) {
      const [x,y,z]=p(a,i%2?-.47:1.47);
      plants.agave([x,y-.14,z],.55+plants.random()*.4);
    }
  }
  const layers=g.finish();
  rainbowEnd.set(layers.find(l=>l.layer===2)!.geometry,lanes.at(-1)!);
  if(installed) {
    bindPlantSites(layers[0].geometry,installed.plants);
    return layers;
  }
  return [...layers,...plants.finish()];
}
