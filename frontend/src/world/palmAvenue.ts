import { palmSignalSites, signalSchedule } from "./palmSignalCycle.ts";
import { signSchedule } from "./roadSigns.ts";
import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };

type Pt = number[];
type Layer = { layer:number; geometry:BufferGeometry };
// y is the fixture origin. On a shared mast it is the socket elevation,
// with the pavement below retained for aiming the pool at road level.
export type LampSite = { x:number; y:number; z:number; dx:number; dz:number; mastGround?:number };
const lampSites = new WeakMap<BufferGeometry,LampSite[]>();
export function palmLampSites(layers:readonly {geometry:BufferGeometry}[]) {
  return layers.flatMap(({geometry})=>lampSites.get(geometry) ?? []);
}
const concrete=7, steel=8, sand=10, white=3, yellow=4, green=18, housing=15;
const clamp = (v:number)=>Math.max(0,Math.min(1,v));
const along = (x:number,a:number,b:number)=>clamp((x-a)/(b-a));
const ease = (t:number)=>t*t*(3-2*t);
const slipHalf = 1.825;
const bikeWidth = (x:number)=>2.2+.72*along(x,6560,6600);

export function samplePalm(rows:number[][], x:number) {
  let i=1;
  while(i<rows.length-1 && rows[i][0]<x) i++;
  const a=rows[i-1], b=rows[i], t=along(x,a[0],b[0]);
  return a.map((v,j)=>v+(b[j]-v)*t);
}
export function avenueGrade(x:number,z:number) {
  const [,y,crest,,,,,slope]=samplePalm(plan.stations,x);
  return y-Math.abs(z-crest)*slope;
}

// North is decreasing Z. Pocket widths are continuous during the tapers.
// Each approach keeps its through-lane indices while adding turning space.
export function avenueLanes(x:number,split=x>6760) {
  const [,,,n,edge,mn,ms]=samplePalm(plan.stations,x);
  const s=split && x<6780 ? 14667.3-.1*along(x,6760,6780) : edge;
  const right=along(x,6660,6580), left=along(x,6640,6560);
  const third=along(x,6965,6935);
  const wb=[right,1,1,third,left,left];
  function lanes(lo:number,hi:number,weights:number[]) {
    const unit=(hi-lo)/weights.reduce((a,b)=>a+b,0);
    let z=lo;
    return weights.map(weight=>{
      const a=z;
      z+=unit*weight;
      return {lo:a,hi:z,center:(z+a)*.5,width:z-a};
    });
  }
  function east() {
    if(split) return lanes(ms,s-2.2*along(x,6820,6840),[1,1]);
    // Keep the two Palm and two I-5 North lanes aligned with their
    // drive guides. The extra pavement is the bicycle buffer until
    // lane four fans out to the single I-5 South entrance.
    const lane=plan.flyover[0][3];
    const eb=lanes(ms,ms+3*lane,[1,1,1]);
    const fourth=ms+3*lane;
    const maxEdge=s-bikeWidth(x);
    const outer=Math.min(fourth+lane,maxEdge);
    if(outer>fourth) eb.push(...lanes(fourth,outer,[1]));
    if(x>6708) {
      const [,,center]=plan.low[0];
      const flare=ease(along(x,6708,6735));
      const opening=ease(along(x,6735,6760));
      const left=outer+(center-slipHalf-plan.flyover[0][2]-lane)*opening;
      const width=(maxEdge-outer)*flare*(1-opening)+2*slipHalf*opening;
      eb.push(...lanes(left,left+width,[1]));
    }
    return eb;
  }
  const eb=east();
  return {wb:lanes(n+2.7,mn,wb),eb,n,s,mn,ms,buffer:s-eb[eb.length-1].hi};
}

