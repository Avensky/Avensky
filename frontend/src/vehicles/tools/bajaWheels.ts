import { Group, MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { registerWheelHub } from "./wheelAxis.ts";

const suspension = new WeakMap<Group, (centerY: number) => void>();
const up = new Vector3(0, 1, 0), forward = new Vector3(0, 0, 1);

export function updateBajaSuspension(pivot: Group, centerY: number) {
  if (Number.isFinite(centerY)) suspension.get(pivot)?.(centerY);
}

// The truck's links run along local +Y. Read the anchors from the rest pose
// once, then drive them only from the corresponding simulated wheel height.
function bindSuspension(pivot: Group, parts: Object3D, tag: string) {
  const names = ["Lower0", "Lower1", "Upper0", "Upper1", "Knuckle", "Halfshaft",
    "Rod", "Coil", "Foot", "Bypass", "Hat"];
  const nodes = names.map(name => parts.getObjectByName(tag + name));
  if (!nodes.every((node): node is Object3D => !!node)) return;
  const [lower, , , , upright, shaft, rod, coil, foot, bypass, hat] = nodes;
  const arms = nodes.slice(0, 4).map(node => ({ node, rest: node.quaternion.clone() }));
  const hub = pivot.position.clone(), joint = upright.position.clone();
  const reach = joint.x - lower.position.x;
  if (Math.abs(reach) < .28) return;
  const lowerMount = rod.position.clone().sub(lower.position);
  const upperMount = up.clone().applyQuaternion(rod.quaternion).multiplyScalar(rod.scale.y).add(rod.position);
  const shaftVector = up.clone().applyQuaternion(shaft.quaternion).multiplyScalar(shaft.scale.y);
  const gap = rod.scale.y - coil.scale.y;
  const sleeves = [coil, foot, bypass, hat].map(node => {
    const fixed = node === bypass || node === hat;
    const anchor = fixed ? upperMount : rod.position;
    return { node, anchor, offset: node.position.distanceTo(anchor) * (fixed ? -1 : 1) };
  });
  const turn = new Quaternion(), delta = new Vector3(), axis = new Vector3();
  suspension.set(pivot, centerY => {
    // Equal-length wishbones swing on the longitudinal axis. Respect the
    // authored droop and bump stops even during a physics correction.
    const travel = MathUtils.clamp(centerY - hub.y, -.28, .23);
    turn.setFromAxisAngle(forward, Math.asin(travel / reach));
    delta.set(reach, 0, 0).applyQuaternion(turn);
    delta.x -= reach;
    pivot.position.copy(hub).add(delta);
    upright.position.copy(joint).add(delta);
    for (const { node, rest } of arms) node.quaternion.multiplyQuaternions(turn, rest);
    axis.copy(shaftVector).add(delta);
    shaft.scale.y = axis.length();
    shaft.quaternion.setFromUnitVectors(up, axis.normalize());

    rod.position.copy(lowerMount).applyQuaternion(turn).add(lower.position);
    axis.subVectors(upperMount, rod.position);
    rod.scale.y = axis.length();
    rod.quaternion.setFromUnitVectors(up, axis.normalize());
    coil.scale.y = rod.scale.y - gap;
    for (const { node, anchor, offset } of sleeves) {
      node.position.copy(anchor).addScaledVector(axis, offset);
      node.quaternion.copy(rod.quaternion);
    }
  });
}

export function bajaWheels(root: Object3D, steering: Group) {
  const sprung = root.getObjectByName("TT27_Sprung");
  if (!sprung) return;
  // Validate all four corners before reparenting anything. The original Baja
  // has no named rig and continues through the generic axle matcher.
  const corners = ["Front", "Rear"].flatMap(axle => ["Right", "Left"].map(side => {
    const tag = axle[0] + side[0] + "_";
    const tire = sprung.getObjectByName(`Tire_Empty_${axle}_${side}`);
    const roll = tire?.getObjectByName(tag + "Roll");
    const brake = tire?.getObjectByName(`Wheel_${axle}_${side}_Brake`);
    const parts = sprung.getObjectByName(tag + "Suspension");
    if (!tire || !roll || !brake || !parts) return;
    return { tire, roll, tag, parts, steers: axle === "Front" };
  }));
  if (!corners.every(corner => corner !== undefined)) return;
  return corners.map(({ tire, roll, tag, parts, steers }) => {
    const pivot = new Group(), spin = new Group();
    tire.getWorldPosition(pivot.position);
    root.parent?.worldToLocal(pivot.position);
    registerWheelHub(pivot);
    steering.add(pivot);
    // The brake stays under the steering pivot. Rim, tire and tread blocks
    // rotate together, while both spares stay attached to the bed.
    tire.position.set(0, 0, 0);
    pivot.add(tire, spin);
    spin.add(roll);
    bindSuspension(pivot, parts, tag);
    const definition = { name: steers ? "front" : "rear", steers,
      left: pivot.position.x < 0, center: pivot.position.toArray() };
    return { definition, pivot, spin };
  });
}
