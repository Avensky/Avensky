import { BufferGeometry, Float32BufferAttribute } from "three";
import source from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import north from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };

type P = [number, number, number];
type Layer = { layer: number; geometry: BufferGeometry };
const plan = source as typeof source & { low: number[][]; lowJoin: number[][]; flyover: number[][] };
const hillEnd = north.grid[north.grid.length-1][0][0];
const innerStart = plan.lowJoin.find(row=>row[0]>=hillEnd)?.[0] ?? hillEnd;
const gravel = 7, grass = 19, steel = 8, post = 20;
const unit = (v: number) => Math.min(1, Math.max(0,v));
const mix = (a: P, b: P, t: number): P =>
  [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

// The southbound outer edge moves east during the merge. Clip against its
// interpolated edge even at stations between the mainline cross sections.
function freewayEdge(z: number) {
  const i = plan.south.findIndex(row=>row[0]>=z);
  if (i < 1) return Infinity;
  const [a,u] = plan.south[i-1], [b,v] = plan.south[i];
  return u+(v-u)*(z-a)/(b-a)-8.95;
}

function section([x,y,z,dx,dz]: number[], side: number) {
  const half = Math.hypot(dx,dz), nx = side*dx/half, nz = side*dz/half;
  const edgeX = x+side*dx, edgeZ = z+side*dz;
  const inside = side<0;
  // Keep the inner slope below the branching flyover at the split. The
  // planted garden owns the wider gap once the roads are far enough apart.
  let reach = Math.min(10.45-half, 1.45+1.55*(y-2));
  if (inside && x<=6820) {
    const i = plan.flyover.findIndex(row=>row[0]>=x);
    const [a,,az,aw] = plan.flyover[Math.max(0,i-1)], [b,,bz,bw] = plan.flyover[Math.max(1,i)];
    const upper = az+aw+(bz+bw-az-aw)*(x-a)/(b-a);
    reach = Math.min(reach, Math.max(0,edgeZ-upper-.33));
  }
  if (inside && x>7040) {
    const space = freewayEdge(edgeZ)-edgeX;
    // The left fan closes at the lane seam. Stop before the last shoulder
    // tapers out so there is no barrier or fill across the merging lane.
    reach = Math.min(reach, Math.max(0,space-.14));
  }
  const fade = unit(reach/.8);
  const shoulder = Math.min(.54,reach*.4);
  const toe = 1.45 + .007*unit((x-7034)/10)*Math.max(0,z-14695);
  const p = (out: number, h: number): P => [edgeX+nx*out,y+h*fade,edgeZ+nz*out];
  // The planted cut rises directly from the left shoulder. Start the
  // inner W-beam only past the hill, and the outer one past the yield.
  const start = inside ? innerStart : cycle.crossing[1];
  const rail = unit((x-start)/9)*unit((14787-z)/9);
  return {
    x, z, rail, p,
    edge:p(0,-.018), shoulder:p(shoulder,-.07),
    bank:p(shoulder+.22*(reach-shoulder), -.12+.19*(toe-y)),
    toe:p(reach,toe-y),
  };
}

// Visual finish only. The signed crossing's dirt triangles provide the
// foundation. Sweep the actual lateral vectors through the turn, retaining
// the shrinking width of the last southbound merge stations.
export function palmEmbankment(): Layer[] {
  if (!plan.low || !plan.lowJoin || !plan.flyover) return [];
  const path = [...plan.low.map(([x,y,z,w])=>[x,y,z,0,w]), ...plan.lowJoin.slice(1)];
  const faces = new Map<number, number[]>();
  function quad(layer: number, a: P, b: P, c: P, d: P) {
    let list = faces.get(layer);
    if (!list) faces.set(layer,list=[]);
    // A zero-width end on either side of the split needs just one triangle.
    if (a[0]!==d[0] || a[1]!==d[1] || a[2]!==d[2]) list.push(...a,...b,...d);
    if (b[0]!==c[0] || b[1]!==c[1] || b[2]!==c[2]) list.push(...b,...c,...d);
  }
  for (const side of [-1,1]) {
    const rows = path.map(row=>section(row,side));
    for (let i=1; i<rows.length; i++) {
      const a=rows[i-1], b=rows[i];
      if (side<0 && (b.x<=6800 || (a.x>=6820 && b.x<=innerStart) || a.z>=14820)) continue;
      if (side>0 && a.x>=6780 && b.x<=cycle.crossing[1]) continue;
      quad(gravel,a.edge,b.edge,b.shoulder,a.shoulder);
      quad(grass,a.shoulder,b.shoulder,b.bank,a.bank);
      quad(grass,a.bank,b.bank,b.toe,a.toe);
      if (!a.rail && !b.rail) continue;

      // Low galvanized W-beam with returned ends and individual posts.
      for (const [h,k,u,v] of [[.44,.51,.41,.34],[.51,.58,.34,.41],[.58,.65,.41,.34],[.65,.72,.34,.41]]) {
        quad(steel,a.p(u,h*a.rail),b.p(u,h*b.rail),b.p(v,k*b.rail),a.p(v,k*a.rail));
      }
      const count = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/3.8);
      for (let j=0; j<count; j++) {
        const t=j/count;
        if (a.rail+(b.rail-a.rail)*t < .15) continue;
        const base=mix(a.p(.43,-.09), b.p(.43,-.09),t);
        const top=mix(a.p(.43,.67*a.rail), b.p(.43,.67*b.rail),t);
        for (const [dx,dz] of [[.047,0],[0,.047]]) {
          const edge = ([x,y,z]: P, s: number): P => [x+s*dx,y,z+s*dz];
          quad(post,edge(base,-1),edge(top,-1),edge(top,1),edge(base,1));
        }
      }
    }
  }
  return [...faces].map(([layer,vertices])=>{
    const geometry = new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return {layer,geometry};
  });
}