export function avenueBrush() {
  const groups=new Map<number, number[]>();
  const sites:LampSite[]=[];
  const schedule=signSchedule();
  const signals=signalSchedule(groups);
  function lamp(x:number,y:number,z:number,dx:number,dz:number) {
    const length=Math.hypot(dx,dz);
    sites.push({x,y,z,dx:dx/length,dz:dz/length});
  }
  function mastLight(x:number,y:number,z:number,dx:number,dz:number,mastGround:number,twin=false) {
    // One upright and one collar even when both directions are lit.
    const socket=y+2.35;
    post(steel,x,y-.23,z,.155,.35);
    post(steel,x,y,z,.092,2.35);
    post(steel,x,socket-.09,z,.106,.22);
    sites.push({x,y:socket,z,dx,dz,mastGround});
    if(twin)sites.push({x,y:socket,z,dx:-dx,dz:-dz,mastGround});
  }
  const tri=(layer:number,a:Pt,b:Pt,c:Pt)=>{
    let vertices=groups.get(layer);
    if (!vertices) groups.set(layer,vertices=[]);
    vertices.push(...a,...b,...c);
  };
  const quad=(l:number,a:Pt,b:Pt,c:Pt,d:Pt)=>{tri(l,a,b,c);tri(l,a,c,d);};
  const box=(l:number,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const a=x-w*.5,b=x+w*.5,c=z-d*.5,e=z+d*.5,t=y+h;
    quad(l,[a,t,c],[a,t,e],[b,t,e],[b,t,c]);
    quad(l,[a,y,c],[b,y,c],[b,y,e],[a,y,e]);
    for(const [[u,v],[p,q]] of [[[a,c],[a,e]],[[a,e],[b,e]],[[b,e],[b,c]],[[b,c],[a,c]]])
      quad(l,[u,y,v],[p,y,q],[p,t,q],[u,t,v]);
  };
  const post=(l:number,x:number,y:number,z:number,r:number,h:number)=>{
    const at=(i:number,t:number)=>[x+r*Math.cos(i*Math.PI/5),y+t,z+r*Math.sin(i*Math.PI/5)];
    for(let i=0;i<10;i++) {
      quad(l,at(i,0),at(i,h),at(i+1,h),at(i+1,0));
      tri(l,at(i,h),[x,y+h,z],at(i+1,h));
    }
  };
  // Open bottom and sides let the approaching driver see all three lenses.
  function visor(x:number,y:number,z:number,dx:number,dz:number) {
    const rim=(i:number,depth:number)=>{
      const a=(i/8-.5)*Math.PI*1.13, side=.186*Math.sin(a);
      return [x+depth*dx-side*dz,y+.186*Math.cos(a),z+depth*dz+side*dx];
    };
    for(let i=0;i<8;i++) quad(housing,rim(i,-.04),rim(i,.23),rim(i+1,.23),rim(i+1,-.04));
  }
  function finish():Layer[] {
    return [...groups].map(([layer,positions],i)=>{
      const geometry=new BufferGeometry();
      if(i===0) schedule.bind(geometry);
      if(i===0 && sites.length) lampSites.set(geometry,sites);
      geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      signals.bind(layer,geometry);
      return {geometry,layer};
    });
  }
  return {tri,quad,box,post,lamp,mastLight,visor,sign:schedule.sign,lens:signals.lens,finish};
}

type Brush = ReturnType<typeof avenueBrush>;
const pt=(x:number,z:number,h=.034)=>[x,avenueGrade(x,z)+h,z];
function band(g:Brush,l:number,x:number,u:number,z:number,v:number,w:number,h=.034) {
  const d=w/2;
  g.quad(l,pt(x,z-d,h),pt(x,z+d,h),pt(u,v+d,h),pt(u,v-d,h));
}
function divider(g:Brush,x:number,u:number,z:number,v:number,h:number) {
  const top=[pt(x,z,h),pt(u,v,h)];
  g.quad(concrete,pt(x,z),pt(u,v),top[1],top[0]);
}
// Arrow stem, quarter-circle and caret use the local crown and grade.
function arrow(g:Brush,x:number,z:number,dir:1|-1,turn=-1,shared=false) {
  roadArrow(g,(s,d)=>pt(x+dir*s,z+dir*d,.05),turn,shared);
}

