import { palmWalkWidth } from "../worldBuilder/roads/palmWalks.ts";
import { dividerApproach } from "./freewayDivider.ts";
import { guardEnd } from "../worldBuilder/roads/dividerLead.ts";
import seats from "../../../avenlab-server/src/world/palmSeats.json" with { type: "json" };
import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };

import northPlan from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };

type P = [number, number, number];
type Layer = { layer: number; geometry: BufferGeometry };
type Profile = [number, number][];
const concrete = 7, steel = 8, shadow = 20;
const drop = seats.depth;
const lift = ([x,y,z]: P, h: number): P => [x,y+h,z];

function palmY(x: number) {
  const i = plan.palm.findIndex(row => row[0] >= x);
  const [a,b] = [plan.palm[Math.max(0,i-1)], plan.palm[Math.max(1,i)]];
  return a[1] + (b[1]-a[1])*(x-a[0])/(b[0]-a[0]);
}

// Keep all details in the existing double-sided regional material batches.
function structure() {
  const vertices = new Map<number, number[]>();
  function tri(layer: number, a: P, b: P, c: P) {
    let list = vertices.get(layer);
    if (!list) vertices.set(layer, list = []);
    list.push(...a,...b,...c);
  }
  function quad(layer: number, a: P, b: P, c: P, d: P) {
    tri(layer,a,b,c);
    tri(layer,a,c,d);
  }
  function block(layer: number, x: number, y: number, z: number, w: number, h: number, depth: number) {
    const a: P = [x-w/2,y,z-depth/2], b: P = [x-w/2,y,z+depth/2];
    const c: P = [x+w/2,y,z+depth/2], d: P = [x+w/2,y,z-depth/2];
    for (const [p,q] of [[a,b],[b,c],[c,d],[d,a]]) quad(layer,p,q,lift(q,h),lift(p,h));
    quad(layer,lift(a,h),lift(b,h),lift(c,h),lift(d,h));
    quad(layer,d,c,b,a);
  }

  // Circular concrete shaft with a short flared capital and bearing collar.
  function pier(x: number, z: number, base: number, top: number, radius: number, fluted=false) {
    const ring: Profile = [[radius,base],[radius,top-1.13],[radius*1.32,top-.36],[radius*1.32,top-.12],[radius*1.12,top-.12],[radius*1.12,top]];
    function point(i: number, [r,y]: number[]): P {
      const t = i * Math.PI / 12;
      if(fluted && i%2) r*=.86;
      return [x+r*Math.cos(t),y,z+r*Math.sin(t)];
    }
    for (let i=0; i<24; i++) {
      for (let j=1; j<ring.length; j++) {
        const a = ring[j-1], b = ring[j];
        quad(j===5 || (fluted && j===1 && i%2) ? shadow : concrete, point(i,a),point(i,b),point(i+1,b),point(i+1,a));
      }
      tri(shadow,[x,top,z],point(i+1,ring[5]),point(i,ring[5]));
    }
  }

  // The normal points out from the deck. The folded steel rail has no
  // inward overhang. The open mesh screen is reserved for the outer walks.
  function edge(a: P, b: P, nx: number, nz: number, kind: "walk" | "divider" | "ramp", ex=nx, ez=nz) {
    const at = (u: number, h: number, t: number): P =>
      [a[0]+(b[0]-a[0])*t+(nx+t*(ex-nx))*u, a[1]+(b[1]-a[1])*t+h, a[2]+(b[2]-a[2])*t+(nz+t*(ez-nz))*u];
    function sweep(layer: number, profile: Profile) {
      for (let i=1; i<profile.length; i++) {
        const [x,y] = profile[i-1], [u,v] = profile[i];
        quad(layer, at(x,y,0), at(x,y,1), at(u,v,1), at(u,v,0));
      }
    }
    const walk = kind === "walk", ramp = kind === "ramp";
    if (kind !== "divider") {
      sweep(concrete, [[0,-drop],[.11,-drop+.09],[.24,-.28],[.32,-.22],[.32,.08],[0,.08],[0,0]]);
      sweep(shadow, [[.302,-.235],[.324,-.21],[.324,-.17]]);
    }
    if (ramp) {
      sweep(concrete, [[.01,.075],[.01,.24],[.1,.34],[.31,.34],[.31,.075]]);
      for(const h of [.58,.88]) sweep(steel, [[.13,h],[.13,h+.069],[.23,h+.069],[.23,h]]);
      const posts=Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/2.8);
      for(let i=0;i<posts;i++) {
        const [x,y,z]=at(.18,.33,i/posts);
        block(steel,x,y,z,.068,.56,.068);
      }
      return;
    }
    sweep(concrete, [[0,0],[0,.19],[.26,.19],[.26,kind==="divider" ? -.18 : .075]]);
    sweep(steel, [[.05,.43],[0,.48],[0,.54],[.05,.59],[0,.64],[0,.7],[.05,.75]]);
    const top = walk ? 1.34 : .84;
    sweep(steel, [[.045,top-.065],[.045,top],[.16,top],[.16,top-.065]]);
    const length = Math.hypot(b[0]-a[0], b[2]-a[2]);
    const posts = Math.ceil(length/2.8);
    for (let i=0; i<posts; i++) {
      const [x,y,z] = at(.105,.19,i/posts);
      block(steel,x,y,z,.085,top-.215,.09);
    }
    if (!walk) return;
    const wires = Math.ceil(length/.35);
    for (let i=0; i<wires; i++) {
      const p = i/wires, q = (i+1)/wires;
      for (const [l,r] of [[p,q],[q,p]]) {
        quad(steel,at(.11,.2,l),at(.11,.225,l),at(.11,1.3,r),at(.11,1.275,r));
      }
    }
  }
  function layers() {
    return [...vertices].map(([layer, values]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(values,3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return { layer, geometry };
    });
  }
  return { tri, quad, block, pier, edge, layers };
}

