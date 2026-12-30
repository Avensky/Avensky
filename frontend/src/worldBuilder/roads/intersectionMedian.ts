// Local station and transverse metres. The adapter supplies both edges
// and pavement heights so a crowned street needs no flat datum.
export type MedianOpening = { x:number; half:number; pocket?:number };
export type MedianBlock = {
  from:number; to:number;
  openings:MedianOpening[];
  limits:(x:number)=>[number,number];
  grade:(x:number,z:number)=>number;
  riser?:number;
};
const smooth=(s:number)=>s<=0?0:s>=1?1:s*s*(3-2*s);

// Open the approaching side only. Keep the opposite half as a refuge
// until the crosswalk. Paint and raised curbs share this taper.
export function pocketFactor(openings:MedianOpening[],x:number,dir:number) {
  let factor=0;
  for(const j of openings) {
    const ahead=(j.x-x)*dir;
    if(j.pocket && ahead>=0) factor=Math.max(factor,smooth((j.pocket-ahead)/13));
  }
  return factor;
}

export function intersectionMedians({from,to,openings,limits,grade,riser=.14}:MedianBlock) {
  if(!Number.isFinite(from+to+riser) || from>=to || riser<=0 ||
    openings.some(j=>!(j.half>0) || !Number.isFinite(j.x+j.half+(j.pocket??0)) || (j.pocket??0)<0))
    throw Error("Invalid median bounds");
  const blocked=openings.map(j=>[j.x-j.half,j.x+j.half]).sort((a,b)=>a[0]-b[0]);
  const beds:number[][][]=[];
  const round=(a:number)=>Math.round(a*10000)/10000;
  function add(a:number,b:number) {
    if(b-a<6) return;
    const end=Math.min(3.6,(b-a)/3),stations=[a,b];
    for(let t=.3;t<end;t+=.3) stations.push(a+t,b-t);
    const n=Math.ceil((b-a-end*2)/3);
    for(let i=0;i<=n;i++) stations.push(a+end+(b-a-end*2)*i/n);
    const bed:number[][]=[];
    for(const x of [...new Set(stations.map(round))].sort((u,v)=>u-v)) {
      const [left,right]=limits(x);
      if(!Number.isFinite(left+right) || right-left<.4) throw Error("No room for a median at "+x);
      const f=Math.max(0,1-Math.min(x-a,b-x)/end);
      const inset=((right-left)/2-.2)*(1-Math.sqrt(Math.max(0,1-f*f)));
      const north=left+inset,south=right-inset;
      const row=[x,grade(x,north)+riser,north,grade(x,south)+riser,south];
      if(!row.every(Number.isFinite)) throw Error("Missing median elevation");
      if(!bed.length || x-bed.at(-1)![0]>.02) bed.push(row.map(round));
    }
    beds.push(bed);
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
export function* plantingSites(rows:number[][]) {
  const start=rows[0][0],end=rows.at(-1)![0];
  let nextTree=start+21;
  for(let i=1;i<rows.length-1;i++) {
    const r=rows[i],width=r[4]-r[2],x=r[0];
    if(x<start+9 || x>end-9 || width<2.35) continue;
    const full=width>5.8;
    const tree=full && x>=nextTree && x<end-21;
    if(tree) nextTree=x+23;
    const t=tree || !full ? .5 : i%2 ? .36 : .64;
    yield {row:r,index:i,t,tree};
  }
}
