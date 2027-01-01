// Channelized right-in / right-out. Stations measure distance from the
// arterial lip. The approach may be skewed and have unequal corner grades.
type P = number[];
export const delaware = {x:4317, half:11, north:76};

// Match the distance between tire probes on straight and curved portions
// without moving either endpoint. Use horizontal distance on the grade.
function metreSamples(points:P[]) {
  const distances=[0];
  for(let i=1;i<points.length;i++) {
    const [x,,z]=points[i-1],[u,,v]=points[i];
    distances.push(distances[i-1]+Math.hypot(x-u,z-v));
  }
  const length=distances.at(-1)!, count=Math.ceil(length);
  let j=1;
  return Array.from({length:count+1},(_,i)=>{
    const s=length*(i/count);
    while(s>distances[j]) j++;
    const t=(s-distances[j-1])/(distances[j]-distances[j-1]);
    return points[j-1].map((v,k)=>v+t*(points[j][k]-v));
  });
}

export function splitAccess(lip:P[], end:P, lane=3.95) {
  const a=lip[0],b=lip.at(-1)!;
  const origin=a.map((v,k)=>(v+b[k])/2);
  const width=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const length=Math.hypot(end[0]-origin[0],end[2]-origin[2]);
  if(width<4*lane || length<36)throw Error("A channelized mouth needs a wider or longer approach");
  const right=[(b[0]-a[0])/width,0,(b[2]-a[2])/width];
  const exit=[(end[0]-origin[0])/length,0,(end[2]-origin[2])/length];
  if(right[0]*exit[2]-right[2]*exit[0]>-.7)throw Error("Order the lip from left to right facing the side street");
  function vertex(p:P,s:number) {
    const f=((p[0]-origin[0])*right[0]+(p[2]-origin[2])*right[2])*2/width;
    const t=Math.min(1,Math.max(0,(s-6)/23));
    const w=t*t*(3-2*t);
    const h=origin[1]+s*(end[1]-origin[1])/length;
    return [p[0]+s*exit[0]+w*(origin[0]-p[0]-exit[2]*lane*f),
      h+(1-w)*(p[1]-origin[1])-.045*w*Math.abs(f),
      p[2]+s*exit[2]+w*(origin[2]-p[2]+exit[0]*lane*f)];
  }
  const stations=[0,6,7,9,11,13,15,17,19,21,23,25,27,29,length];
  const rows=stations.map(s=>lip.map(p=>s?vertex(p,s):p));
  const point=(s:number,lateral:number,rise=0)=>{
    const l=vertex(a,s),r=vertex(b,s);
    return l.map((v,i)=>v+(r[i]-v)*(1+lateral)/2+(i===1?rise:0));
  };
  // Each side flares to one turning lane. A rounded concrete nose clears
  // the wheel paths across the flare and narrows into the centre stripe.
  const bed=[[1.1,.26],[1.3,.38],[1.65,.45],[2.2,.48],[3,.48],[5,.46],
    [7,.43],[9,.4],[11,.36],[13,.31],[15,.25],[17,.17],[19,.09],[20,.04],[20.2,.015]];
  const island:P[][]=[];
  const panel=(a:P,b:P,c:P,d:P)=>{
    for(const [p,q,r] of [[a,b,c],[a,c,d]]) {
      const n=(q[2]-p[2])*(r[0]-p[0])-(r[2]-p[2])*(q[0]-p[0]);
      island.push(n>0?[p,q,r]:[p,r,q]);
    }
  };
  const rim=bed.map(([s,w])=>[point(s,-w-.018,-.04),point(s,-w,.14),point(s,w,.14),point(s,w+.018,-.04)]);
  for(let i=1;i<rim.length;i++)for(let j=0;j<3;j++)
    panel(rim[i-1][j],rim[i-1][j+1],rim[i][j+1],rim[i][j]);
  for(const i of [0,rim.length-1]) {
    const [s,w]=bed[i],d=i?.14:-.14;
    panel(point(s+d,-w,-.04),rim[i][1],rim[i][2],point(s+d,w,-.04));
  }
  // The caller supplies graded arterial points at distance s past each
  // corner. Both curves start at that shoulder and end on the side road.
  // Reverse just the departing path so both arrays follow traffic.
  function guides(shoulder:(side:-1|1,s:number)=>P, inbound=6, outbound=20):[P[],P[]] {
    if(![inbound,outbound].every(s=>Number.isFinite(s) && s>=6))
      throw Error("Keep six metres of shoulder for each turn");
    function path(side:-1|1,reach:number) {
      const points:P[]=[];
      for(let s=reach;s>6;s--) points.push(shoulder(side,s));
      // A cubic tangent to both roads. Project the skew onto the arm so
      // the tighter corner rounds later, clear of the sidewalk lip.
      const skew=right[0]*exit[0]+right[2]*exit[2];
      const a=shoulder(side,6),b=shoulder(side,0);
      const c=point(side*skew*lane,side*.65),d=point(6,side*.65);
      for(let i=0;i<32;i++) {
        const t=i/32,u=1-t;
        points.push(a.map((v,k)=>u*u*u*v+3*u*u*t*b[k]+3*u*t*t*c[k]+t*t*t*d[k]));
      }
      // Follow the flare outside the raised nose, then return to the
      // lane centre. Leave room for the front axle at the far end.
      for(let s=6;s<length-3;s+=.5) {
        const t=Math.min(1,(s-6)/16);
        points.push(point(s,side*(.65-.15*t*t*(3-2*t))));
      }
      points.push(point(length-3,side*.5));
      return metreSamples(points);
    }
    return [path(1,inbound),path(-1,outbound).reverse()];
  }
  return {rows,island,point,length,guides};
}

export function delawareAccess(sections:P[]) {
  const {x,half,north}=delaware;
  const lip=sections.filter(r=>Math.abs(r[0]-x)<=half).map(([u,y,z,n,,,,fall])=>[u,y-(z-n)*fall,n]);
  const [,,z]=sections.find(r=>r[0]===x)!;
  // The dry block slopes across Delaware. Fit the end crown above the
  // high (west) edge, including the 45 mm fall to each gutter. The lip
  // stays fixed and the shared grade carries through the whole approach.
  return splitAccess(lip,[x,5.60,z-north]);
}

export const delawareIsland=(sections:P[])=>delawareAccess(sections).island;
