import type { avenueBrush } from "./palmAvenue.ts";
import { streetStandards } from "../worldBuilder/roads/streetSection.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; z:number; y:number; spacing:number; offset:number; north:number; south:number; platform:number[] };
const white=3, yellow=4, concrete=7, steel=8, blue=9, timber=13, dark=15, silver=17, ballast=20, light=21, red=22;
const curb=12, walk=curb+streetStandards.walk, gauge=1.435, head=.07;
const top=.024, soil=-.04;
export const crossingPaintHalf=9;

// A single trim plane above the unbroken road and walk colliders. Channels,
// running faces, expansion joints and infill tile it edge to edge. Never draw
// panel seams through the rails or interrupt the heads at the curb line.
function trackBed(g:Brush,{x,y,z,spacing,north,south}:Rail) {
  function strip(layer:number,l:number,r:number,a:number,b:number,h=top) {
    g.quad(layer,[l,y+h,a],[l,y+h,b],[r,y+h,b],[r,y+h,a]);
  }
  const a=z-walk,b=z+walk, flange=.075, pad=.04, shoulder=1.4;
  function panels(l:number,r:number) {
    // Six bays in each half of the road and a separate panel for each walk.
    const ends=[a,...Array.from({length:13},(_,k)=>z-curb+k*curb/6),b];
    for(let i=1;i<ends.length;i++) {
      const from=ends[i-1],to=ends[i];
      strip(concrete,l,r,from,to-.027);
      strip(steel,l,r,to-.027,to);
    }
  }
  for(const side of [-1,1]) {
    const center=x+side*spacing/2, inner=gauge/2, outer=inner+head;
    panels(center-shoulder,center-outer-pad);
    panels(center-inner+flange,center+inner-flange);
    panels(center+outer+pad,center+shoulder);
    for(const [start,end] of [[north,a],[b,south]]) {
      // Keep the gravel below the sleepers and slope its edges back to
      // the graded soil. The eastern edge stops short of the platform.
      strip(ballast,center-1.34,center+1.34,start,end,-.012);
      for(const d of [-1,1]) {
        const edge=center+1.34*d,foot=center+1.575*d;
        const p=(v:number)=>[edge,y-.012,v], q=(v:number)=>[foot,y+soil,v];
        if(d>0) g.quad(ballast,p(start),p(end),q(end),q(start));
        else g.quad(ballast,q(start),q(end),p(end),p(start));
      }
      for(let v=start+.35;v<end-.12;v+=.69) strip(timber,center-1.34,center+1.34,v-.115,v+.115,.008);
      // Thin vertical webs support each head beyond the pavement.
      for(const d of [-1,1]) {
        const u=center+d*(inner+head/2);
        g.quad(steel,[u,y-.012,start],[u,y+top,start],[u,y+top,end],[u,y-.012,end]);
      }
    }
    for(const d of [-1,1]) {
      const band=(layer:number,l:number,r:number,start=a,end=b)=>
        strip(layer,center+(d<0?-r:l),center+(d<0?-l:r),start,end);
      band(dark,inner-flange,inner);
      band(silver,inner,outer,north,south);
      band(dark,outer,outer+pad);
    }
    // Tactile approach tiles on the pedestrian path only. Leave the
    // platform ramp and clear width beside the gate pedestal unobstructed.
    const tile=x+side*(spacing/2+shoulder+.54);
    for(const v of [z-walk+.12,z+curb+.12])
      strip(yellow,tile-.30,tile+.30,v,v+streetStandards.walk-.24);
    g.box(dark,center,y+5.596,(north+south)/2,.032,.032,south-north);
  }
  // Cantilever from the far side of the tracks so the boarding edge and
  // the entire width of both sidewalks remain free of wire supports.
  const span=spacing+2.95, pole=x-spacing/2-2.1;
  for(let v=z-16;v>=north+.4;v-=32) support(v);
  for(let v=z+16;v<=south-.4;v+=32) support(v);
  function support(v:number) {
    g.post(concrete,pole,y+soil,v,.28,.42-soil);
    g.post(steel,pole,y+.42,v,.112,6.75);
    g.box(steel,pole+span/2,y+6.32,v,span,.12,.12);
    g.quad(steel,[pole,y+7,v],[pole,y+7.1,v],[pole+span-.2,y+6.42,v],[pole+span-.2,y+6.34,v]);
    for(const d of [-1,1]) {
      const c=x+d*spacing/2;
      g.box(dark,c,y+5.60,v,.05,.72,.05);
      g.post(silver,c,y+6.04,v,.093,.18);
    }
  }
}