// The north parapet sits outside the raised sidewalk. The separate
// bicycle path on the south remains 3 cm above its concrete extension.
export function palmBridge(north: number, south: number): Layer[] {
  const brush = structure();
  const inside = north-palmWalkWidth, outer = south+3.8, center = (north+south)/2;
  const span = outer-inside, mid = (inside+outer)/2;
  const lip = (x:number):P => [x,palmY(x)-(center-north)*.015+.13,inside];
  const line = (x: number, z: number): P => [x, palmY(x)-Math.abs(z-center)*.015, z];
  const walk = (x: number, z: number): P => [x,palmY(x)-.17,z];
  const stops = [7015.635, ...plan.palm.map(p=>p[0]).filter(x=>x>7015.635 && x<7128), 7128];
  for (let i=1; i<stops.length; i++) {
    const a = stops[i-1], b = stops[i];
    const n0 = lip(a), n1 = lip(b);
    const s0 = walk(a,outer), s1 = walk(b,outer);
    brush.quad(concrete, walk(a,south), s0, s1, walk(b,south));
    brush.quad(concrete, lift(n0,-drop),lift(n1,-drop),lift(s1,-drop),lift(s0,-drop));
    brush.edge(n0,n1,0,-1,"walk");
    brush.edge(line(a,south),line(b,south),0,1,"divider");
    brush.edge(s0,s1,0,1,"walk");
  }
  // Cast the slope protection on the very same two triangles as the
  // native shoulder, including the skew at the lower road's centre bend.
  for (const face of seats.panels) slopePaving(brush,face);
  const bearing=palmY(7073)-2.15;
  brush.block(concrete,7073,bearing,mid,1.85,.88,span-1.35);
  // Match the native column centers. The added sidewalk is asymmetric.
  for(const z of [north+3.5,center+1.9,outer-3.5]) brush.pier(7073,z,1.35,bearing,.76,true);
  return brush.layers();
}

function slopePaving(brush:ReturnType<typeof structure>, rows:number[][]) {
  for(let i=1;i<rows.length;i++) {
    const [near,x,y,u,v]=rows[i-1], [far,,h,w,k]=rows[i];
    const dir=Math.sign(u-x);
    // Three centimetres of facing along the span. At the top the return
    // closes against the slab, rather than leaving a gap at the bearing.
    const at=(s:number,t:number,depth=.03):P=>[
      x+dir*depth+(w-x)*Math.min(s,t)+(u-x)*Math.max(0,s-t),
      y+(h-y)*Math.max(0,t-s)+(k-y)*Math.min(s,t)+(v-y)*Math.max(0,s-t),
      near+(far-near)*t
    ];
    brush.quad(concrete,at(0,0),at(0,1),at(1,1),at(1,0));
    brush.quad(concrete,at(0,0,0),at(0,1,0),at(0,1),at(0,0));
    for(const t of [0,1]) brush.quad(concrete,at(0,t),at(1,t),at(1,t,0),at(0,t,0));
    // Split the joints at the diagonal, so even the fine scoring
    // follows the same two planes as the concrete and the soil.
    for(let j=1;j<24;j++) {
      const s=j/24;
      for(const [a,b] of [[0,s],[s,1]]) brush.quad(shadow,
        at(s,a,.044),at(s,b,.044),at(s+.002,b,.044),at(s+.002,a,.044));
    }
    const count=Math.ceil((far-near)/.85);
    for(let j=1;j<count;j++) {
      const t=j/count;
      for(const [a,b] of [[0,t],[t,1]]) brush.quad(shadow,
        at(a,t,.045),at(b,t,.045),at(b,t+.002,.045),at(a,t+.002,.045));
    }
  }
}

