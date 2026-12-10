import { Matrix4, Mesh, Raycaster, Vector3 } from "three";

// Trace back along the displayed first span, including its actual sag.
// Use only the selected truck's triangles, never a nearby vehicle or cone.
export function patrolContact(trucks, index, lines, first = 0) {
  if (index < 0 || index >= trucks.count || first < 0 || first >= lines.count) return null;
  const truck = new Mesh(trucks.geometry, trucks.material);
  trucks.getMatrixAt(index, truck.matrixWorld);
  const span = new Matrix4();
  lines.getMatrixAt(first, span);
  const start = new Vector3(0,-.5,0).applyMatrix4(span);
  const end = new Vector3(0,.5,0).applyMatrix4(span);
  const length = end.distanceTo(start);
  const direction = end.clone().sub(start).normalize();
  // A cable starting outside and running through the cab also hits on
  // the reverse ray. Reject such entries before accepting an exit.
  const forward = new Raycaster(start, direction, 0, length);
  if (forward.intersectObject(truck,false).length) return null;
  const ray = new Raycaster(end, direction.negate(), 0, length);
  const [hit] = ray.intersectObject(truck,false);
  return hit ? length-hit.distance : null;
}
