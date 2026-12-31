import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import roads from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { avenueBrush, samplePalm } from "./palmAvenue.ts";

const asphalt=2, concrete=7, steel=8, ink=15, amber=16, white=17, green=18, red=22;
const [start,end]=cycle.crossing;
const [join,clear]=cycle.rejoin;
const fork=roads.low[0][0];

// Travel east on Palm's outside edge. The southbound slip carries the
// green crossing at grade. The next ramp passes above this alignment.
export function palmCycle() {
  const { route, paving } = cycle;
  const g = avenueBrush();
  // Use the native triangles once. Only the separated path between the
  // crossing and Palm changes to concrete under the northbound deck.
  for (const [a,b,c] of paving)
    g.tri(a[0]>=end && a[0]<join ? concrete : asphalt,a,b,c);

  function point(x: number, offset: number, lift: number) {
    const [,y,z] = samplePalm(route,x);
    return [x,y+lift,z+offset];
  }
  function stripe(color: number, x: number, u: number, left: number, right: number) {
    const h = color===green ? .054 : .058;
    g.quad(color,point(x,left,h),point(x,right,h),point(u,right,h),point(u,left,h));
  }
  function edge(a: number, b: number) {
    stripe(white,a,b,-1.48,-1.36);
    stripe(white,a,b,1.36,1.48);
  }
  // Anchor the double line to the slip all the way to the crossing.
  // Both stripes meet Palm's at 6735.
  function bufferEdge(x:number,outside:boolean,d:number) {
    const [,y,z]=samplePalm(route,x);
    if(x>=fork) {
      const [,,center,w]=samplePalm(roads.low,x);
      return [x,y+.058,center+w+(outside ? .08 : -.5)+d];
    }
    const t=(x-route[0][0])/(fork-route[0][0]);
    const k=t*t*(3-2*t);
    const offset=outside ? -1-.92*k : -1.42-1.08*k;
    return [x,y+.058,z+offset+d];
  }
  for (let i=1; i<route.length; ++i) {
    const a = route[i-1][0], b = route[i][0];
    if (b<=start) {
      for(const outer of [false,true])
        g.quad(white,bufferEdge(a,outer,-.06),bufferEdge(a,outer,.06),
          bufferEdge(b,outer,.06),bufferEdge(b,outer,-.06));
      stripe(white,a,b,1.36,1.48);
      if(a>=start-20) stripe(green,a,b,-1.36,1.36);
      continue;
    }
    if (a>=end) {
      // Keep the pale concrete walk unstriped until it returns to Palm.
      if (a<join) continue;
      edge(a,b);
      if(b<=clear) {
        if(a<join+9) stripe(green,a,b,-.83,1.36);
        stripe(white,a,b,-.94,-.83);
      }
      continue;
    }
    // Cut each dash at route stations so both edges follow the bend.
    const period = (end-start)/6;
    for (let j=0; j<6; ++j) {
      const x = Math.max(a,start+(j+.13)*period);
      const u = Math.min(b,start+(j+.87)*period);
      if (u<=x) continue;
      stripe(green,x,u,-1.36,1.36);
      edge(x,u);
    }
  }

  for(let x=route[0][0]+.62;x<start-.55;x+=2.5)
    g.quad(white,bufferEdge(x,false,.06),bufferEdge(x+.35,true,-.06),
      bufferEdge(x+.48,true,-.06),bufferEdge(x+.13,false,.06));
  for(let x=join+.62;x<clear-.48;x+=2.5)
    g.quad(white,point(x,-1.36,.058),point(x+.35,-.94,.058),
      point(x+.48,-.94,.058),point(x+.13,-1.36,.058));

  // Share the bicycle stencil between the road and the warning panels.
  function bicycle(color:number,paint:(s:number,t:number)=>number[],arrow=false) {
    function stroke(a: number, b: number, c: number, d: number, w = .045) {
      const r = w/Math.hypot(c-a,d-b), u = (d-b)*r, v = (a-c)*r;
      g.quad(color,paint(a+u,b+v),paint(a-u,b-v),paint(c-u,d-v),paint(c+u,d+v));
    }
    for (const wheel of [-.68,.68]) for (let i=0; i<16; ++i) {
      const a=i*Math.PI/8, b=a+Math.PI/8;
      stroke(wheel+.34*Math.cos(a),.17+.34*Math.sin(a),
        wheel+.34*Math.cos(b),.17+.34*Math.sin(b));
    }
    stroke(-.68,.17,-.06,.17);
    stroke(-.06,.17,-.3,-.44);
    stroke(-.68,.17,-.25,-.32);
    stroke(-.25,-.32,.5,-.32);
    stroke(.5,-.32,-.06,.17);
    stroke(.68,.17,.41,-.53);
    stroke(.41,-.53,.65,-.53);
    stroke(-.45,-.44,-.17,-.44);
    if(!arrow) return;
    stroke(1.62,0,2.96,0,.10);
    g.tri(white,paint(2.86,-.45),paint(2.86,.45),paint(3.87,0));
  }
  for (const x of [6754,6786,6815,6859,start-11,join+1.7]) {
    const slope = (samplePalm(route,x+1)[2]-samplePalm(route,x-1)[2])*.5;
    const scale = 1/Math.hypot(1,slope);
    const origin = samplePalm(route,x)[2];
    bicycle(white,(s,t)=>{
      const u = x+(s-slope*t)*scale;
      return [u,samplePalm(route,u)[1]+.062,origin+(s*slope+t)*scale];
    },true);
  }

  // Four yield teeth across the one motor lane, pointing back at traffic.
  const slip=(x:number,d:number)=>{
    const [,y,c]=samplePalm(roads.low,x);
    return [x,y+.05,c+d];
  };
  for(const d of [-1.35,-.45,.45,1.35])
    g.tri(white,slip(start-5.72,d),slip(start-5,d+.32),slip(start-5,d-.32));

  // Keep the signposts off the three-metre path and off the ramp surface.
  for(const [x,side] of [[start+3,-1],[end-3,1],[start-6,1]]) {
    const [,h,c,w]=samplePalm(roads.low,x);
    const [,,rider]=samplePalm(route,x);
    const z=side<0 ? c-w-1.2 : Math.max(c+w+1.2,rider+2.7);
    const face=(u:number,v:number,d=0)=>[x-.08-d,h+2.04+v,z+u];
    g.post(steel,x,h-1,z,.058,3.05);
    if (x<start) {
      g.box(white,x-.06,h+1.39,z,.04,1.3,.96);
      for(const [size,color,d] of [[.39,red,.012],[.25,white,.024]])
        g.tri(color,face(-size,.31+size*.55,d),face(0,.31-size,d),face(size,.31+size*.55,d));
      bicycle(ink,(s,t)=>face(s*.32,-.31-t*.32,.02));
    } else {
      for(const [size,color,d] of [[.68,ink,0],[.63,amber,.012]])
        g.quad(color,face(0,size,d),face(-size,0,d),face(0,-size,d),face(size,0,d));
      bicycle(ink,(s,t)=>face(s*.39,-t*.39,.024));
    }
  }

  // Seal only the exposed sides. The buffer shares a flush seam with
  // the slip and there is no wall across either at-grade connection.
  for(let i=1;i<route.length;++i) {
    const a=route[i-1][0], b=route[i][0];
    if(a>=start && b<=end) continue;
    const wa=samplePalm(cycle.widths,a)[1],wb=samplePalm(cycle.widths,b)[1];
    for(const side of [-1,1]) {
      if(side<0 && (b<=start || (a>=join && b<=clear))) continue;
      g.quad(concrete,point(a,side*wa,-.235),point(a,side*wa,-.002),
        point(b,side*wb,-.002),point(b,side*wb,-.235));
    }
  }
  return g.finish();
}
