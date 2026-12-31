import { stationLandscape } from "./stationLandscape.ts";
import { signalLayers } from "./bayColors.ts";
import plan from "../../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { stationParking } from "./stationParking.ts";
import { avenueBrush, mergePaint, roadArrow, samplePalm } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";
import { crossingPaint, crossingPaintHalf, stationTrack } from "./stationTrack.ts";

export const stationCars=plan.lot.cars;
const {lanes,rail,junctions}=plan;
const {z,y}=rail;
const white=3,yellow=4,concrete=7,steel=8,black=15,green=18;
type Brush=ReturnType<typeof avenueBrush>;
type Junction=typeof junctions[number];
const road=(x:number,v:number)=>[x,elevation(plan.deck,x,v)+.034,v];
// Harris has no westbound left. Its stop bar stays out of the center lane.
const hasLeft=(j:Junction,d:number)=>d===1 || j===junctions[0];

// Paint uses the same cross sections and centre clearances as the BRZ
// guide. The Hollister turn stripe continues through both tracks.
function markings(g:Brush) {
  const start=lanes[0][0],end=lanes.at(-1)![0];
  const [hollister,access]=junctions;
  const [west,east]=plan.beds;
  const [,,,,turnEdge]=samplePalm(lanes,rail.x);
  crossingPaint(g,rail,plan.beds,z-turnEdge);
  for(let x=start;x<end;x++) {
    const u=Math.min(x+1,end),m=(x+u)/2;
    const near=junctions.find(j=>Math.abs(j.x-m)<j.half+5.5);
    if(near || Math.abs(m-rail.x)<crossingPaintHalf) continue;
    const a=samplePalm(lanes,x),b=samplePalm(lanes,u);
    function band(color:number,l:number,r:number,w=.135) {
      const edge=([s,h,c,f]:number[],d:number)=>[s,h-f*Math.abs(d)+.034,c+d];
      g.quad(color,edge(a,l-w/2),edge(a,l+w/2),edge(b,r+w/2),edge(b,r-w/2));
    }
    for(const d of [-1,1]) {
      const inner=d<0?4:5,outer=inner+2;
      if(x%10<3) band(white,d*(a[inner]+a[outer])/2,d*(b[inner]+b[outer])/2);
      band(white,d*a[outer],d*b[outer]);
      band(white,d*(a[outer]+.52),d*(b[outer]+.52));
      const path=(p:number[])=>p[outer]+1.42+(d>0?2.78*Math.max(0,1-(p[0]-start)/66):0);
      if(junctions.some(j=>Math.abs(m-j.x)<32) || (d>0 && m<start+66))
        band(green,d*path(a),d*path(b),1.46);
      if(m<hollister.x) {
        const p=mergePaint(x,d,a[inner]),q=mergePaint(u,d,b[inner]);
        const left=m>hollister.x-hollister.half-39;
        band(left && d>0?white:yellow,p.outer,q.outer,.128);
        if(left?d<0:p.dash) band(yellow,p.inner,q.inner,.128);
      } else {
        // Mark the lane that opens beside the island. Stop the opposing
        // turn line as the S bends back toward the through traffic.
        const [,,n,,s]=samplePalm(m<rail.x?west:east,m);
        const pocket=m<access.x && (d<0?n-(z-a[inner]):z+a[inner]-s)>.8;
        band(pocket?white:yellow,d*a[inner],d*b[inner]);
      }
    }
  }
  for(const j of junctions) for(const d of [-1,1]) {
    const stop=j.x-d*(j.half+5.5);
    const [,,center,,north,south,west,east]=samplePalm(lanes,stop);
    const inner=hasLeft(j,d)?(d<0?-south:-north):(d<0?north:south);
    const outer=d<0?west:east;
    g.box(white,stop,y+.028,center+d*(inner+outer)/2,.38,.012,outer-inner);
    if(d<0 || j.westWalk) for(let k=-11.5;k<12;k++)
      g.box(white,stop+d*2.25,y+.028,z+k,2.75,.012,.45);
    const side=z-d*17.5;
    g.box(white,j.x-d*j.half/2,y+.028,side,j.half-.38,.012,.38);
    for(let k=.55;k<2*j.half;k++)
      g.box(white,j.x-j.half+k,y+.028,side+d*2.25,.43,.012,2.75);
    // No opposing left from east Palm at Harris.
    if(hasLeft(j,d)) {
      const short=d<0, x=stop-d*(short?2.45:3.85);
      const shift=short ? -.64 : j===access ? .47 : 0;
      roadArrow(g,(s,v)=>road(x+d*s*(short ? .75 : 1),z+shift+d*v));
    }
    const length=d===1?j.south:j===access?40:j.north;
    for(let k=17.6;k<length-.01;k+=5) {
      const a=z+d*k,b=z+d*Math.min(k+5,length);
      for(const dx of [-.14,.14]) {
        const l=j.x+dx-.066,r=l+.132;
        g.quad(yellow,road(l,a),road(l,b),road(r,b),road(r,a));
      }
    }
  }
}