export function roadArrow(g:Brush,p:(s:number,d:number)=>Pt,turn=-1,shared=false) {
  const end=turn===0 || shared ? 1.4 : .1;
  g.quad(white,p(-2.25,-.15),p(-2.25,.15),p(end,.15),p(end,-.15));
  if(!turn || shared) {
    g.tri(white,p(2.45,0),p(.75,.7),p(.75,-.7));
    if(!turn) return;
  }
  const a=(i:number,r:number)=>p(.1+Math.sin(i*Math.PI/12)*r,turn*(.82-Math.cos(i*Math.PI/12)*r));
  for(let i=0;i<6;i++) g.quad(white,a(i,.67),a(i,.97),a(i+1,.97),a(i+1,.67));
  g.tri(white,p(.92,turn*1.49),p(.16,turn*.52),p(1.65,turn*.52));
}

// The shared turn/merge lane continues over the interchange-to-station
// seam. Solid outer stripes and broken inner stripes use the same phase
// on both meshes. Close the west end in paint at the I-5 North signal.
export function mergePaint(x:number,side:number,edge:number) {
  const outer=.36+(edge-.36)*ease(along(x,7181,7197));
  return {outer:side*outer,inner:side*(outer-.29),dash:x>=7197 && Math.floor(x)%12<4};
}

