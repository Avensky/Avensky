import { Matrix4, Mesh, Raycaster, Vector3 } from "three";

function spanGeometry(lines, index) {
  const span = new Matrix4();
  lines.getMatrixAt(index, span);
  const start = new Vector3(0,-.5,0).applyMatrix4(span);
  const end = new Vector3(0,.5,0).applyMatrix4(span);
  const length = end.distanceTo(start);
  const direction = end.clone().sub(start).normalize();
  return {start,end,length,direction};
}

// Trace back along the displayed first span, including its actual sag.
// Use only the selected truck's triangles, never a nearby vehicle or cone.
export function patrolContact(trucks, index, lines, first = 0) {
  if (index < 0 || index >= trucks.count || first < 0 || first >= lines.count) return null;
  const truck = new Mesh(trucks.geometry, trucks.material);
  trucks.getMatrixAt(index, truck.matrixWorld);
  const {start,end,length,direction} = spanGeometry(lines,first);
  // A cable starting outside and running through the cab also hits on
  // the reverse ray. Reject such entries before accepting an exit.
  const forward = new Raycaster(start, direction, 0, length);
  if (forward.intersectObject(truck,false).length) return null;
  const ray = new Raycaster(end, direction.negate(), 0, length);
  const [hit] = ray.intersectObject(truck,false);
  return hit ? length-hit.distance : null;
}

// Check for a second intersection after the initial exit. Test individual
// spans so slack and clamping to the road are included in the path.
export function patrolReentry(trucks, index, lines, first = 0) {
  if (index < 0 || index >= trucks.count || first < 0 || first+12 > lines.count)
    throw Error("Missing patrol or incomplete cable");
  const truck = new Mesh(trucks.geometry, trucks.material);
  trucks.getMatrixAt(index, truck.matrixWorld);
  for (let i=1; i<12; i++) {
    const {start,length,direction} = spanGeometry(lines,first+i);
    const ray = new Raycaster(start, direction, 0, length);
    const [hit] = ray.intersectObject(truck,false);
    if (hit) return {span:i, point:hit.point.toArray()};
  }
  return null;
}
