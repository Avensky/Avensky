import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import { avenueBrush, samplePalm } from "./palmAvenue.ts";

const asphalt = 2, white = 17, green = 18;
const [start,end]=cycle.crossing;
const [join,clear]=cycle.rejoin;

// Travel east on Palm's outside edge. The southbound slip carries the
// green crossing at grade. The next ramp passes above this alignment.
export function palmCycle() {
  const { route, paving } = cycle;
  const g = avenueBrush();
  // Already clipped against Palm and both edges of the slip. Keep these
  // faces in the native order, with no second pavement in the crossing.
  for (const [a,b,c] of paving) g.tri(asphalt,a,b,c);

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
    // The existing curb is closer at the start of the trail. Match its
    // stripe exactly, then flare to the full path width over 15 metres.
    const outside=(x:number)=>.36+1.06*Math.min(1,(x-route[0][0])/15);
    g.quad(white,point(a,outside(a)-.06,.058),point(a,outside(a)+.06,.058),
      point(b,outside(b)+.06,.058),point(b,outside(b)-.06,.058));
  }
  for (let i=1; i<route.length; ++i) {
    const a = route[i-1][0], b = route[i][0];
    if (b<=start || a>=end) {
      edge(a,b);
      // A green entry panel and double buffer mark the return to Palm.
      // No curb crosses the opening or separates the two asphalt edges.
      if(a>=join && b<=clear) {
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

  // Short diagonal separators make the buffer legible on the approach
  // to the light without extending into either lane.
  for(let x=join+.62;x<clear-.48;x+=2.5) {
    g.quad(white,point(x,-1.36,.058),point(x+.35,-.94,.058),
      point(x+.48,-.94,.058),point(x+.13,-1.36,.058));
  }

  // Orient each bicycle and arrow in the local direction of travel.
  // Resample the grade for every vertex, including the downhill bend.
  for (const x of [6754,6786,6815,6861,6887,6912,6929]) {
    const slope = (samplePalm(route,x+1)[2]-samplePalm(route,x-1)[2])*.5;
    const scale = 1/Math.hypot(1,slope);
    const origin = samplePalm(route,x)[2];
    const ink = (s: number, t: number) => {
      const u = x+(s-slope*t)*scale;
      return [u,samplePalm(route,u)[1]+.062,origin+(s*slope+t)*scale];
    };
    function stroke(a: number, b: number, c: number, d: number, w = .045) {
      const r = w/Math.hypot(c-a,d-b), u = (d-b)*r, v = (a-c)*r;
      g.quad(white,ink(a+u,b+v),ink(a-u,b-v),ink(c-u,d-v),ink(c+u,d+v));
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
    stroke(1.62,0,2.96,0,.10);
    g.tri(white,ink(2.86,-.45),ink(2.86,.45),ink(3.87,0));
  }
  // Seal the edges down to the native gravel base. Omit the contact
  // faces where the path crosses a ramp or joins the avenue at grade.
  for(let i=1;i<route.length;++i) {
    const a=route[i-1][0], b=route[i][0];
    if(a<6760 || (a>=start && b<=end)) continue;
    for(const z of [-1.5,1.5]) {
      if(z<0 && a>=join && b<=clear) continue;
      g.quad(7,point(a,z,-.235),point(a,z,-.002),point(b,z,-.002),point(b,z,-.235));
    }
  }
  return g.finish();
}
