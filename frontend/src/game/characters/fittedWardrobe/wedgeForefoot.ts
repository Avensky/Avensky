import { Box3, BufferGeometry, DoubleSide, MathUtils, Ray, SkinnedMesh, Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";

type Point = { mesh: SkinnedMesh; vertex: number; p: Vector3 };
type Chart = { bounds: Box3; points: Point[] };
type Gap = { x: number; z: number; radius: number };

export function fitWedgeForefoot(bounds: Box3, charts: Chart[], gap: Gap, skin: MeshBVH, edited: Map<SkinnedMesh, BufferGeometry>) {
  const size = bounds.getSize(new Vector3()), side = Math.sign(gap.x);
  const medial = side > 0 ? bounds.min.x : bounds.max.x;
  const keeper = charts.filter(chart => {
    const c = chart.bounds.getCenter(new Vector3()), d = chart.bounds.getSize(new Vector3());
    const lateral = (c.x-medial)*side/size.x;
    return d.x < size.x*.25 && d.z < size.z*.13 && lateral > .28 && lateral < .70;
  }).sort((a,b) => Math.abs(a.bounds.getCenter(new Vector3()).x-bounds.getCenter(new Vector3()).x)
    - Math.abs(b.bounds.getCenter(new Vector3()).x-bounds.getCenter(new Vector3()).x))[0];
  const origin = keeper?.bounds.getCenter(new Vector3());
  const ray = new Ray(new Vector3(),new Vector3(0,-1,0));
  const grid = .003, lifts = new Map<string,number>();
  const points = charts.flatMap(chart => chart.points);
  const routed = points.map(({ p }) => {
    const q = p.clone();
    if (origin) {
      const w = (1-MathUtils.smoothstep(Math.abs(p.x-origin.x),size.x*.09,size.x*.48)) *
        MathUtils.smoothstep(p.z,origin.z-size.z*.36,origin.z-size.z*.055);
      q.x += (gap.x-origin.x)*w;
      // Draw the two front branches toward the keeper while retaining their
      // separation away from the parting and their fixed tabs on the sole.
      q.z += (gap.z-origin.z-.81*Math.max(0,p.z-origin.z-size.z*.018))*w;
    }
    return q;
  });
  function cells(q: Vector3) {
    const x = Math.floor(q.x/grid), z = Math.floor(q.z/grid);
    return [x+"/"+z,(x+1)+"/"+z,x+"/"+(z+1),(x+1)+"/"+(z+1)];
  }
  for (const q of routed) {
    if (q.z < bounds.min.z+size.z*.61) continue;
    let top = -Infinity;
    // A strip over the web needs support from both neighboring toes. Sample
    // its width as well as its center so the lowest leather surface clears.
    for (const [dx,dz] of [[0,0],[-.002,0],[.002,0],[0,-.002],[0,.002]]) {
      ray.origin.set(q.x+dx,bounds.max.y+.15,q.z+dz);
      const hit = skin.raycastFirst(ray,DoubleSide,0,size.y+.24);
      if (hit) top = Math.max(top,hit.point.y);
    }
    const lift = top+.0038-q.y;
    if (lift <= 0) continue;
    for (const cell of cells(q)) lifts.set(cell,Math.max(lifts.get(cell) ?? 0,lift));
  }
  points.forEach(({ mesh,vertex,p }, i) => {
    const q = routed[i], field = cells(q).map(cell => lifts.get(cell) ?? 0);
    const fx = q.x/grid-Math.floor(q.x/grid), fz = q.z/grid-Math.floor(q.z/grid);
    q.y += MathUtils.lerp(MathUtils.lerp(field[0],field[1],fx),MathUtils.lerp(field[2],field[3],fx),fz);
    if (q.distanceToSquared(p) < 1e-12) return;
    let target = edited.get(mesh);
    if (!target) { target = mesh.geometry.clone(); edited.set(mesh,target); }
    target.getAttribute("position").setXYZ(vertex,q.x,q.y,q.z);
  });
}
