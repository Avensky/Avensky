import type { avenueBrush } from "./palmAvenue.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; z:number; y:number; spacing:number; offset:number; north:number; south:number; platform:number[] };
const white=3, yellow=4, concrete=7, steel=8, blue=9, timber=13, dark=15, silver=17, ballast=20, light=21, red=22;
const walk=14.15, gauge=1.435, head=.07;

// The crossing is one level surface in the road builder. All trim stays
// within a few centimetres of it, with no sleepers in the paved section.
function trackBed(g:Brush,{x,y,z,spacing,north,south}:Rail) {
  function strip(layer:number,cx:number,width:number,a:number,b:number,h:number) {
    const l=cx-width/2,r=cx+width/2;
    g.quad(layer,[l,y+h,a],[l,y+h,b],[r,y+h,b],[r,y+h,a]);
  }
  const a=z-walk,b=z+walk;
  strip(concrete,x,spacing+2.8,a,b,.012);
  for(let v=a+2.35;v<b-.2;v+=2.35) strip(steel,x,spacing+2.8,v-.011,v+.011,.016);
  for(const side of [-1,1]) {
    const center=x+side*spacing/2;
    for(const [start,end] of [[north,a],[b,south]]) {
      strip(ballast,center,3.15,start,end,.006);
      for(let v=start+.35;v<end-.12;v+=.69) strip(timber,center,2.68,v-.115,v+.115,.014);
    }
    for(const d of [-1,1]) {
      // Gauge is measured between the inner running faces.
      const rail=center+d*(gauge+head)/2;
      strip(dark,rail-d*.024,.185,north,south,.021);
      g.box(steel,rail,y+.021,(north+south)/2,head,.014,south-north);
      strip(silver,rail,.045,north,south,.036);
    }
    // Match the contact wire height used by the 39T in RegionalTransit.
    g.box(dark,center,y+5.596,(north+south)/2,.032,.032,south-north);
  }
  // Cantilever from the far side of the tracks so the boarding edge and
  // the entire width of both sidewalks remain free of wire supports.
  const span=spacing+2.95, pole=x-spacing/2-2.1;
  for(let v=z-16;v>=north+.4;v-=32) support(v);
  for(let v=z+16;v<=south-.4;v+=32) support(v);
  function support(v:number) {
    g.post(concrete,pole,y,v,.28,.42);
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

// DOT 662042N uses two quadrants with median gates. Keep the exits
// unobstructed and the arms raised while no train serves this crossing.
function crossing(g:Brush,{x,y,z,offset}:Rail) {
  function lamps(cx:number,cy:number,cz:number) {
    g.box(steel,cx,cy-.05,cz,.1,.1,1.18);
    for(const d of [-1,1]) for(const f of [-1,1]) {
      const u=cx+f*.18,v=cz+d*.35;
      g.box(dark,u,cy-.22,v,.23,.44,.46);
      g.box(dark,u+f*.19,cy+.17,v,.17,.04,.42);
      const face=u+f*.118;
      const rim=(i:number)=>[face,cy+.143*Math.cos(i*Math.PI/5),v+.143*Math.sin(i*Math.PI/5)];
      for(let i=0;i<10;i++) g.tri(ballast,[face,cy,v],rim(i),rim(i+1));
    }
  }
  for(const dir of [-1,1]) {
    const u=x-dir*offset;
    g.box(white,u-dir*2,y+.024,z+dir*6.925,.44,.014,9.45);
    for(const outer of [false,true]) {
      const v=z+dir*(outer?12.46:.84);
      const high=outer && dir===1;
      g.post(concrete,u,y,v,.30,.32);
      g.post(steel,u,y+.32,v,.108,high?6.45:3.97);
      g.box(steel,u-dir*.16,y+.80,v,.51,.59,.44);
      lamps(u,y+2.72,v);
      // A folded red-and-white arm in front of each mast.
      for(let i=0;i<12;i++) g.box(i%2?red:white,u-dir*.4,y+1.1+i*.44,v,.09,.44,.145);
      for(const d of [-1,1]) {
        const p=(t:number,h:number)=>[u-dir*(.18+d*.012),y+3.74+t*d*.59+h,v+t*.77];
        g.quad(white,p(-1,-.113),p(1,-.113),p(1,.113),p(-1,.113));
      }
      if(high) {
        g.box(steel,u,y+6.55,z+7.85,.16,.16,9.4);
        for(const lane of [4,7.55]) {
          g.box(steel,u,y+6.14,z+lane,.11,.41,.11);
          lamps(u,y+6.16,z+lane);
        }
      }
    }
  }
}

function platform(g:Brush,[west,east,start,end,y]:number[]) {
  const mid=(start+end)/2, length=end-start;
  g.box(yellow,west+.34,y+.002,mid,.58,.012,length);
  g.box(white,west+.74,y+.002,mid,.085,.01,length);
  for(let v=start+.75;v<end-.012;v+=1.5) {
    g.quad(concrete,[west+.05,y+.017,v-.012],[west+.05,y+.017,v+.012],
      [west+.63,y+.017,v+.012],[west+.63,y+.017,v-.012]);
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

export function stationTrack(g:Brush,rail:Rail) {
  trackBed(g,rail);
  crossing(g,rail);
  platform(g,rail.platform);
}
