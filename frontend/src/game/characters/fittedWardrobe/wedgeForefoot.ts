import { Box3, BufferGeometry, DoubleSide, MathUtils, Ray, SkinnedMesh, Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";

type Point = { mesh: SkinnedMesh; vertex: number; p: Vector3; bind?: Vector3 };
type Chart = { points: Point[] };
type Ease = { lift: number; slide: number };

// Keep the T, its triangular window and the parallel toe bands in their
// authored positions. Only ease leather which actually touches the foot.
export function fitWedgeForefoot(bounds: Box3, charts: Chart[], skin: MeshBVH, edited: Map<SkinnedMesh, BufferGeometry>) {
  const size = bounds.getSize(new Vector3()), mid = bounds.getCenter(new Vector3());
  const ray = new Ray(), grid = .004, margin = .0026;
  const field = new Map<string,Ease>();
  const points = charts.flatMap(chart => chart.points);
  const cell = (x: number,z: number) => x+"/"+z;
  for (const row of points) {
    const p = row.bind ?? row.p;
    if (p.z < bounds.min.z+size.z*.60) continue;
    const lateral = Math.sign(p.x-mid.x) || 1;
    ray.origin.copy(p);
    ray.direction.set(lateral,.017,.031).normalize();
    const exit = skin.raycastFirst(ray,DoubleSide,0,.14);
    const inside = exit?.face && exit.face.normal.dot(ray.direction)>0;
    if (!inside && !skin.closestPointToPoint(p,undefined,0,margin+.0008)) continue;

    ray.origin.set(p.x,bounds.max.y+.12,p.z);
    ray.direction.set(0,-1,0);
    const roof = skin.raycastFirst(ray,DoubleSide,0,size.y+.20);
    let lift = roof ? Math.max(0,roof.point.y+margin-p.y) : 0, slide = 0;
    // Side tabs descend beside the foot. Raising them all the way to the top
    // of the toes tears the edge away from the sole and bunches the straps.
    if (Math.abs(p.x-mid.x)>size.x*.28) {
      ray.origin.set(mid.x+lateral*(size.x*.5+.025),p.y,p.z);
      ray.direction.set(-lateral,0,0);
      const edge = skin.raycastFirst(ray,DoubleSide,0,size.x*.65+.025);
      const outward = edge ? Math.max(0,(edge.point.x-p.x)*lateral+margin) : 0;
      if (!roof || outward < lift) { slide=outward; lift=0; }
    }
    if (!lift && !slide) continue;
    const x = Math.floor(p.x/grid), z = Math.floor(p.z/grid);
    for (let dx=-2;dx<=3;dx++) for (let dz=-2;dz<=3;dz++) {
      const key=cell(x+dx,z+dz), current=field.get(key) ?? { lift:0,slide:0 };
      const distance=Math.hypot((x+dx)*grid-p.x,(z+dz)*grid-p.z);
      const blend=1-MathUtils.smoothstep(distance,grid*1.42,grid*3.5);
      current.lift=Math.max(current.lift,lift*blend);
      current.slide=Math.max(current.slide,slide*blend);
      field.set(key,current);
    }
  }
  for (const row of points) {
    const { mesh,vertex } = row, p = row.bind ?? row.p;
    const x=Math.floor(p.x/grid), z=Math.floor(p.z/grid);
    const fx=p.x/grid-x, fz=p.z/grid-z;
    const values = [field.get(cell(x,z)),field.get(cell(x+1,z)),field.get(cell(x,z+1)),field.get(cell(x+1,z+1))];
    const offset = (key: keyof Ease) => MathUtils.lerp(
      MathUtils.lerp(values[0]?.[key] ?? 0,values[1]?.[key] ?? 0,fx),
      MathUtils.lerp(values[2]?.[key] ?? 0,values[3]?.[key] ?? 0,fx),fz);
    const lift=offset("lift"), slide=offset("slide")*Math.sign(p.x-mid.x) *
      MathUtils.smoothstep(Math.abs(p.x-mid.x)/size.x,.23,.28);
    if (lift+Math.abs(slide)<.00001) continue;
    let target=edited.get(mesh);
    if (!target) { target=mesh.geometry.clone(); edited.set(mesh,target); }
    const position=target.getAttribute("position");
    position.setXYZ(vertex,position.getX(vertex)+slide,position.getY(vertex)+lift,position.getZ(vertex));
  }
}
