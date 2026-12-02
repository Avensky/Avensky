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

function soleEdges(faces: Face[], z: number) {
  const edges: Vector3[][] = [];
  const normal = new Vector3(0,0,1);
  for (const face of faces) {
    const section: Vector3[] = [];
    cut([face],normal,z,(a,b,t) => section.push(a.p.clone().lerp(b.p,t)));
    if (section.length>=2) edges.push(section);
  }
  const points = edges.flat();
  if (!points.length) return [];
  const sides = [-1,1].map(side => {
    const furthest = Math.max(...points.map(p => side*p.x));
    const lip = points.filter(p => side*p.x > furthest-.003);
    const top = Math.max(...lip.map(p => p.y));
    return [.0025,.006,.010].map(depth => {
      const y=top-depth;
      let outer=-Infinity;
      for (const [a,b] of edges) {
        if ((a.y-y)*(b.y-y)>0 || Math.abs(b.y-a.y)<1e-9) continue;
        outer=Math.max(outer, side*MathUtils.lerp(a.x,b.x,(y-a.y)/(b.y-a.y)));
      }
      return Number.isFinite(outer) ? new Vector3(side*(outer-.00015),y,z) : undefined;
    });
  });
  return sides[0].map((a,i) => [a,sides[1][i]]);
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
  const up = new Vector3(0,forward.z,-forward.y);
  const s = (p: Vector3) => forward.dot(p);
  const lo = Math.min(...points.map(row => s(row.p))), hi = Math.max(...points.map(row => s(row.p)));
  const hub = lo+(hi-lo)*.35;
  const origin = new Vector3(mid.x,0,0).addScaledVector(forward,hub);
  const cutPoint = new Vector3();
  const crownBox = new Box3();
  const arcSteps = 32, sideSteps = 48;
  const runs = [-1,1].map(side => {
    const end = Math.max(...points.filter(row => (row.p.x-mid.x)*side>0).map(row => s(row.p)));
    if (end-hub < .012) return;
    const sections: Vector3[] = [], heights: number[] = [], thicknesses: number[] = [];
    for (let i=0;i<=arcSteps+sideSteps;i++) {
      const angle = side*Math.min(i/arcSteps,1)*Math.PI/2;
      const normal = new Vector3(Math.cos(angle),0,0).addScaledVector(forward,Math.sin(angle));
      const station = i<arcSteps ? normal.dot(origin) : side*MathUtils.lerp(hub,end-.00001,(i-arcSteps)/sideSteps);
      const radial = new Vector3(Math.sin(angle),0,0).addScaledVector(forward,-Math.cos(angle));
      const section = new Box3();
      cut(faces,normal,station,(a,b,t) => {
        cutPoint.copy(a.p).lerp(b.p,t);
        if ((cutPoint.x-mid.x)*Math.sin(angle)-(s(cutPoint)-hub)*Math.cos(angle) < 0) return;
        section.expandByPoint(new Vector3(radial.dot(cutPoint),up.dot(cutPoint),normal.dot(cutPoint)));
        if (!i) crownBox.expandByPoint(cutPoint);
      });
      if (section.isEmpty()) return;
      const center = section.getCenter(new Vector3());
      sections.push(radial.clone().multiplyScalar(center.x).addScaledVector(up,center.y).addScaledVector(normal,center.z));
      thicknesses.push((section.max.x-section.min.x)/2);
      heights.push((section.max.y-section.min.y)/2);
    }
    return { side,end,sections,heights,thicknesses,targets: [] as Vector3[] };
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
    crown.z = rear-.0065;
  }
  const arcFraction = .38;
  const ray = new Ray();
  const flanks = [runs[0],runs[1]];
  const fractions = flanks[0].sections.map((_,i) => {
    const angle = Math.min(1,i/arcSteps)*Math.PI/2;
    const t = i<arcSteps ? arcFraction*(1-Math.cos(angle))
      : MathUtils.lerp(arcFraction,1,(i-arcSteps)/sideSteps);
    return { t, sin: Math.sin(angle) };
  });

  // Probe candidate stitch points on the actual sole. A single nominal z can
  // be under an overhanging ankle even when it is a good fit on another rig.
  let best = Infinity;
  for (const fraction of [.38,.34,.42,.30,.46,.26,.50,.22,.54]) {
    const z = MathUtils.lerp(base.min.z,base.max.z,fraction);
    for (const [depth,anchors] of soleEdges(sole,z).entries()) {
      const [a,b] = anchors;
      if (!a || !b || z<crown.z+.045) continue;
      const centerX = (a.x+b.x)/2;
      const paths: Vector3[][] = [];
      let score = depth*.008;
      for (const { side } of flanks) {
        const foot = side<0 ? a : b;
        const halfWidth = side*(foot.x-centerX);
        let radius = .84*halfWidth;
        const reach = mid.x*side<0 ? Math.min(.14,Math.abs(mid.x)) : .14;
        ray.direction.set(-side,0,0);
        const stations = fractions.map(({t,sin}) => {
          const weight = sin*(1-t)/(1-arcFraction);
          const x = MathUtils.lerp(crown.x,centerX,t)+sin*(foot.x-centerX)*(t-arcFraction)/(1-arcFraction);
          const center = crown.clone().lerp(foot,t).setX(x);
          const blend = MathUtils.smoothstep(1-t,0,.22);
          for (const dy of [-1,0,1]) {
            ray.origin.set(mid.x+side*reach,center.y+dy*(.001+blend*.005),center.z);
            const hit = skin.raycastFirst(ray,DoubleSide,0,reach+.012);
            if (!hit) continue;
            const outside = side*(hit.point.x-center.x)+.001+blend*.0048;
            if (weight>.001) radius = Math.max(radius,outside/weight);
            else if (outside>.0015) radius=Infinity;
          }
          return { center,weight };
        });
        if (radius>size.x*.70) break;
        score += radius+.018*Math.abs(fraction-.38);
        paths.push(stations.map(({center,weight}) => center.setX(center.x+side*radius*weight)));
      }
      if (paths.length===2 && score<best) {
        best=score;
        flanks.forEach((run,i) => { run.targets=paths[i]; });
      }
    }
  }
  // Never stretch leather arbitrarily far to compensate for an unusable rim.
  if (!Number.isFinite(best)) return;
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
    const center = run.sections[i].clone().lerp(run.sections[i+1],t);
    const delta = p.clone().sub(center);
    const angle = run.side*Math.min(1,(i+t)/arcSteps)*Math.PI/2;
    const radial = new Vector3(Math.sin(angle),0,0).addScaledVector(forward,-Math.cos(angle));
    const radialHalf = MathUtils.lerp(run.thicknesses[i],run.thicknesses[i+1],t);
    const upperHalf = MathUtils.lerp(run.heights[i],run.heights[i+1],t);
    const outer = new Vector3(Math.sin(angle),0,-Math.cos(angle));
    const along = run.targets[i+1].clone().sub(run.targets[i]).normalize();
    const across = along.clone().cross(outer).normalize();
    if (across.y<0) across.negate();
    const norm = along.clone().cross(across).normalize();
    if (norm.dot(outer)<0) norm.negate();
    const width = MathUtils.lerp(.0036,.0048,Math.abs(Math.sin(angle)));
    const target = run.targets[i].clone().lerp(run.targets[i+1],t)
      .addScaledVector(across,width*MathUtils.clamp(delta.dot(up)/Math.max(upperHalf,.002),-1,1))
      .addScaledVector(norm,.0011*MathUtils.clamp(delta.dot(radial)/Math.max(radialHalf,.001),-1,1));
    return target.sub(p);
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
