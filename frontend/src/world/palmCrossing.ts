import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { palmSignals } from "./palmSignals.ts";

type P = number[];
type Layer = { layer: number; geometry: BufferGeometry };
const ease = (v: number) => {
  const t = Math.max(0, Math.min(1,v));
  return t*t*(3-2*t);
};

// Same selective grade as regional_mixed_room/crossing.rs. Never raise
// the through lanes or either low approach when the upper ramp climbs.
export function crossingY(x:number, y:number, z:number, road:boolean) {
  if (x<6958 || x>7155 || z<14500 || z>14900) return y;
  if (!road) {
    const cut = ease((x-7029)/14)*ease((z-14559)/16)*ease((7110-x)/12);
    return y - cut*Math.max(0, y-1.95);
  }
  const pad=x>=7005.63 && x<=7015.64 && z>=14655.38 && z<=14665.39;
  const apron=x>=6985.63 && x<=6995.64 && z>=14665.38 && z<=14667.15;
  if ((pad || apron) && y>=10 && y<=11.1)
    return 11.47 + (x-7005.635)*.006 - Math.abs(z-14659.5)*.015;
  if (x<=7118 && z<=14694.5 && y>4 && (x>7040 || y>12))
    return y + 5.3*ease((x-6958)/82)*ease((z-14500)/82);
  return y;
}

export function onPalmDeck(x:number, z:number) {
  if (x>=6935.635 && x<=7238 && z>=14651.5 && z<=14665.387) {
    return !(x>=7005.635 && x<=7015.635 && z>=14655.387);
  }
  for (const rows of [plan.south, plan.north]) for(let i=1; i<rows.length; i++) {
    const a=rows[i-1], b=rows[i];
    if (z>=a[0] && z<=b[0] && Math.abs(x-(a[1]+(b[1]-a[1])*(z-a[0])/(b[0]-a[0])))<=8.95) return true;
  }
  return false;
}

// Bounded, receipt-gated assets shared by the driving camera and map view.
// The native provider cuts the same top faces into its 10 m cells.
export function palmCrossing(): Layer[] {
  const faces = new Map<number, number[]>();
  const tri = (layer:number,a:P,b:P,c:P) => {
    let list=faces.get(layer);
    if (!list) { list=[]; faces.set(layer,list); }
    list.push(...a,...b,...c);
  };
  const quad = (layer:number,a:P,b:P,c:P,d:P) => {
    tri(layer,a,b,c); tri(layer,a,c,d);
  };
  const down = ([x,y,z]:P, h:number) => [x,y-h,z];
  function pier(x:number, z:number, top:number, width:number, depth:number, base:number) {
    const a=[x-width/2,top,z-depth/2], b=[x-width/2,top,z+depth/2];
    const c=[x+width/2,top,z+depth/2], d=[x+width/2,top,z-depth/2];
    for (const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) quad(7,p,q,down(q,top-base),down(p,top-base));
    quad(7,a,b,c,d);
  }
  for(const [a,b,c] of plan.banks) tri(5,a,b,c);
  for(let i=1;i<plan.palm.length;i++) {
    const [a,b]=[plan.palm[i-1],plan.palm[i]];
    const point = ([x,y]:P,z:number,h=0) => [x,y-Math.abs(z-14659.5)*.015+h,z];
    const end = a[0]===7005.635 ? 14655.387 : 14665.387;
    let start=14651.5;
    for(const next of [14655.387,14659.5,14665.387]) {
      if(next>end) break;
      quad(2,point(a,start),point(a,next),point(b,next),point(b,start));
      start=next;
    }
    if (a[0]>=7015 && b[0]<=7128) {
      for(const z of [14651.5,14665.387]) {
        const p=point(a,z), q=point(b,z);
        quad(7,p,q,down(q,.9),down(p,.9));
        quad(7,p,q,down(q,-.72),down(p,-.72));
        quad(8,down(p,-.72),down(q,-.72),down(q,-.82),down(p,-.82));
      }
      quad(7,point(a,14651.5,-.9),point(b,14651.5,-.9),point(b,14665.387,-.9),point(a,14665.387,-.9));
    }
    for(const [z,layer] of [[14651.82,3],[14655,3],[14658.36,4],[14658.6,4],[14661.9,3],[14665,3]]) {
      const dashed = z===14655 || z===14661.9;
      for(let x=a[0];x<b[0];x+=dashed ? 10 : b[0]-a[0]) {
        const row=(u:number)=>[u,a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0])];
        const p=row(x), q=row(dashed?Math.min(x+3,b[0]):b[0]);
        quad(layer,point(p,z-.065,.023),point(p,z+.065,.023),point(q,z+.065,.023),point(q,z-.065,.023));
      }
    }
  }
  for (const rows of [plan.south,plan.north]) for(let i=1;i<rows.length;i++) {
    const [a,b]=[rows[i-1],rows[i]];
    const point=([z,x,y]:P,d:number,h=0)=>[x+d,y+h,z];
    quad(2,point(a,-8.95),point(b,-8.95),point(b,8.95),point(a,8.95));
    for (const d of [-7.3,-3.65,0,3.65,7.3]) {
      const dashed = Math.abs(d)<7;
      for (let z=a[0];z<b[0];z+=dashed?10:b[0]-a[0]) {
        const row=(v:number)=>a.map((u,j)=>u+(b[j]-u)*(v-a[0])/(b[0]-a[0]));
        const p=row(z), q=row(dashed?Math.min(z+3,b[0]):b[0]);
        const median = d===(rows===plan.south?7.3:-7.3);
        quad(median?4:3,point(p,d-.075,.025),point(q,d-.075,.025),point(q,d+.075,.025),point(p,d+.075,.025));
      }
    }
  }
  // Abutments and a median pier leave the carriageways open below Palm.
  for(const [x,top,w] of [[7016,10.66,1.2],[7040,10.8,1.7],[7073,10.95,1.7],[7107,10.9,1.7],[7128,10.7,1.2]]) {
    pier(x,14658.45,top,w,13.8,1.45);
  }
  for (const [x,z,top] of [[6970,14689,20.8],[6997,14681,20.95],[7010,14675,20.5],
      [7071,14626,15.15],[7099,14576,10.6]]) {
    pier(x,z,top,1.5,1.5,1.2);
    pier(x,z,top,3.3,2.55,top-.8);
  }
  const layers = palmSignals();
  for (const [layer, vertices] of faces) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    layers.push({layer, geometry});
  }
  return layers;
}