function streets(g:Brush) {
  const rows=plan.stations;
  for(let i=1;i<rows.length;i++) {
    const start=rows[i-1][0],end=rows[i][0];
    const steps=Math.ceil(end-start);
    for(let j=0;j<steps;j++) {
      const x=start+(end-start)*j/steps,u=start+(end-start)*(j+1)/steps;
      const a=avenueLanes(x,start>=6760),b=avenueLanes(u,start>=6760);
      const junction=x>6917 && x<6938;
      if(x<6524 || (x>=7139 && x<7181)) continue;
      for (const key of ["wb","eb"] as const) {
        if(junction && key==="wb") continue;
        const north=key==="wb", sign=north?1:-1;
        const z=north?a.n:a.s,v=north?b.n:b.s;
        const loop=north && x>=7000 && x<7015.635;
        const apron=(!north && x>=cycle.route[0][0] && x<7181) || loop;
        const crossing=apron || (north && x>6573 && x<6610) || x<6540 || (!north && x>6895 && x<6945);
        if(!apron) {
          const buffered=!north && x<6735;
          const l=z+sign*(north?2.7:a.buffer),r=v+sign*(north?2.7:b.buffer);
          band(g,white,x,u,l,r,.135);
          if(north) band(g,white,x,u,z+2.22,v+2.22,.105);
          if(buffered) {
            // Split spare width between the painted buffer and the
            // outside shoulder so neither looks like a fifth lane.
            const shoulder=(x:number,t:number)=>(t-bikeWidth(x))*.5;
            const outer=z-shoulder(x,a.buffer)-.08,next=v-shoulder(u,b.buffer)-.08;
            const c=outer+.5-bikeWidth(x),d=next+.5-bikeWidth(u);
            band(g,white,x,u,outer,next,.12);
            band(g,white,x,u,c,d,.105);
            if(x%4===0) g.quad(white,pt(x,l),pt(x+.74,d),pt(x+.91,d),pt(x+.17,l));
            if((x>=6661 && x<6669) || (x>=6717 && x<6725))
              g.quad(green,pt(x,c+.06,.044),pt(x,outer-.06,.044),pt(u,next-.06,.044),pt(u,d+.06,.044));
          } else band(g,white,x,u,z+sign*.34,v+sign*.34,.12);
          if(crossing && Math.floor(x)%4<2)
            band(g,green,x,u,z+sign*1.27,v+sign*1.27,1.63,.044);
        }
        if(loop && Math.floor(x)%4<2) band(g,green,x,u,z+1.27,v+1.27,1.63,.044);
        const lanes=a[key],next=b[key];
        for(let k=0;k<lanes.length-1;k++) {
          if(lanes[k].width<.32 || lanes[k+1].width<(north ? .32 : 2.4)) continue;
          const pocket=north && x<6562 && (k===0||k===3||k===4);
          const fork=!north && x>6700 && x<6760 && (k===1||k===3);
          if(pocket || fork || Math.floor(x)%10<3)
            band(g,white,x,u,lanes[k].hi,next[k].hi,.145);
        }
        if(!north && lanes.length===5 && lanes[4].lo-lanes[3].hi>.16)
          band(g,yellow,x,u,lanes[4].lo,next[4].lo,.15);
      }
      const island=x>=6740 && x<7181 && a.ms-a.mn>.55 && b.ms-b.mn>.55 && !junction;
      if(island) {
        g.quad(x>6995?concrete:sand,pt(x,a.mn,.14),pt(x,a.ms,.14),pt(u,b.ms,.14),pt(u,b.mn,.14));
        divider(g,x,u,a.mn,b.mn,.14); divider(g,x,u,a.ms,b.ms,.14);
      }
      if(x>=7181) {
        for(const d of [-1,1]) {
          const c=(a.mn+a.ms)/2,v=(b.mn+b.ms)/2;
          const p=mergePaint(x,d,(a.ms-a.mn)/2),q=mergePaint(u,d,(b.ms-b.mn)/2);
          band(g,yellow,x,u,c+p.outer,v+q.outer,.128);
          if(p.dash) band(g,yellow,x,u,c+p.inner,v+q.inner,.128);
        }
      } else if (!junction) {
        band(g,yellow,x,u,a.mn-.11,b.mn-.11,.128);
        band(g,yellow,x,u,a.ms+.11,b.ms+.11,.128);
      }
    }
  }
  // Dual right turn dotted guide. Keep the crosswalk and bike stripes clear.
  const bend=(i:number,r:number)=>{
    const a=i*Math.PI/36;
    return pt(6919.3+r*Math.cos(a),14646.5+r*Math.sin(a),.046);
  };
  for(let j=5;j<18;j+=3)
    g.quad(white,bend(j,9.83),bend(j,9.97),bend(j+1,9.97),bend(j+1,9.83));
  // A long dedicated right, three through lanes, then the double left.
  for(const x of [6537,6557]) {
    const lanes=avenueLanes(x).wb;
    [1,0,0,0,-1,-1].forEach((turn,i)=>arrow(g,x,lanes[i].center,-1,turn));
  }
  // No fifth arrow or divider before lane four splits.
  for(const x of [6650,6704,6750]) {
    avenueLanes(x).eb.forEach((l,i)=>{
      const shared=x===6704 && i===3;
      arrow(g,x,l.center,1,i===4 || shared?1:0,shared);
    });
  }
  for(const [x,dir] of [[6524,-1],[6943,-1],[6915,1],[7137,1],[7183,-1]] as const) {
    const section=avenueLanes(x);
    const lo=dir<0?section.n+2.64:section.ms,hi=dir<0?section.mn:section.s-2.16;
    band(g,white,x,x+dir*.5,(lo+hi)/2,(lo+hi)/2,hi-lo);
    if(x===6524) for(let z=section.n+.6;z<section.s-.45;z+=1.05) band(g,white,x-5.65,x-2,z,z,.49);
  }
}

function branchPaint(g:Brush,rows:number[][],double:boolean) {
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    const n=Math.ceil(b[0]-a[0]);
    const p=(j:number,d:number,inset=0)=>{
      const t=j/n, mix=(k:number)=>a[k]+(b[k]-a[k])*t;
      const half=double?Math.min(3.5,mix(3)-.075):slipHalf;
      return [mix(0),mix(1)+.042,mix(2)+d*half+inset];
    };
    for(let j=0;j<n;j++) {
      const x=p(j,0)[0];
      if(!double && x>=cycle.crossing[0] && x<cycle.crossing[1]) continue;
      for(const d of [-1,0,1]) {
        if (!d && (!double || Math.floor(x)%10>=3)) continue;
        // The cycle buffer is the single lane's right stripe until
        // the green crossing. Keep both shoulders clear after it.
        if(!double && d>0 && x<cycle.crossing[1]) continue;
        g.quad(d<0?yellow:white,p(j,d,-.075),p(j,d,.075),p(j+1,d,.075),p(j+1,d,-.075));
      }
    }
  }
}

