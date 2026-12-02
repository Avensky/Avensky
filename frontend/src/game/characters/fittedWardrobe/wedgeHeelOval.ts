import { Box3, DoubleSide, MathUtils, Ray, Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";

type Point = { p: Vector3 };
const steps = 96, extent = Math.PI * .60;

// Compare like cross sections of the main leather strip. The overlapping tail
// and its hardware receive the same displacement as the underlying leather.
export function heelOval(main: Point[][], skin: MeshBVH) {
  const bounds = new Box3();
  for (const face of main) for (const { p } of face) bounds.expandByPoint(p);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new Vector3());
  center.z = MathUtils.lerp(bounds.min.z, bounds.max.z, .40);
  const sections = Array.from({ length: steps+1 }, (_, i) => {
    const theta = (2*i/steps-1)*extent, dx = Math.sin(theta), dz = -Math.cos(theta);
    let near = Infinity, far = -Infinity, low = Infinity, high = -Infinity;
    for (const face of main) for (let e = 0; e < 3; e++) {
      const a = face[e].p, b = face[(e+1)%3].p;
      const edge = (a.x-center.x)*dz - (a.z-center.z)*dx, end = (b.x-center.x)*dz - (b.z-center.z)*dx;
      if (edge*end > 0 || Math.abs(edge-end) < 1e-10) continue;
      const t = edge/(edge-end);
      const r = (MathUtils.lerp(a.x,b.x,t)-center.x)*dx + (MathUtils.lerp(a.z,b.z,t)-center.z)*dz;
      if (r <= 0) continue;
      const y = MathUtils.lerp(a.y,b.y,t);
      near = Math.min(near,r); far = Math.max(far,r); low = Math.min(low,y); high = Math.max(high,y);
    }
    return { dx, dz, r: far, y: (low+high)/2, halfHeight: (high-low)/2, thickness: far-near };
  });
  const middle = steps/2;
  if (!Number.isFinite(sections[middle].r)) return;
  // An open side can end short of the opposite buckle. Extend its last
  // measured section through the blend into that side's original attachment.
  for (const direction of [-1,1]) for (let j = 1; j <= middle; j++) {
    const i = middle+j*direction, section = sections[i], previous = sections[i-direction];
    if (!Number.isFinite(section.r)) {
      section.r = previous.r; section.y = previous.y;
      section.halfHeight = previous.halfHeight; section.thickness = previous.thickness;
    }
  }
  const back = sections[steps/2];
  const sideIndex = Math.round(steps * (.5 - Math.PI / (4*extent)));
  const ends = [sections[sideIndex],sections[steps-sideIndex]];
  const sideY = (ends[0].y+ends[1].y)/2;
  let rx = (ends[0].r+ends[1].r)/2, rz = back.r;
  if (rx < .008 || rz < .008) return;
  const radial = (dx: number, dz: number) => 1/Math.hypot(dx/rx,dz/rz);
  const height = (dz: number) => MathUtils.lerp(sideY,back.y, Math.max(0,-dz));
  const ray = new Ray(), direction = new Vector3();
  for (const [dx,dz] of [[-1,0],[1,0],[0,-1]]) {
    const reach = Math.min(.145, center.x*dx < 0 ? Math.abs(center.x/dx) : .145);
    for (const dy of [-.006,0,.006]) {
      ray.origin.set(center.x+reach*dx,height(dz)+dy,center.z+reach*dz);
      ray.direction.set(-dx,0,-dz);
      const hit = skin.raycastFirst(ray,DoubleSide,0,reach);
      if (hit && dz) rz = Math.max(rz,reach-hit.distance+.007);
      if (hit && dx) rx = Math.max(rx,reach-hit.distance+.007);
    }
  }
  let scale = 1;
  for (const s of sections) {
    if (s.dz > .12) continue;
    direction.set(s.dx,0,s.dz);
    const reach = Math.min(.145, center.x * s.dx < 0 ? Math.abs(center.x/s.dx) : .145);
    for (const dy of [-s.halfHeight-.004,0,s.halfHeight+.004]) {
      ray.origin.set(center.x,height(s.dz)+dy,center.z).addScaledVector(direction,reach);
      ray.direction.copy(direction).negate();
      const hit = skin.raycastFirst(ray,DoubleSide,0,reach);
      if (hit) scale = Math.max(scale,(reach-hit.distance+s.thickness+.006)/radial(s.dx,s.dz));
    }
  }
  return (p: Vector3, previous: Vector3) => {
    const x = p.x-center.x, z = p.z-center.z, angle = Math.atan2(x,-z);
    if (Math.abs(angle) >= extent) return previous;
    const f = (angle/extent+1)*steps/2, i = Math.min(steps-1,Math.floor(f)), t = f-i;
    const dx = Math.sin(angle), dz = -Math.cos(angle);
    const dr = scale*radial(dx,dz) - MathUtils.lerp(sections[i].r,sections[i+1].r,t);
    const dy = height(dz) - MathUtils.lerp(sections[i].y,sections[i+1].y,t);
    return previous.lerp(new Vector3(dx*dr,dy,dz*dr),1-MathUtils.smoothstep(Math.abs(angle),Math.PI*.43,extent));
  };
}
