import { BufferGeometry, Float32BufferAttribute } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };

import northPlan from "../../../avenlab-server/src/world/palmNorth.json" with { type: "json" };

type P = [number, number, number];
type Layer = { layer: number; geometry: BufferGeometry };
type Profile = [number, number][];
const concrete = 7, steel = 8, shadow = 20;
const drop = 1.2;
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
  function edge(a: P, b: P, nx: number, nz: number, kind: "walk" | "divider" | "ramp") {
    const at = (u: number, h: number, t: number): P =>
      [a[0]+(b[0]-a[0])*t+nx*u, a[1]+(b[1]-a[1])*t+h, a[2]+(b[2]-a[2])*t+nz*u];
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

// Palm carries the south bicycle path on the same slab as the traffic
// lanes. The path's finish sits 3 cm above the concrete extension.
export function palmBridge(north: number, south: number): Layer[] {
  const brush = structure();
  const outer = south+3.8, center = (north+south)/2, span = outer-north;
  const mid = (north+outer)/2;
  const line = (x: number, z: number): P => [x, palmY(x)-Math.abs(z-center)*.015, z];
  const walk = (x: number, z: number): P => [x,palmY(x)-.17,z];
  const stops = [7015.635, ...plan.palm.map(p=>p[0]).filter(x=>x>7015.635 && x<7128), 7128];
  for (let i=1; i<stops.length; i++) {
    const a = stops[i-1], b = stops[i];
    const n0 = line(a,north), n1 = line(b,north);
    const s0 = walk(a,outer), s1 = walk(b,outer);
    brush.quad(concrete, walk(a,south), s0, s1, walk(b,south));
    brush.quad(concrete, lift(n0,-drop),lift(n1,-drop),lift(s1,-drop),lift(s0,-drop));
    brush.edge(n0,n1,0,-1,"walk");
    brush.edge(line(a,south),line(b,south),0,1,"divider");
    brush.edge(s0,s1,0,1,"walk");
  }
  // Sloping panels flank the outside shoulders. Only the median bent
  // uses free-standing columns between the two traffic directions.
  for (const x of [7015.635,7128]) {
    brush.block(concrete,x,1.3,mid,1.16,palmY(x)-2.61,span);
  }
  for (const [heel,toe] of [[7034,7041.5],[7112,7100.3]]) {
    slopePaving(brush,heel,toe,north,outer,2.12,palmY(heel)-1.36);
  }
  for (const x of [7035,7073,7107]) {
    const bearing = palmY(x)-2.15;
    brush.block(concrete,x,bearing,mid,1.85,.88,span-1.35);
    if (x===7073) {
      for (const z of [north+3.5,mid,outer-3.5]) brush.pier(x,z,1.35,bearing,.76,true);
    } else {
      brush.block(concrete,x,bearing-3.1,mid,1.55,3.2,span-1.5);
    }
  }
  return brush.layers();
}

function slopePaving(brush:ReturnType<typeof structure>, heel:number, toe:number,
  near:number, far:number, bottom:number, top:number) {
  const at=(s:number,z:number,bias=0):P=>[toe+(heel-toe)*s,bottom+(top-bottom)*s+bias,z];
  brush.quad(concrete,at(0,near),at(0,far),at(1,far),at(1,near));
  for(const z of [near,far]) brush.tri(shadow,at(0,z),at(1,z),[heel,bottom,z]);
  for(let i=1;i<24;i++) {
    const s=i/24;
    brush.quad(shadow,at(s,near,.011),at(s,far,.011),at(s+.003,far,.011),at(s+.003,near,.011));
  }
  for(let z=near+.8;z<far;z+=.8)
    brush.quad(shadow,at(0,z,.012),at(1,z,.012),at(1,z+.016,.012),at(0,z+.016,.012));
}

// The northbound flyover's terminal spans continue the indexed deck.
// Stop the rails at the earthwork before the second ramp joins it.
export function northBridge() {
  const brush=structure();
  const {upper,piers}=northPlan;
  const edge=([z,l,r,y,h]:number[],d:number):P=>d<0?[l,y,z]:[r,h,z];
  for(let i=1;i<upper.length;i++) {
    const a=upper[i-1], b=upper[i];
    if(a[0]<14460) continue;
    const l=edge(a,-1), r=edge(a,1), u=edge(b,-1), v=edge(b,1);
    brush.quad(shadow,lift(l,-drop),lift(r,-drop),lift(v,-drop),lift(u,-drop));
    brush.edge(l,u,-1,0,"ramp");
    brush.edge(r,v,1,0,"ramp");
  }
  for(const [x,z,r,h] of piers) {
    if(z<=upper[upper.length-1][0]) brush.pier(x,z,1.55,h+.03,r,z===14535);
  }
  // Follow the actual western shoulder in the long approach. A narrow
  // median barrier screens the column bases without narrowing a lane.
  for(let i=1;i<plan.north.length;i++) {
    const a=plan.north[i-1], b=plan.north[i];
    const wall=([z,x,y]:number[],u:number,h:number):P=>[x-8.95-u,y+h,z];
    const profile=[[0,-.36],[0,.19],[.19,.46],[.25,.92],[.53,.92],[.7,-.36]];
    for(let j=1;j<profile.length;j++) {
      const [u,y]=profile[j-1], [v,k]=profile[j];
      brush.quad(concrete,wall(a,u,y),wall(b,u,y),wall(b,v,k),wall(a,v,k));
    }
  }
  return brush.layers();
}

// These broad search windows locate the high connector only. Every surface
// vertex and outer edge comes from the admitted geometry at the current grade.
const guide = [[6935,22,14692],[6970,22,14689],[7003,22,14678],[7035,20,14659],
  [7071,16,14626],[7100,11,14576],[7110,10,14525]];
const fit = plan as typeof plan & { flyover?: number[][]; piers?: number[][] };

function tangent(x: number, y: number, z: number) {
  let closest = 100, direction: number[] | undefined;
  for (let i=1; i<guide.length; i++) {
    const [a,h,b] = guide[i-1], [u,k,v] = guide[i];
    const dx = u-a, dz = v-b, len = dx*dx+dz*dz;
    const t = Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/len));
    const distance = (x-a-t*dx)**2 + (z-b-t*dz)**2;
    if (distance >= closest || Math.abs(y-h-t*(k-h))>3.2) continue;
    closest = distance;
    direction = [dx/Math.sqrt(len),dz/Math.sqrt(len)];
  }
  return direction;
}

