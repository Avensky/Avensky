import { Box3, Matrix4, Mesh, Ray, Vector3, type Object3D } from "three";

// Cast from each moving vertex along its proposed travel. Index the rays in
// the two transverse axes to avoid a full scene raycast for every vertex.
export function trimTravel(root: Object3D, target: Mesh, siblings: Set<Mesh>,
    axis: "y"|"z", direction: number, travel: Float32Array) {
  const pos = target.geometry.attributes.position;
  const transverse = axis === "y" ? "z" : "y";
  const cells = new Map<number,number[]>();
  const box = new Box3(), point = new Vector3();
  const cell = (x:number) => Math.floor(x*32);
  const key = (u:number,v:number) => u*4096+v;
  for (let i=0; i<travel.length; i++) {
    if (!travel[i]) continue;
    point.fromBufferAttribute(pos,i);
    const index=key(cell(point.x),cell(point[transverse]));
    const bin=cells.get(index);
    if (bin) bin.push(i);
    else cells.set(index,[i]);
    box.expandByPoint(point);
    point[axis]+=direction*travel[i];
    box.expandByPoint(point);
  }
  if (box.isEmpty()) return;
  box.expandByScalar(.002);
  const inverse = target.matrixWorld.clone().invert();
  const transform = new Matrix4(), bounds = new Box3();
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3();
  const ray=new Ray();
  ray.direction.set(0,0,0)[axis]=direction;
  root.traverse(node=>{
    if (!(node instanceof Mesh) || siblings.has(node) || !node.visible) return;
    const geometry=node.geometry, vertices=geometry.attributes.position, idx=geometry.index;
    if (!vertices) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    transform.multiplyMatrices(inverse,node.matrixWorld);
    if (!bounds.copy(geometry.boundingBox!).applyMatrix4(transform).intersectsBox(box)) return;
    const load=(v:Vector3,i:number)=>v.fromBufferAttribute(vertices,idx ? idx.getX(i) : i).applyMatrix4(transform);
    const n=idx?.count ?? vertices.count;
    for (let i=0;i<n;i+=3) {
      load(a,i); load(b,i+1); load(c,i+2);
      bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      if (!bounds.intersectsBox(box)) continue;
      bounds.intersect(box);
      for (let x=cell(bounds.min.x);x<=cell(bounds.max.x);x++) {
        for (let t=cell(bounds.min[transverse]);t<=cell(bounds.max[transverse]);t++) {
          const bin=cells.get(key(x,t));
          if (!bin) continue;
          for (const j of bin) {
            if (!travel[j]) continue;
            ray.origin.fromBufferAttribute(pos,j);
            if (!ray.intersectTriangle(a,b,c,false,hit)) continue;
            const gap=(hit[axis]-ray.origin[axis])*direction;
            if (gap<travel[j]+.001) travel[j]=Math.max(0,gap-.001);
          }
        }
      }
    }
  });
}
