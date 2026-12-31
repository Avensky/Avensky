import { ease } from "./exitApproach.ts";
import { dividerLead } from "./dividerLead.ts";
import { samplePalm } from "../../world/palmAvenue.ts";

type P = number[];
type Span = { from:number; to:number; x:(z:number)=>number; lead:number };
type Quad = (layer:number,a:P,b:P,c:P,d:P)=>void;
const snap=(...p:number[])=>p.map(v=>Math.round(v*10000)/10000);

// Join the two actual pavement edges, which can use different section
// spacing, bearings and elevations. Never bridge an off-ramp gore.
export function freewayMedian(west:P[],east:P[],supports:Span[],quad:Quad,walls:P[][]) {
  function edge(points:P[]) {
    const rows=points.map(([x,y,z])=>[z,x,y]);
    if(rows.some(([z],i)=>i && z<=rows[i-1][0]))throw Error("Folded inside shoulder");
    return (z:number)=>samplePalm(rows,z);
  }
  const left=edge(west),right=edge(east);
  const start=Math.max(west[0][2],east[0][2]),end=Math.min(west.at(-1)![2],east.at(-1)![2]);
  if(end<=start)throw Error("No shared freeway pavement");
  // Split at every source joint. The same asphalt triangles feed surface
  // rendering, vehicle contacts and the terrain cut under both shoulders.
  const joints=new Set([...west,...east].map(p=>p[2]).filter(z=>z>=start&&z<=end));
  const stations=[...joints].sort((a,b)=>a-b);
  let a:P=[],b:P=[];
  for(const z of stations) {
    const [,x,y]=left(z),[,u,h]=right(z);
    if(u<=x+.8 || Math.abs(y-h)>.07*(u-x))throw Error("Check opposing shoulders at "+z);
    const c=snap(x,y,z),d=snap(u,h,z);
    if(a.length)quad(2,a,c,d,b);
    a=c;b=d;
  }

  // Centre the barrier between directions. Flare its foot around each row
  // of pier shafts and follow the skew of the span through the opening.
  function align(z:number) {
    let x=(left(z)[1]+right(z)[1])/2,foot=.36;
    for(const span of supports) {
      const distance=Math.max(0,span.from-z,z-span.to);
      x+=(span.x(z)-x)*ease(span.lead,0,distance);
      foot+=(1.2-.36)*ease(18,0,distance);
    }
    return {x,foot};
  }
  const cuts=[start,...supports.flatMap(s=>[s.from,s.to]),end];
  const divider:P[]=[];
  for(let i=1;i<cuts.length;i++) {
    const z0=cuts[i-1],n=Math.ceil((cuts[i]-z0)/5);
    for(let k=i===1?0:1;k<=n;k++) {
      const z=z0+(cuts[i]-z0)*k/n,{x,foot}=align(z);
      const lo=Math.max(start,z-2),hi=Math.min(end,z+2);
      const scale=Math.hypot(1,(align(hi).x-align(lo).x)/(hi-lo));
      const [,l,y]=left(z),[,r,h]=right(z);
      const half=foot*scale;
      if(l>=x-half || x+half>=r)throw Error("Barrier outside inside shoulders at "+z);
      divider.push(snap(z,x,y+(h-y)*(x-l)/(r-l),half));
    }
  }

  // Extend only the existing northbound shoulder as its guard bends away.
  // Stop under the divider at the first joint shared by both directions.
  const lead=dividerLead(east,divider);
  const inner=(r:typeof lead[number])=>snap(r.center,r.grade,r.station);
  const outer=(r:typeof lead[number])=>snap(r.edgeX,r.edgeY,r.station);
  for(let i=1;i<lead.length;i++) {
    const a=lead[i-1],b=lead[i];
    quad(2,inner(a),inner(b),outer(b),outer(a));
  }

  // Vertical, non-road collision faces protect both sides at every LOD.
  // The bevel fits inside this envelope and the ends close at the last row.
  const foot=([z,x,y,w]:P,sign:number)=>snap(x+sign*w,y-.10,z);
  function face(p:P,q:P) {
    const up=([x,y,z]:P)=>snap(x,y+1.12,z);
    walls.push([p,q,up(q)],[p,up(q),up(p)]);
  }
  for(let i=1;i<divider.length;i++) {
    const r=divider[i-1],s=divider[i];
    face(foot(r,-1),foot(s,-1));
    face(foot(s,1),foot(r,1));
  }
  const first=divider[0],last=divider.at(-1)!;
  face(foot(first,1),foot(first,-1));
  face(foot(last,-1),foot(last,1));
  return divider;
}
