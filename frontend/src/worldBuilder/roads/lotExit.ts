import { samplePalm } from "../../world/palmAvenue.ts";
import { streetStandards } from "./streetSection.ts";

// X is the longitudinal street station. Side -1 is the north curb.
// A drive crosses the whole walk at street grade, then narrows through
// two quarter circles into the lot. Keep the pedestrian strip continuous.
export type LotExit={x:number; side:-1|1; width:number; radius:number; depth:number; blend:number};
export const lotExitStandards={width:6.5,radius:2.5,depth:8,blend:3.5} as const;
// Staggered north approaches meet only westbound Palm. They get a
// lowered bike crossing, not a through opening in the divided road.
// Keep the surveyed order but fit the last three mouths to the shorter
// installed gap between 18th and Saturn. These widths are estimates.
function northExit(name:string,x:number,width=8,radius=3) {
  return {name,x,side:-1 as const,width,radius,depth:10,blend:3.5};
}
export const thermalNorth=northExit("Thermal",6392,10,5);
export const northExits=[
  northExit("15th",5765),northExit("16th",5937),thermalNorth,
  northExit("Alice",6420),northExit("Betty",6447),northExit("Claire",6474),
];
export function northLanding(sections:number[][],exit:LotExit) {
  const {x,depth,width}=exit;
  const [,h,c,n,,,,fall]=samplePalm(sections,x);
  return [round(n-streetStandards.walk-depth),x,round(h-(c-n)*fall),width/2,0];
}
export const palmExits:LotExit[]=[
  // Estimated from the June 2026 westbound view at 1350 Palm.
  {x:5419,side:-1,...lotExitStandards},
  ...northExits,
];
export function reserveExit(exit:LotExit):[number,number] {
  const reach=exit.width/2+exit.radius+exit.blend;
  return [exit.x-reach,exit.x+reach];
}
const round=(n:number)=>Math.round(n*10000)/10000;

// Use these exact stations on both sides of a public curb seam. A
// longer opposing triangle can leave a gap after float32 conversion.
export function throatStations({x,width,radius}:LotExit) {
  const half=width/2,mouth=half+radius;
  const stations:number[]=[];
  for(const d of [-1,1]) {
    for(let i=0;i<8;i++) stations.push(round(x+d*(mouth-radius*Math.sin(i*Math.PI/16))));
    stations.push(round(x+d*half));
  }
  return stations;
}

export function fitLotExit(run:number[][],exit:LotExit,rise:number,landing?:number[]) {
  const {x,side,width,radius,depth,blend}=exit;
  const half=width/2, mouth=half+radius,[start,end]=reserveExit(exit);
  if(!Number.isFinite(start+end+rise+depth) || !(width>0 && radius>0 && depth>radius &&
    blend>0 && rise>0 && run.length>=2 && run[0][0]<start && run[run.length-1][0]>end))
    throw Error("Lot exit must fit on a continuous raised sidewalk");
  const positions=new Set([...run.map(r=>r[0]),...throatStations(exit)]);
  for(const d of [-1,1]) {
    for(let i=1;i<=6;i++) positions.add(round(x+d*(mouth+blend*i/6)));
  }
  const walk=[...positions].sort((a,b)=>a-b).map(u=>{
    const i=run.findIndex(r=>r[0]>=u);
    const a=run[Math.max(0,i-1)],b=run[i];
    const t=a===b?1:(u-a[0])/(b[0]-a[0]);
    const row=b.map((v,k)=>a[k]+(v-a[k])*t);
    const q=Math.max(0,Math.min(1,(Math.abs(u-x)-mouth)/blend));
    row[1]-=rise*(1-q*q*(3-2*q));
    return row.map(round);
  });
  const deck:number[][][]=[],curbs:number[][][]=[],cuts:number[][]=[];
  const rails:number[][][]=[[],[]];
  // Compare in the same 0.1 mm precision as the fitted walk. A fractional
  // station on a rounding boundary must keep both ends of the mouth.
  const inside=walk.filter(r=>r[0]>=round(x-mouth) && r[0]<=round(x+mouth));
  // A public side street flattens at its first cross section. Carry that
  // edge verbatim to the back of the apron, leaving Palm's crown intact.
  const point=(r:number[],d:number)=>d===depth && landing ?
    [r[0],landing[2],landing[0]] : [r[0],r[1],round(r[side<0?2:3]+side*d)];
  const arc=(r:number[])=>{
    if(r[0]>=round(x-half) && r[0]<=round(x+half))return radius;
    const k=Math.min(radius,Math.max(0,mouth-Math.abs(r[0]-x)));
    return round(radius-Math.sqrt(Math.max(0,radius*radius-k*k)));
  };
  for(let i=1;i<inside.length;i++) {
    const a=inside[i-1],b=inside[i],da=arc(a),db=arc(b);
    const throat=da===radius && db===radius;
    const strip=(from:number,p:number,q:number)=>{
      const l=point(a,from),r=point(b,from),u=point(a,p),v=point(b,q);
      if(p>from)deck.push(side<0?[u,l,v]:[l,u,r]);
      if(q>from)deck.push(side<0?[v,l,r]:[r,u,v]);
    };
    strip(0,da,db);
    if(throat)strip(radius,depth,depth);
    else {
      const edge=[point(a,da),point(b,db)];
      if(db===radius)edge.push(point(b,depth));
      if(da===radius)edge.unshift(point(a,depth));
      // Preserve both continuous edges for a two-column editor terrain grid.
      const rail=rails[a[0]<x?0:1];
      rail.push(...(rail.length?edge.slice(1):edge));
      curbs.push(side<0?edge:edge.reverse());
    }
    const z=[point(a,0)[2],point(b,0)[2],point(a,throat?depth:da)[2],point(b,throat?depth:db)[2]];
    cuts.push([a[0],b[0],Math.min(...z),Math.max(...z),round(Math.min(a[1],b[1])-.35)]);
  }
  rails[1].reverse();
  return {walk,lot:{deck,curbs,cuts},rails};
}
