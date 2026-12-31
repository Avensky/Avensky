import { curbReturn } from "./curbReturn.ts";

// Local station and transverse metres. The adapter supplies both edges
// and pavement heights so a crowned street needs no flat datum.
export type EarlyLeft = Readonly<{dir:1|-1; reach:number; taper:number}>;
export type MedianOpening = { x:number; half:number; pocket?:number; forward?:number; backward?:number; taper?:number; earlyLeft?:EarlyLeft };
type Crossing = { x:number; half:number; north:number; south:number; turnBay:boolean; forwardReach?:number; backwardReach?:number; taper?:number; earlyLeft?:EarlyLeft };
type Flow = { forward:number; backward:number };
export const turnTaper=13;
// X increases eastward in a corridor's local coordinates. A left turn from
// +X needs the north branch (-Z). Never infer a U-turn from a missing arm.
export function fitTurnPockets(crossings:Crossing[],flow:Flow,reach:number,clearance:number) {
  const sorted=[...crossings].sort((a,b)=>a.x-b.x);
  // An early left can be added to a minor street independently of the
  // ordinary signal pockets. Never mirror it to the opposite approach.
  function enabled(j:Crossing|undefined,dir:number) {
    return !!(j && (j.turnBay || j.earlyLeft?.dir===dir) &&
      (dir>0 ? flow.forward && j.north : flow.backward && j.south));
  }
  return sorted.map((crossing,i)=>{
    const {x,half,taper,earlyLeft}=crossing;
    function fit(dir:1|-1) {
      if(!enabled(crossing,dir))return 0;
      const next=sorted[i-dir],opposes=enabled(next,-dir);
      const requested=earlyLeft?.dir===dir?earlyLeft.reach:dir>0?crossing.forwardReach:crossing.backwardReach;
      // Split a short block between its two approaches. Keep room for the
      // full taper and at least one vehicle outside the pedestrian opening.
      // A surveyed or estimated longer bay may use the rest of the block
      // only when the next junction has no opposing pocket to accommodate.
      const target=requested??reach;
      const span=next?Math.abs(next.x-x):Infinity;
      const limit=next && requested!==undefined && !opposes ? span-next.half-clearance : span/2;
      const room=Math.min(target,limit);
      return room>=half+clearance+turnTaper+6 ? room : 0;
    }
    const forward=fit(1),backward=fit(-1);
    return {x,half:half+clearance,forward,backward,pocket:Math.max(forward,backward),taper,earlyLeft};
  });
}
export type MedianBlock = {
  from:number; to:number;
  openings:MedianOpening[];
  limits:(x:number)=>[number,number];
  grade:(x:number,z:number)=>number;
  stations?:number[];
  roundTip?:(x:number)=>boolean;
  riser?:number;
};
const smooth=(s:number)=>s<=0?0:s>=1?1:s*s*(3-2*s);

// Reserve at least one car length beyond a longer, photo-fitted taper.
export function pocketTaper(j:MedianOpening,reach:number,dir:number) {
  const taper=j.earlyLeft?.dir===dir?j.earlyLeft.taper:j.taper??turnTaper;
  return taper>turnTaper && reach>=j.half+taper+6 ? taper : turnTaper;
}

// Open the approaching side only. Keep the opposite half as a refuge
// until the crosswalk. Paint and raised curbs share this taper.
export function pocketFactor(openings:MedianOpening[],x:number,dir:number) {
  let factor=0;
  for(const j of openings) {
    const ahead=(j.x-x)*dir;
    const reach=(dir>0?j.forward:j.backward)??j.pocket;
    if(reach && ahead>=0) factor=Math.max(factor,smooth((reach-ahead)/pocketTaper(j,reach,dir)));
  }
  return factor;
}

