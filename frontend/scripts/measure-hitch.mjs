import assert from "node:assert/strict";
import { Ray, Triangle, Vector3 } from "three";

// Compare the actual terminal point with the nearest triangle and with
// the first surface met by a straight cable approaching along the Z axis.
export function measureHitch(chassis, endpoint) {
  chassis.updateWorldMatrix(true,true);
  const p = new Vector3(...endpoint);
  const outward = new Vector3(0,0,Math.sign(p.z));
  const ray = new Ray(p.clone().addScaledVector(outward,10),outward.clone().negate());
  const triangle = new Triangle(), q = new Vector3();
  let nearestM=Infinity, outerM=-Infinity;
  chassis.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const {index,attributes:{position}} = mesh.geometry;
    const vertex = (v,i) => v.fromBufferAttribute(position,index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i=0; i<(index ?? position).count; i+=3) {
      vertex(triangle.a,i);
      vertex(triangle.b,i+1);
      vertex(triangle.c,i+2);
      triangle.closestPointToPoint(p,q);
      nearestM=Math.min(nearestM,p.distanceTo(q));
      if (ray.intersectTriangle(triangle.a,triangle.b,triangle.c,false,q))
        outerM=Math.max(outerM,q.sub(p).dot(outward));
    }
  });
  assert.ok(Number.isFinite(nearestM) && Number.isFinite(outerM), "Missing chassis geometry along cable");
  return {endpoint,nearestM,outwardShellDeltaM:outerM};
}