// Locate the island gate from the actual curb section, including when
// the traffic separator bends or tapers on only one side of Palm.
function gateFoot(beds:number[][][],x:number) {
  for(const bed of beds) for(let i=1;i<bed.length;i++) {
    const a=bed[i-1],b=bed[i];
    if(x<a[0] || x>b[0]) continue;
    const t=(x-a[0])/(b[0]-a[0]), sample=(k:number)=>a[k]+t*(b[k]-a[k]);
    return {v:(sample(2)+sample(4))/2,h:(sample(1)+sample(3))/2,n:sample(2),s:sample(4)};
  }
  throw Error("Missing Palm gate island");
}

// Join the two islands with yellow edges and carry the westbound turn
// stripe over the panels. Leave the running surfaces and flangeways bare.
export function crossingPaint(g:Brush,{x,y,spacing,offset}:Rail,beds:number[][][],turn:number) {
  const pad=gateFoot(beds,x+offset);
  const stripe=(layer:number,v:number,start:number,end:number)=>{
    let a=start;
    function segment(b:number) {
      const p=(u:number,d:number)=>[u,y+top+.01,v+d*.06];
      if(b>a) g.quad(layer,p(a,-1),p(a,1),p(b,1),p(b,-1));
    }
    for(const d of [-1,1]) for(const side of [-1,1]) {
      const rail=x+d*spacing/2+side*(gauge+head)/2;
      segment(rail-.13);
      a=rail+.13;
    }
    segment(end);
  };
  const west=beds[0].at(-1)![0],east=beds[1][0][0];
  for(const v of [pad.n,pad.s]) stripe(yellow,v,west,east);
  stripe(white,turn,Math.round(x-crossingPaintHalf),Math.round(x+crossingPaintHalf));
}

// DOT 662042N uses two quadrants with median gates. Keep the exits
// unobstructed and the arms raised while no train serves this crossing.
function crossing(g:Brush,{x,y,z,offset}:Rail,beds:number[][][]) {
  function lamps(cx:number,cy:number,cz:number) {
    g.box(steel,cx,cy-.05,cz,.1,.1,1.18);
    for(const d of [-1,1]) for(const f of [-1,1]) {
      const u=cx+f*.18,v=cz+d*.35;
      const rim=(i:number,r:number,t:number)=>[u+f*t,cy+r*Math.cos(i*Math.PI/6),v+f*r*Math.sin(i*Math.PI/6)];
      for(let i=0;i<12;i++) {
        g.tri(dark,rim(i+1,.24,-.14),rim(i,.24,-.14),rim(i,0,-.14));
        g.quad(dark,rim(i,.24,-.14),rim(i+1,.24,-.14),rim(i+1,.24,.10),rim(i,.24,.10));
        g.quad(dark,rim(i,.24,.10),rim(i+1,.24,.10),rim(i+1,.15,.10),rim(i,.15,.10));
        g.tri(ballast,rim(i,.15,.10),rim(i+1,.15,.10),rim(i,0,.10));
      }
      g.visor(u+f*.115,cy,v,f,0);
    }
  }
  // Beam in the gate plane. An open end at the hinge lets each band
  // share an edge with its neighbour without a stack of coplanar caps.
  function beam(layer:number,u:number,w:number,v:number,h:number,dv:number,dh:number,r:number,caps:"both"|"top"|"none"="both") {
    const size=Math.hypot(dv,dh);
    const p=(f:number,s:number,t:number)=>[u+w*f,h+t*dh+s*r*dv/size,v+t*dv-s*r*dh/size];
    for(const d of [-1,1]) {
      g.quad(layer,p(d,-d,0),p(d,d,0),p(d,d,1),p(d,-d,1));
      g.quad(layer,p(d,d,0),p(-d,d,0),p(-d,d,1),p(d,d,1));
    }
    if(caps==="both") g.quad(layer,p(-1,1,0),p(1,1,0),p(1,-1,0),p(-1,-1,0));
    if(caps!=="none") g.quad(layer,p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1));
  }
  function crossbuck(u:number,h:number,v:number,dir:number) {
    g.box(steel,u-dir*.09,h-.095,v,.18,.19,.17);
    for(const d of [-1,1])
      beam(white,u-dir*(.18+d*.023),.022,v-.77,h-d*.59,1.54,d*1.18,.108);
  }
  for(const dir of [-1,1]) {
    const u=x-dir*offset;
    const median=gateFoot(beds,u);
    // Cover the open pocket up to the curb, including the third lane
    // before the westbound gate. Sample at the bar, not at the mast.
    const stop=u-dir*2, bed=gateFoot(beds,stop);
    const inside=dir<0?bed.n-.1:bed.s+.1, outside=z+dir*11.65;
    g.box(white,stop,y+.024,(inside+outside)/2,.44,.014,Math.abs(inside-outside));
    for(const outer of [false,true]) {
      const {v,h}=outer?{v:z+dir*(curb+.46),h:y}:median;
      g.post(concrete,u,h,v,.30,.32);
      g.post(steel,u,h+.32,v,.108,outer?6.74:3.97);
      g.box(steel,u-dir*.22,h+.80,v,.65,.59,.44);
      lamps(u,h+2.72,v);
      crossbuck(u,h+3.85,v,dir);
      // The boom leans into the approach. Alternate bands share edges,
      // with no coincident caps between segments.
      const lean=(outer?-dir:dir)*.05;
      for(let i=0;i<12;i++)
        beam(i%2?red:white,u-dir*.49,.047,v+i*lean,h+1.1+i*.44,lean,.44,.08,i===11?"top":"none");
      if(!outer) continue;
      // Cantilever a signal pair above each approach, including the
      // westbound station side. Keep the near-side path open below it.
      const reach=9.4, middle=v-dir*reach/2;
      g.box(steel,u,y+5.8,middle,.56,.12,reach);
      g.box(steel,u,y+6.84,middle,.09,.09,reach);
      for(let i=0;i<=8;i++) g.box(steel,u,y+5.92,v-dir*reach*i/8,.066,.92,.066);
      g.box(steel,u,y+5.92,z+dir*6.1,.066,.92,.066);
      crossbuck(u,y+6.33,z+dir*6.1,dir);
      lamps(u,y+6.34,z+dir*4);
    }
  }
}

