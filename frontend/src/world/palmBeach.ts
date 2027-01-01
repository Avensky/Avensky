import { type avenueBrush, samplePalm } from "./palmAvenue.ts";

type Row = number[];
const white=3, yellow=4, concrete=7, joint=20;
const point=(r:Row,z:number,dy:number)=>[r[0],r[1]+dy,z];
const centre=(r:Row)=>(r[2]+r[3])/2;
const rise=([x]:Row)=>.13*Math.min(1,Math.max(0,4177.635-x,x-4189.635)/2.15);
const pocket=([x]:Row)=>Math.max(0,Math.min(1,(x-3880)/46));

// The native street, walk and bank triangles are rendered by the caller.
// Follow the exact same grade breaks for the curb, slab joints and paint.
export function paintBeach(g:ReturnType<typeof avenueBrush>,beach:number[][]) {
  function stripe(layer:number,a:Row,b:Row,z:number,v:number,width:number,dy=.035) {
    const w=width/2;
    g.quad(layer,point(a,z-w,dy),point(a,z+w,dy),point(b,v+w,dy),point(b,v-w,dy));
  }
  for(let i=1;i<beach.length;i++) {
    const a=beach[i-1];
    let b=beach[i];
    // North-facing curb, south-facing skirt. Neither becomes a wheel collider.
    if(a[0]>=4177.635 && b[0]<=4189.635) continue;
    g.quad(concrete,point(a,a[3],rise(a)),point(b,b[3],rise(b)),point(b,b[3],-.16),point(a,a[3],-.16));
    g.quad(concrete,point(a,a[4],-.16),point(b,b[4],-.16),point(b,b[4],rise(b)),point(a,a[4],rise(a)));
    if(i===1)
      g.quad(concrete,point(a,a[3],-.16),point(a,a[4],-.16),point(a,a[4],.13),point(a,a[3],.13));
    for(let x=Math.ceil(a[0]/3.5)*3.5;x+.018<b[0];x+=3.5) {
      const u=samplePalm([a,b],x), v=samplePalm([a,b],x+.018);
      g.quad(joint,point(u,u[3],rise(u)+.008),point(u,u[4],rise(u)+.008),
        point(v,v[4],rise(v)+.008),point(v,v[3],rise(v)+.008));
    }

    // End both approaches at their stop bars, before the zebra markings.
    if(a[0]>=4189.635) {
      if(b[0]<=4193) continue;
      const start=a[0]<4193?samplePalm([a,b],4193):a;
      stripe(yellow,start,b,start[2]+.47,b[2]+.47,.15,.046);
      stripe(white,start,b,start[3]-.47,b[3]-.47,.15,.046);
      continue;
    }
    if(a[0]>=4174 || (a[0]>=3929.15 && b[0]<=3939.45)) continue;
    if(b[0]>4174)b=samplePalm([a,b],4174);
    for(const d of [-1,1]) {
      const k=d<0?2:3;
      // On undivided Old Palm use the centre as a two-way turn lane.
      // Two through lanes on each side stay outside the painted pocket.
      stripe(yellow,a,b,centre(a)+d*(.15+1.4*pocket(a)),centre(b)+d*(.15+1.4*pocket(b)),.135);
      stripe(white,a,b,a[k]-d*(2.15-.95*pocket(a)),b[k]-d*(2.15-.95*pocket(b)),.14);
      stripe(white,a,b,a[k]-d*.28,b[k]-d*.28,.105);
    }
    // From 3rd toward the coast the road narrows to one lane each way.
    // Split each dash on mesh boundaries without restarting its pattern.
    if(a[0]<3450) continue;
    for(let x=Math.floor(a[0]/10)*10;x<b[0];x+=10) {
      const lo=Math.max(a[0],x),hi=Math.min(b[0],x+3.35);
      if(hi<=lo) continue;
      const u=samplePalm([a,b],lo), v=samplePalm([a,b],hi);
      for(const d of [-1,1]) {
        stripe(white,u,v,centre(u)+d*(3.4+1.25*pocket(u)),centre(v)+d*(3.4+1.25*pocket(v)),.135);
        if(pocket(u)===1) stripe(yellow,u,v,centre(u)+d*1.25,centre(v)+d*1.25,.12);
      }
    }
  }

  // Use the avenue's streamed lamp asset. Sink each base into the outer
  // bank, keeping the full sidewalk and both bike buffers unobstructed.
  for(let x=beach[0][0]+10,i=0;x<4170;x+=21,i++) {
    const [,y,n,,w]=samplePalm(beach,x);
    const south=i%2===1;
    if(!south && Math.abs(x-3934.3)<14) continue;
    g.lamp(x,y-.2,south?w+.6:n-.6,0,south?-1:1);
  }
}
