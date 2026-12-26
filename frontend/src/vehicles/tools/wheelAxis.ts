import { fitChargerFront, fitTimecarHub } from "./factoryWheelFit.ts";
import { Box3, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from "three";

// Store the outward normal at assembly time. World position and rotation change
// when the vehicle steers, flips, or is moved before a rim is installed.
const outwardAxes = new WeakMap<Object3D, Vector3>();

export function registerWheelHub(hub: Object3D, axle = new Vector3(1, 0, 0)) {
  outwardAxes.set(hub, axle.clone().multiplyScalar(hub.position.x < 0 ? -1 : 1));
}

// These exports bake camber into the vertices under otherwise neutral sockets.
// Use the same positive-X convention on both sides for signed wheel speed.
export function prepareSocketAxis(hub: Object3D, model: string, corner: string) {
  if (model === "charger70" && corner.toLowerCase().startsWith("f")) fitChargerFront(hub);
  if (model === "timecar") fitTimecarHub(hub, corner);
  const left = corner.toLowerCase().endsWith("l");
  const degrees = model === "skyline34" ? 2 : model === "timecar" ? .5 :
    model === "charger70" ? (corner.toLowerCase().startsWith("f") ? 1 : -1) : 0;
  const angle = (left ? -degrees : degrees) * Math.PI / 180;
  const axle = new Vector3(Math.cos(angle), Math.sin(angle), 0);
  registerWheelHub(hub, axle);
  if (model === "skyline34") {
    // A small piece of the front caliper was exported under SPIN_*_GEO.
    const fixed: Mesh[] = [];
    hub.traverse(child => {
      if (child instanceof Mesh && !child.children.length && child.material.name === "cal_m"
          && child.parent?.name.startsWith("SPIN_")) fixed.push(child);
    });
    for (const piece of fixed) hub.attach(piece);
  }
  return axle;
}

/** A replacement's local +Z points out of the wheel. Measure the stock rim
 * in the axle frame so offset origins, mirrored parents, and existing spin
 * cannot move the replacement off center. Run only on a style change. */
export function fitRimToHub(mesh: Mesh, wheel: Mesh) {
  const local = new Matrix4();
  let hub: Object3D | null = mesh;
  while (hub && !outwardAxes.has(hub)) {
    local.premultiply(hub.matrix);
    hub = hub.parent;
  }
  if (!hub) return false;
  const align = new Quaternion().setFromUnitVectors(outwardAxes.get(hub)!, new Vector3(0, 0, 1));
  local.premultiply(new Matrix4().makeRotationFromQuaternion(align));
  const points = mesh.geometry.getAttribute("position"), index = mesh.geometry.index;
  const point = new Vector3(), bounds = new Box3();
  let radiusSq = 0;
  const count = index?.count ?? points.count;
  for (let i = 0; i < count; i++) {
    point.fromBufferAttribute(points, index ? index.getX(i) : i).applyMatrix4(local);
    bounds.expandByPoint(point);
    radiusSq = Math.max(radiusSq, point.x * point.x + point.y * point.y);
  }
  const radius = Math.sqrt(radiusSq), depth = bounds.max.z - bounds.min.z;
  if (!(radius > 0 && depth > 0)) return false;
  wheel.matrixAutoUpdate = false;
  wheel.matrix.makeTranslation(0, 0, bounds.max.z)
    .scale(new Vector3(radius, radius, depth)).premultiply(local.invert());
  wheel.matrix.decompose(wheel.position, wheel.quaternion, wheel.scale);
  return true;
}