export function intersectionMedians({from,to,openings,limits,grade,riser=.14,stations:extra=[],roundTip}:MedianBlock) {
  if(!Number.isFinite(from+to+riser) || from>=to || riser<=0 ||
    openings.some(j=>!(j.half>0) || !Number.isFinite(j.x+j.half+(j.pocket??0)) || (j.pocket??0)<0))
    throw Error("Invalid median bounds");
  const blocked=openings.map(j=>[j.x-j.half,j.x+j.half]).sort((a,b)=>a[0]-b[0]);
  const beds:number[][][]=[];
  const round=(a:number)=>Math.round(a*10000)/10000;
  function edges(x:number) {
    const [left,right]=limits(x);
    if(!Number.isFinite(left+right) || right-left<.4) throw Error("No room for a median at "+x);
    return [left,right];
  }
  function row(x:number,north:number,south:number) {
    const r=[x,grade(x,north)+riser,north,grade(x,south)+riser,south];
    if(!r.every(Number.isFinite)) throw Error("Missing median elevation");
    return r.map(round);
  }
  // Mirror the sidewalk corner profile across a narrow concrete island.
  // A short flat joins the returns so the last collision panel has area.
  function nose(x:number,d:number) {
    if(!roundTip?.(x))return;
    const [n,s]=edges(x),radius=(s-n-.15)/2;
    if(s-n>1)return; // Keep the original elliptical end on a wide refuge.
    const {arc}=curbReturn([0,0,0],[radius,0,0],[0,0,radius],.08,radius);
    const rows=arc.map(([u,,v])=>{
      const station=round(x+d*u),[l,r]=edges(station);
      return row(station,l+v,r-v);
    });
    return {radius,rows:d>0?rows.reverse():rows};
  }
  function add(a:number,b:number) {
    if(b-a<6) return;
    const end=Math.min(3.6,(b-a)/3),stations=[a,b,...extra.filter(x=>x>a && x<b)];
    for(let t=.3;t<end;t+=.3) stations.push(a+t,b-t);
    const n=Math.ceil((b-a-end*2)/3);
    for(let i=0;i<=n;i++) stations.push(a+end+(b-a-end*2)*i/n);
    const first=nose(a,1),last=nose(b,-1),bed:number[][]=[];
    for(const x of [...new Set(stations.map(round))].sort((u,v)=>u-v)) {
      const tip=x-a<b-x?first:last;
      if(tip && Math.min(x-a,b-x)<=tip.radius+.02)continue;
      const [left,right]=edges(x);
      const radius=Math.min(end,(right-left)*.65);
      const f=Math.max(0,1-Math.min(x-a,b-x)/radius);
      const inset=tip?0:((right-left)/2-.2)*(1-Math.sqrt(Math.max(0,1-f*f)));
      if(!bed.length || x-bed.at(-1)![0]>.02) bed.push(row(x,left+inset,right-inset));
    }
    beds.push([...(first?.rows??[]),...bed,...(last?.rows??[])]);
  }
  let cursor=from;
  for(const [lo,hi] of blocked) {
    if(cursor>=to) break;
    add(cursor,Math.min(lo,to));
    cursor=Math.max(cursor,hi);
  }
  if(cursor<to) add(cursor,to);
  return beds;
}

// Return normalized planting positions so a corridor can select its own
// models. Preserve visibility past low plants before allowing a trunk.
export function* plantingSites(rows:number[][],concrete?:boolean[]) {
  const start=rows[0][0],end=rows.at(-1)![0];
  let nextTree=start+21;
  for(let i=1;i<rows.length-1;i++) {
    const r=rows[i],width=r[4]-r[2],x=r[0];
    if(x<start+9 || x>end-9 || width<2.35) continue;

    const full=width>5.8;
    const tree=full && x>=nextTree && x<end-21;
    // A root on soil is insufficient if the planting projects over the nose.
    const margin=tree?5:1.25;
    if(concrete) {
      let lo=i,hi=i;
      while(lo>0 && rows[lo][0]>x-margin)lo--;
      while(hi<rows.length-1 && rows[hi][0]<x+margin)hi++;
      if(concrete.slice(lo,hi).some(Boolean))continue;
    }
    if(tree) nextTree=x+23;
    const t=tree || !full ? .5 : i%2 ? .36 : .64;
    yield {row:r,index:i,t,tree};
  }
}