// Roadside type is drawn as short horizontal runs on the physical panels.
// Drivers see the same guide boards in the dashboard and review cameras.
export const glyphs:Record<string,number[]> = {
  "3":[30,1,1,14,1,1,30], "4":[2,6,10,18,31,2,2], "/":[1,1,2,4,8,16,16],
  Y:[17,17,10,4,4,4,4],
  X:[17,17,10,4,10,17,17], G:[14,17,16,23,17,17,14], W:[17,17,17,21,21,21,10],
  "5":[31,16,16,30,1,1,30], "-":[0,0,0,31,0,0,0], " ":[0,0,0,0,0,0,0],
  A:[14,17,17,31,17,17,17], E:[31,16,16,30,16,16,31], H:[17,17,17,31,17,17,17],
  I:[14,4,4,4,4,4,14], L:[16,16,16,16,16,16,31], M:[17,27,21,21,17,17,17],
  N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
  U:[17,17,17,17,17,17,14], V:[17,17,17,17,17,10,4], B:[30,17,17,30,17,17,30],
  D:[30,17,17,17,17,17,30], C:[15,16,16,16,16,16,15], F:[31,16,16,30,16,16,16],
  "9":[14,17,17,15,1,1,14], "1":[4,12,4,4,4,4,14], "6":[14,16,16,30,17,17,14],
};
export function guide(g:Brush,x:number,y:number,z:number,heading:1|-1,width:number,name:string,arrows:number) {
  const yaw=-heading*Math.PI/2;
  if(arrows) {
    g.sign({kind:"guide",position:[x,y+.93,z],yaw,width,height:1.86,text:name,arrows});
  } else {
    g.sign({kind:"street",position:[x-heading*.105,y+.485,z],yaw,
      width:Math.min(width,Math.max(2.7,name.length*.36)),height:.94,text:name});
  }
}
function furniture(g:Brush) {
  const arm=(x:number,y:number,z:number,end:number)=>{
    const height=7.42;
    g.post(concrete,x,y-.32,z,.37,.81);
    g.post(steel,x,y+.45,z,.146,height);
    g.mastLight(x,y+.45+height,z,0,Math.sign(end-z),y);
    g.box(steel,x,y+height,z*.5+end*.5,.19,.19,Math.abs(end-z));
  };
  const head=(site:number,x:number,y:number,z:number,heading:1|-1)=>{
    g.box(steel,x,y+6.95,z,.09,.52,.09);
    g.box(16,x,y+5.78,z,.12,1.47,.71);
    g.box(housing,x-heading*.16,y+5.82,z,.29,1.39,.63);
    for(let i=0;i<3;i++) {
      const cy=y+6.08+i*.44, face=x-heading*.315;
      g.visor(face,cy,z,-heading,0);
      const edge=(k:number)=>[face,cy+.149*Math.cos(k*Math.PI/6),z+.149*Math.sin(k*Math.PI/6)];
      g.lens(site,true,i,layer=>{
        for(let j=0;j<12;j++) g.tri(layer,[face,cy,z],edge(j),edge(j+1));
      });
    }
  };
  // The two directions have independent far-side signals and stop bars.
  // Keep the footing on the curb side of the westbound sidewalk.
  arm(6493.75,2.05,14635.85,14665);
  for(const lane of avenueLanes(6524).wb) head(palmSignalSites.saturn,6493.75,2.05,lane.center,-1);
  guide(g,6493.75,9.50,14654,-1,8.7,"SATURN BLVD",0);
  arm(6939.5,10.9,14645.1,14667);
  arm(6915.4,10.88,14646,14660);
  for(const lane of avenueLanes(6942).wb.filter(l=>l.width>2.6)) head(palmSignalSites.south,6915.4,10.88,lane.center,-1);
  for(const lane of avenueLanes(6914).eb) head(palmSignalSites.south,6939.5,10.9,lane.center,1);
  for(const [x,dir] of [[7137,-1],[7183,1]] as const) {
    const mastZ=14644.8;
    const base=avenueGrade(x,mastZ);
    arm(x,base,mastZ,14669);
    for(const lane of avenueLanes(x)[dir===1?"eb":"wb"]) {
      if(lane.width>2.6) head(palmSignalSites.north,x,base,lane.center,dir);
    }
  }
  // Show the same four inbound lanes as the last arrow row. The
  // right lane is still shared before its south branch starts to fan out.
  const x=6704, {eb,mn,ms,s:edge}=avenueLanes(x);
  const n=(mn+ms)/2, s=edge+1.05;
  const h=avenueGrade(x,n);
  // Span only eastbound traffic. The outer footing reaches the bank
  // beyond the actual bike path, even as it flares past the asphalt.
  for(const z of [n,s]) {
    g.post(concrete,x,h-2,z,z===n ? .23 : .46,2.57);
    g.post(steel,x,h+.45,z,.18,8.19);
  }
  for (const dy of [6.5,8.35]) g.box(steel,x,h+dy,(s+n)/2,.19,.18,s-n);
  const bays=Math.ceil((s-n)/2.2);
  for(let i=0;i<bays;i++) {
    const l=n+i*(s-n)/bays,r=n+(i+1)*(s-n)/bays;
    const a=h+(i%2?6.59:8.44),b=h+(i%2?8.44:6.59);
    g.quad(steel,[x,a-.08,l],[x,a+.08,l],[x,b+.08,r],[x,b-.08,r]);
  }
  for(const [first,last,text] of [[0,1,"PALM AVE"],[2,2,"I-5 NORTH"],[3,3,"I-5 N / S"]] as const) {
    const left=eb[first].lo,right=eb[last].hi;
    guide(g,x-.16,h+6.42,(left+right)/2,1,right-left-.14,text,last-first+1);
  }
  // Keep the footings behind both bike buffers. Leave the crossing,
  // ramp mouths and the airspace under the upper span unobstructed.
  for(let x=6534;x<7238;x+=39) {
    const {n,s}=avenueLanes(x);
    if(x>=6900 && x<7181) continue;
    for(const d of [-1,1]) {
      if(d>0 && x>6730 && x<7181 || d<0 && x>=6570 && x<=6615) continue;
      const z=(d>0?s:n)+d*.68;
      g.lamp(x,avenueGrade(x,z)-.42,z,0,-d);
    }
  }
  for(const x of [6969,7006,7078,7121]) {
    const {mn,ms}=avenueLanes(x),z=(mn+ms)/2;
    g.lamp(x,avenueGrade(x,z)+.1,z,0,x===6969 || x===7078 ? -1 : 1);
  }
}

