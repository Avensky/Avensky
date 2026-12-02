import { Box3, DoubleSide, MathUtils, Quaternion, Ray, Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";

type Point = { p: Vector3 };
type Face = Point[];

// Intersect the actual triangles, including long edges and duplicated UV seams.
function cut(faces: Face[], axis: Vector3, station: number, visit: (a: Point, b: Point, t: number) => void) {
  for (const face of faces) for (let i = 0; i < 3; i++) {
    const a = face[i], b = face[(i+1)%3];
    const u = a.p.dot(axis)-station, v = b.p.dot(axis)-station;
    if (u*v <= 0 && Math.abs(u-v) > 1e-9) visit(a,b,u/(u-v));
  }
}

function soleEdge(faces: Face[], z: number, side: number) {
  const points: Vector3[] = [];
  cut(faces,new Vector3(0,0,1),z,(a,b,t) => points.push(a.p.clone().lerp(b.p,t)));
  if (!points.length) return;
  const furthest = Math.max(...points.map(p => side*p.x));
  const lip = points.filter(p => side*p.x > furthest-.003);
  return new Vector3(side*(furthest-.001), Math.max(...lip.map(p => p.y))-.0015, z);
}

// The slingback is a strip cut from leather. Fit its centerline in oblique
// sections so both edges and both layers of the buckle travel together.
export function straightSideRuns(points: Point[], faces: Face[], sole: Face[], skin: MeshBVH) {
  const box = new Box3().setFromPoints(points.map(row => row.p));
  const size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3());
  if (!sole.length || size.y < size.x*.28) return;
  const base = new Box3();
  for (const face of sole) for (const row of face) base.expandByPoint(row.p);
  const forward = new Vector3(0,-size.y*.82,size.z).normalize();
  const s = (p: Vector3) => forward.dot(p);
  const lo = Math.min(...points.map(row => s(row.p))), hi = Math.max(...points.map(row => s(row.p)));
  const hub = lo+(hi-lo)*.35;
  const soleZ = MathUtils.lerp(base.min.z,base.max.z,.38);
  const origin = new Vector3(mid.x,0,0).addScaledVector(forward,hub);
  const cutPoint = new Vector3();
  const crownBox = new Box3();
  const arcSteps = 32, sideSteps = 48;
  const runs = [-1,1].map(side => {
    const foot = soleEdge(sole,soleZ,side);
    if (!foot) return;
    const end = Math.max(...points.filter(row => (row.p.x-mid.x)*side>0).map(row => s(row.p)));
    if (end-hub < .012) return;
    const sections: Vector3[] = [];
    for (let i=0;i<=arcSteps+sideSteps;i++) {
      const angle = side*Math.min(i/arcSteps,1)*Math.PI/2;
      const normal = new Vector3(Math.cos(angle),0,0).addScaledVector(forward,Math.sin(angle));
      const station = i<arcSteps ? normal.dot(origin) : side*MathUtils.lerp(hub,end-.00001,(i-arcSteps)/sideSteps);
      const section = new Box3();
      cut(faces,normal,station,(a,b,t) => {
        cutPoint.copy(a.p).lerp(b.p,t);
        if ((cutPoint.x-mid.x)*Math.sin(angle)-(s(cutPoint)-hub)*Math.cos(angle) < 0) return;
        section.expandByPoint(cutPoint);
        if (!i) crownBox.expandByPoint(cutPoint);
      });
      if (section.isEmpty()) return;
      sections.push(section.getCenter(new Vector3()));
    }
    return { side,foot,end,sections,targets: [] as Vector3[] };
  });
  if (!runs[0] || !runs[1] || crownBox.isEmpty()) return;
  const crown = crownBox.getCenter(new Vector3());
  crown.y = Math.max(crown.y,box.min.y+.76*size.x);
  const backRay = new Ray(new Vector3(), new Vector3(0,0,1));
  const backHits: Vector3[] = [];
  for (let j=-12;j<=12;j++) for (const dy of [-.006,0,.006]) {
    backRay.origin.set(mid.x + size.x*j/32,crown.y+dy,base.min.z-.16);
    const hit = skin.raycastFirst(backRay,DoubleSide,0,.30);
    if (hit) backHits.push(hit.point);
  }
  if (backHits.length) {
    const rear = Math.min(...backHits.map(p => p.z));
    const apex = backHits.filter(p => p.z <= rear+.001);
    crown.x = apex.reduce((sum,p) => sum+p.x,0)/apex.length;
    crown.z = rear-.008;
  }
  const footMid = runs[0].foot.clone().lerp(runs[1].foot,.5);
  const arcFraction = .38;
  const ray = new Ray();
  // In side elevation the entire strip lies along the diagonal from sole to
  // crown. In plan it has two straight legs tangent to the rounded rear.
  const flanks = [runs[0],runs[1]];
  for (const run of flanks) {
    const { side,foot } = run;
    let radius = Math.abs(foot.x-footMid.x)*.88;
    const stations = run.sections.map((_,i) => {
      const angle = Math.min(1,i/arcSteps)*Math.PI/2;
      const t = i<arcSteps ? arcFraction*(1-Math.cos(angle))
        : MathUtils.lerp(arcFraction,1,(i-arcSteps)/sideSteps);
      const lateralWeight = Math.sin(angle)*(1-t)/(1-arcFraction);
      const x = MathUtils.lerp(crown.x,footMid.x,t)
        + Math.sin(angle)*(foot.x-footMid.x)*(t-arcFraction)/(1-arcFraction);
      return { center: crown.clone().lerp(foot,t).setX(x), lateralWeight };
    });
    const reach = mid.x*side<0 ? Math.min(.14,Math.abs(mid.x)) : .14;
    ray.direction.set(-side,0,0);
    for (const { center,lateralWeight } of stations.slice(1,-1)) {
      for (const dy of [-.006,0,.006]) {
        ray.origin.set(mid.x+side*reach,center.y+dy,center.z);
        const hit = skin.raycastFirst(ray,DoubleSide,0,reach+.015);
        if (hit) radius = Math.max(radius,(side*(hit.point.x-center.x)+.0055)/lateralWeight);
      }
    }
    run.targets = stations.map(({center,lateralWeight}) =>
      center.setX(center.x+side*radius*lateralWeight));
  }
  function sectionAt(p: Vector3) {
    const run = flanks[p.x<mid.x ? 0 : 1];
    const station = s(p);
    const f = station < hub ? Math.atan2(Math.abs(p.x-mid.x),hub-station)*2/Math.PI*arcSteps
      : arcSteps+sideSteps*MathUtils.clamp((station-hub)/(run.end-hub),0,1);
    const i = Math.min(run.sections.length-2,Math.floor(f));
    return { run,i,t:f-i };
  }
  function displacement(p: Vector3) {
    const { run,i,t } = sectionAt(p);
    return run.targets[i].clone().lerp(run.targets[i+1],t)
      .sub(run.sections[i].clone().lerp(run.sections[i+1],t));
  }
  function buckle(center: Vector3) {
    const { run,i } = sectionAt(center);
    const lower = Math.max(0,i-2), upper = Math.min(run.sections.length-1,i+2);
    const tangent = run.sections[upper].clone().sub(run.sections[lower]).normalize();
    const fitted = run.targets[upper].clone().sub(run.targets[lower]).normalize();
    const rotation = new Quaternion().setFromUnitVectors(tangent,fitted);
    const target = center.clone().add(displacement(center));
    return (p: Vector3) => p.clone().sub(center).applyQuaternion(rotation).add(target).sub(p);
  }
  return { displacement,buckle };
}