type Face = [P,P,P];
const key = (p: P) => p.map(v=>Math.round(v*1000)).join(",");
function level([a,b,c]: Face, x: number, z: number) {
  const dx=b[0]-a[0], dz=b[2]-a[2], ux=c[0]-a[0], uz=c[2]-a[2];
  const det=dx*uz-dz*ux;
  if (Math.abs(det)<1e-7) return;
  const u=((x-a[0])*uz-(z-a[2])*ux)/det, v=(dx*(z-a[2])-dz*(x-a[0]))/det;
  if (Math.min(u,v,1-u-v)>=-.0001) return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
}

// Rebuild on residency changes only. Single-use vertex indices stop at a
// sector boundary, so cancel the shared edges in world space across sectors.
export function flyoverStructure(sectors: readonly Layer[][], medianZ: number): Layer[] {
  const brush = structure();
  const faces: Face[] = [], boundary = new Map<string,Face>();
  const incoming = fit.flyover ?? [];
  const join = incoming.at(-1)?.[0] ?? 6935.635;
  let approachLoaded = false;
  for (const layers of sectors) for (const { geometry, layer } of layers) {
    if (layer !== 2) continue;
    const p = geometry.getAttribute("position"), index = geometry.getIndex();
    if (!index) {
      // The authored frontage is present alongside Palm and the two I-5
      // decks. Use its own profile so the adjacent lower slip stays clear.
      if (!incoming.length || approachLoaded) continue;
      const [x,y,z,w] = incoming[0];
      for (let i=0; i<p.count; i++) {
        if (Math.abs(p.getX(i)-x)<.01 && Math.abs(p.getY(i)-y)<.01 && Math.abs(p.getZ(i)-z)<=w+.01) {
          approachLoaded = true;
          break;
        }
      }
      continue;
    }
    const sphere = geometry.boundingSphere;
    if (sphere && (sphere.center.x+sphere.radius < join || sphere.center.x-sphere.radius > 7118 ||
        sphere.center.z+sphere.radius < 14525 || sphere.center.z-sphere.radius > 14698)) continue;
    const point = (i: number): P => [p.getX(i),p.getY(i),p.getZ(i)];
    for (let i=0; i<index.count; i+=3) {
      const l = index.getX(i), r = index.getX(i+1), s = index.getX(i+2);
      const x = (p.getX(l)+p.getX(r)+p.getX(s))/3;
      if (x < join-.001 || x > 7118) continue;
      const z = (p.getZ(l)+p.getZ(r)+p.getZ(s))/3;
      if (z < 14525 || z > 14698) continue;
      const y = (p.getY(l)+p.getY(r)+p.getY(s))/3;
      if (!tangent(x,y,z)) continue;
      const a = point(l), b = point(r), c = point(s);
      faces.push([a,b,c]);
      for (const [u,v,w] of [[a,b,c],[b,c,a],[c,a,b]]) {
        const first=key(u), second=key(v);
        const id=first<second ? first+"/"+second : second+"/"+first;
        if (!boundary.delete(id)) boundary.set(id,[u,v,w]);
      }
    }
  }

  for (const [a,b,c] of boundary.values()) {
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    if (length < .002) continue;
    const direction = tangent((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    // Close cropped ends below grade. Never run a barrier across a seam.
    if (!direction || Math.abs(dx*direction[0]+dz*direction[1]) < .72*length) {
      brush.quad(concrete,a,b,lift(b,-drop),lift(a,-drop));
      continue;
    }
    const side = (c[0]-a[0])*dz-(c[2]-a[2])*dx > 0 ? -1 : 1;
    brush.edge(a,b,side*dz/length,-side*dx/length,"ramp");
  }

  if (approachLoaded) for (let i=1; i<incoming.length; i++) {
    const edge = ([x,y,z,w]: number[], side: number): P => [x,y,z+side*w];
    const a=incoming[i-1], b=incoming[i];
    const n=edge(a,-1), s=edge(a,1), e=edge(b,-1), f=edge(b,1);
    faces.push([n,s,f],[n,f,e]);
    if(a[0]>=6820) brush.edge(n,e,0,-1,"ramp");
    if(a[0]>=6800) brush.edge(s,f,0,1,"ramp");
  }
  for (const [a,b,c] of faces) brush.tri(concrete,lift(a,-drop),lift(c,-drop),lift(b,-drop));

  // The wide median and the verge beyond the bicycle path take the two
  // main piers. Do not leave a support behind when its deck has streamed out.
  const crossings = fit.piers ?? [[7035.34,medianZ,1.18],[7002.65,14678.5,1.08]];
  const west = incoming.findIndex(([x])=>x>=6900);
  const supports = [...crossings, [6969,14689,.95],...northPlan.piers.filter(([,z])=>z>=14576)];
  if (approachLoaded && west>0) {
    const [a,,z]=incoming[west-1], [b,,v]=incoming[west];
    supports.push([6900,z+(v-z)*(6900-a)/(b-a),.98]);
  }
  for (const [x,z,r] of supports) {
    for (const face of faces) {
      const h = level(face,x,z);
      if (h === undefined) continue;
      const base = Math.abs(z-medianZ)<1 ? palmY(x)-.09 : 1.2;
      if (h-drop-base>2) brush.pier(x,z,base,h-drop+.035,r);
      break;
    }
  }
  return brush.layers();
}