function southboundMerge(g:Brush) {
  const rows=plan.lowJoin;
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    const point=([x,y,z,dx,dz]:Pt,d:number,shift:number)=>{
      const radius=Math.hypot(dx,dz);
      const half=Math.min(slipHalf,radius-Math.min(.35,radius*.5));
      const ratio=(d*half+shift)/radius;
      return [x+dx*ratio,y+.041,z+dz*ratio];
    };
    for(const d of [-1,1]) {
      if(d<0 && a[2]>=14820) continue;
      const strip=(row:Pt,r:number)=>point(row,d,r);
      g.quad(d<0?yellow:white,strip(a,-.07),strip(a,.07),strip(b,.07),strip(b,-.07));
    }
  }
  for(let z=14821;z<14874;z+=6) {
    const line=(r:number,d:number)=>{
      const [,x,y]=samplePalm(plan.south,r);
      return [x-7.3+d,y+.043,r];
    };
    g.quad(white,line(z,-.075),line(z+2,-.075),line(z+2,.075),line(z,.075));
  }
}

export function avenuePaint() {
  const g=avenueBrush();
  streets(g);
  branchPaint(g,plan.flyover,true);
  branchPaint(g,plan.low,false);
  southboundMerge(g);
  furniture(g);
  return g.finish();
}