// Face each sign toward its own approach, following the curb at the tip.
function keepRight(g:Brush,bed:number[][],dir:number) {
  const tip=dir>0?bed.at(-1)![0]:bed[0][0];
  const x=tip-dir*1.35, [,h,n,,s]=samplePalm(bed,x), v=(n+s)/2;
  g.post(steel,x,h,v,.055,1.55);
  g.box(white,x,h+.69,v,.065,.95,.71);
  const p=(u:number,k:number)=>[x+dir*.038,h+.69+k,v-dir*u];
  const stripe=(l:number,b:number,r:number,t:number,w=.045)=>
    g.quad(black,p(l-w,b),p(l+w,b),p(r+w,t),p(r-w,t));
  stripe(-.06,.09,-.06,.29);
  stripe(-.06,.29,.15,.55);
  stripe(.15,.55,.15,.69);
  g.tri(black,p(.15,.87),p(.01,.66),p(.29,.66));
  stripe(-.2,.47,-.2,.83,.078);
  for(const k of [-1,0,1]) g.box(yellow,x+dir*.065,h+.38,v+.155*k,.035,.095,.095);
}

// The mast and sign share a single coordinate frame for both road axes.
// Far-side Palm signals face the approaching lanes. Cross traffic sees red.
function signals(g:Brush,j:Junction) {
  for(const {axis,side,rule} of j.arms) {
    if(rule!=="signal") continue;
    const main=axis==="main",d=-side;
    const at=(s:number,t:number):[number,number]=>main?[j.x+d*s,z+d*t]:[j.x-d*t,z+d*s];
    const mast=main?j.half+4.8:16.8,reach=main?14.85:j.half+2.85;
    const [u,v]=at(mast,reach);
    g.post(steel,u,y-.48,v,.135,7.92);
    g.mastLight(u,y+7.44,v,main?0:d,main?-d:0,y);
    const box=(layer:number,s:number,t:number,h:number,w:number,b:number,l:number)=>{
      const [x,q]=at(s,t);
      g.box(layer,x,y+h,q,main?w:l,b,main?l:w);
    };
    box(steel,mast,reach/2,7.21,.18,.19,reach);
    for(const lane of main?[3.98,7.53]:[j.half*.55]) {
      box(steel,mast,lane,6.95,.09,.32,.09);
      box(16,mast,lane,5.54,.09,1.48,.71);
      box(black,mast-.15,lane,5.58,.26,1.4,.64);
      for(let k=0;k<3;k++) {
        const h=y+5.85+.44*k;
        const [faceX,faceZ]=at(mast-.29,lane);
        g.visor(faceX,h,faceZ,main?-d:0,main?0:-d);
        const point=(a:number,r:number)=>{
          const [x,q]=at(mast-.29,lane+r*Math.cos(a));
          return [x,h+r*Math.sin(a),q];
        };
        for(let i=0;i<12;i++) g.tri(k===(main?0:2)?(main?signalLayers.green:signalLayers.red):20,
          point(0,0),point(i*Math.PI/6,.15),point((i+1)*Math.PI/6,.15));
      }
    }
    const [x,q]=at(mast,reach/2);
    const text=main?(d>0?j.northName:j.southName):"PALM AVE";
    g.sign({kind:"street",text,position:[x,y+7.76,q],yaw:main?-d*Math.PI/2:d>0?Math.PI:0,
      width:Math.max(3,text.length*.31),height:.78});
  }
}

export function palmStation() {
  const g=avenueBrush();
  for(const [a,b,c] of plan.deck) g.tri(2,a,b,c);
  for(const [a,b,c] of plan.soil) g.tri(5,a,b,c);
  for(const [a,b,c] of plan.walks) g.tri(concrete,a,b,c);
  // Cover only exposed perimeter edges. Internal diagonals stay clear.
  const edges=new Map<string,number[][]>();
  for(const face of plan.walks) for(let i=0;i<3;i++) {
    const a=face[i],b=face[(i+1)%3];
    if(!edges.delete(b+"/"+a)) edges.set(a+"/"+b,[a,b]);
  }
  const lower=([x,h,v]:number[])=>[x,h-.6,v];
  for(const [a,b] of edges.values()) g.quad(concrete,a,b,lower(b),lower(a));
  for(let x=lanes[0][0]+18;x<lanes.at(-1)![0]-6;x+=31) {
    if(Math.abs(x-rail.x)<15 || junctions.some(j=>Math.abs(x-j.x)<j.half+8)) continue;
    const [,h,c,fall]=samplePalm(lanes,x);
    for(const d of [-1,1]) g.lamp(x,h-12*fall+.08,c+d*(12.65+(d>0?3.5*Math.max(0,1-(x-lanes[0][0])/66):0)),0,-d);
  }
  markings(g);
  for(const j of junctions) signals(g,j);
  keepRight(g,plan.beds[0],-1);
  keepRight(g,plan.beds[1],1);
  stationParking(g,rail,plan.lot);
  stationTrack(g,rail,plan.beds);
  const garden=stationLandscape(g,rail,plan.lot);
  // The exposed rail bed has no drivable deck. Include its ground in
  // relief generation while the signed survey sector is streaming.
  return [...g.finish().map(part=>part.layer===5?{...part,reliefGround:true}:part),...garden];
}