function platform(g:Brush,[west,east,start,end,y]:number[]) {
  const mid=(start+end)/2, length=end-start;
  g.box(white,west+.74,y+.014,mid,.085,.01,length);
  for(let v=start;v<end;v+=1.5) {
    const a=v+.012,b=Math.min(v+1.5,end)-.012;
    g.quad(yellow,[west+.05,y+top,a],[west+.05,y+top,b],
      [west+.63,y+top,b],[west+.63,y+top,a]);
  }
  for(const d of [-1,1]) {
    const v=mid+d*length*.24;
    const ridge=east-1.85;
    // Two pitched roofs with the posts and seats along the rear edge.
    for(const sign of [-1,1]) {
      const edge=ridge+sign*1.81,post=v+sign*7.4;
      g.quad(blue,[ridge,y+3.55,v-9],[ridge,y+3.55,v+9],[edge,y+3.19,v+9],[edge,y+3.19,v-9]);
      g.box(dark,edge,y+3.02,v,.09,.18,18);
      g.box(steel,east-.59,y,post,.15,3.30,.15);
      g.box(steel,ridge,y+3.03,post,3.62,.12,.14);
      const seat=v+sign*4;
      g.box(blue,east-.82,y+.4,seat,.54,.08,3.3);
      g.box(blue,east-.57,y+.48,seat,.07,.46,3.3);
      for(const k of [-1,1]) g.box(steel,east-.81,y,seat+k*1.25,.33,.4,.10);
    }
    g.box(light,ridge,y+2.96,v,.16,.07,14.85);
    g.sign({kind:"street",text:"PALM AVENUE",position:[west+1.34,y+2.76,v],
      yaw:-Math.PI/2,width:3.45,height:.56,both:true});
    for(const k of [-1,1]) g.box(steel,west+1.34,y+3.04,v+k*1.4,.04,.26,.04);
  }
  // Face the station name toward the approach on Palm.
  const center=(west+east)/2;
  g.sign({kind:"street",text:"PALM AVE STATION",position:[center,y+2.78,end-1.4],
    yaw:0,width:4.1,height:.73,both:true});
  for(const d of [-1,1]) g.post(steel,center+d*1.5,y,end-1.4,.072,2.43);
}

export function stationTrack(g:Brush,rail:Rail,beds:number[][][]) {
  trackBed(g,rail);
  crossing(g,rail,beds);
  platform(g,rail.platform);
}