// One streaming owner for all three sections. Road, curb, underside and
// railing follow the same rows without rebuilding on unrelated tile loads.
export function northBridge(exit4=false) {
  const brush=structure();
  const {upper,piers,span}=northPlan;
  const outline=[...plan.flyover.map(([x,y,z,w])=>[x,y,z,0,w]), ...span.slice(1)];
  const ramp=([x,y,z,dx,dz]:number[],side:number):P=>[x+side*dx,y,z+side*dz];
  for(let i=1;i<outline.length;i++) {
    const a=outline[i-1],b=outline[i];
    const l=ramp(a,-1),r=ramp(a,1),u=ramp(b,-1),v=ramp(b,1);
    brush.quad(concrete,lift(l,-drop),lift(r,-drop),lift(v,-drop),lift(u,-drop));
    for(const sign of [-1,1]) {
      if (a[0]<(sign<0?6820:6810)) {
        // A flush fascia fills the narrow fork before there is room
        // for a rail. Its end never projects into an adjacent lane.
        if(a[0]>=6800) {
          const start=sign<0?l:r,end=sign<0?u:v;
          brush.quad(concrete,start,end,lift(end,-drop),lift(start,-drop));
        }
        continue;
      }
      const length=Math.hypot(a[3],a[4]);
      const end=Math.hypot(b[3],b[4]);
      brush.edge(sign<0?l:r,sign<0?u:v,sign*a[3]/length,sign*a[4]/length,"ramp",
        sign*b[3]/end,sign*b[4]/end);
    }
  }
  for(const [x,z,r,h] of [...plan.piers,...plan.approachPiers]) {
    const bottom=Math.abs(z-14659.5)<1?palmY(x)-.09:1.2;
    brush.pier(x,z,bottom,h+.035,r,x===plan.approachPiers[0][0]);
  }
  const edge=([z,l,r,y,h]:number[],d:number):P=>d<0?[l,y,z]:[r,h,z];
  for(let i=1;i<upper.length;i++) {
    const a=upper[i-1], b=upper[i];
    if(a[0]<14440) continue;
    const l=edge(a,-1), r=edge(a,1), u=edge(b,-1), v=edge(b,1);
    if(a[0]<14460) {
      // Wing walls tie the slab edges to the exact elevation of the
      // tapered seat. The incoming return keeps its own shoulder grade.
      const foot=(p:P)=>lift(p,-.25-(drop-.25)*(p[2]-14440)/20);
      for(const [start,end] of [[l,u],[r,v]]) {
        brush.quad(concrete,start,end,foot(end),foot(start));
      }
      continue;
    }
    brush.quad(shadow,lift(l,-drop),lift(r,-drop),lift(v,-drop),lift(u,-drop));
    brush.edge(l,u,-1,0,"ramp");
    brush.edge(r,v,1,0,"ramp");
  }
  for(const [x,z,r,h] of piers) {
    brush.pier(x,z,1.55,h+.03,r,z===14535);
  }
  // Follow the actual western shoulder in the long approach. A narrow
  // median barrier screens the column bases without narrowing a lane.
  for(let i=1;i<plan.north.length;i++) {
    const a=plan.north[i-1], b=plan.north[i];
    if(exit4 && a[0]>=guardEnd) break;
    const wall=([z,x,y]:number[],u:number,h:number):P=>[x-8.95-u,y+h,z];
    const profile=[[0,-.36],[0,.19],[.19,.46],[.25,.92],[.53,.92],[.7,-.36]];
    for(let j=1;j<profile.length;j++) {
      const [u,y]=profile[j-1], [v,k]=profile[j];
      brush.quad(concrete,wall(a,u,y),wall(b,u,y),wall(b,v,k),wall(a,v,k));
    }
  }
  if(exit4) dividerApproach(brush,plan.north);
  return brush.layers();
}
