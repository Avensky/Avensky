import { Group, MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { registerWheelHub } from "./wheelAxis.ts";

const suspension = new WeakMap<Group, (centerY: number) => void>();
const up = new Vector3(0, 1, 0), forward = new Vector3(0, 0, 1);

// The mounted shell stays at the factory origin. Subtracting the tuned rest
// height here would erase a saved lift and leave the tires above the road.
// Keep the original donor's reference for older snapshots with a different radius.
export function bajaHubHeight(parkedY: number, localY: number, originY: number,
    radius: number, nominalY = radius - originY) {
  const trophy = Math.abs(radius - .47) < .0001;
  const travel = localY - (trophy ? radius - originY : nominalY);
  // The mechanical bump stop stays fixed. The longest permitted extension
  // is the 125 mm stock sag at 80% spring rate plus 20 mm of body lift.
  const drop = trophy ? .125 / .8 + .020 : .125;
  return Number.isFinite(travel) ? parkedY + MathUtils.clamp(travel, -drop, .155) : parkedY;
}

export function updateBajaSuspension(pivot: Group, centerY: number) {
  if (Number.isFinite(centerY)) suspension.get(pivot)?.(centerY);
}

// On the detailed export the tall coilovers pass through the drive shafts
// and upper arms. Mount each compact damper between the forward leg of its
// lower wishbone and the existing upper cross pin. Reuse the meshes in place.
export function fitBajaCoilovers(root: Object3D) {
  const sprung = root.getObjectByName("TT27_Sprung");
  if (!sprung) return;
  const kits = ["FR", "FL", "RR", "RL"].map(id => {
    const parts = sprung.getObjectByName(id + "_Suspension");
    if (!parts) return;
    const nodes = ["Lower0", "Lower1", "Upper0", "Upper1", "Mount0128", "Rod", "Foot", "Coil", "Hat", "Bypass"]
      .map(name => parts.getObjectByName(id + "_" + name));
    if (!nodes.every((n): n is Object3D => n?.parent === parts)) return;
    const [rearLeg, lower, aft, fore, mount, rod, foot, coil, hat, bypass] = nodes;
    const matches = (a: number, b: number) => Math.abs(a - b) < .00001;
    if (![rearLeg, lower, aft, fore].every(node => matches(node.scale.y, Math.hypot(.650, .222))) ||
        ![rearLeg, lower].every(node => matches(node.scale.x, .031) && matches(node.scale.z, .031)) ||
        !matches(mount.scale.y, .52) || !matches(rod.scale.y, .73913) || !matches(foot.scale.x, .088)) return;
    return { rearLeg, lower, aft, fore, mount, rod, foot, coil, hat, bypass, front: id[0] === "F" };
  });
  if (!kits.every(kit => kit !== undefined)) return;
  const restore = kits.flatMap(({ rearLeg, lower, aft, fore, rod, foot, coil, hat, bypass }) =>
    [rearLeg, lower, aft, fore, rod, foot, coil, hat, bypass].map(node => {
      const p = node.position.clone(), q = node.quaternion.clone(), s = node.scale.clone();
      return () => { node.position.copy(p); node.quaternion.copy(q); node.scale.copy(s); };
    }));
  for (const { rearLeg, lower, aft, fore, front, mount, rod, foot, coil, hat, bypass } of kits) {
    const along = (part: Object3D, distance: number) => up.clone().applyQuaternion(part.quaternion)
      .multiplyScalar(distance).add(part.position);
    // Leave room for the turned tire at full front bump on a bank.
    if (front) for (const leg of [rearLeg, lower]) leg.scale.x = leg.scale.z = .027;
    const spread = front ? .135 : .080;
    // Narrow the upper arms around the frame and clear the bed at bump.
    // Both ends move down equally on the pin and upright, retaining the
    // transverse lever length and the original arc through the full stroke.
    for (const arm of [aft, fore]) {
      const joint = along(arm, arm.scale.y);
      arm.position.copy(along(mount, mount.scale.y / 2 + (arm === fore ? spread : -spread)));
      arm.position.y -= .018;
      joint.y -= .018;
      joint.sub(arm.position);
      arm.scale.set(.020, joint.length(), .020);
      arm.quaternion.setFromUnitVectors(up, joint.normalize());
    }
    const top = along(mount, .460);
    rod.position.copy(along(lower, lower.scale.y / 2));
    const axis = top.clone().sub(rod.position);
    rod.scale.set(.013, axis.length(), .013);
    rod.quaternion.setFromUnitVectors(up, axis.normalize());
    const section = (node: Object3D, r: number, anchor: Vector3, offset: number, length: number) => {
      node.position.copy(anchor).addScaledVector(axis, offset);
      node.quaternion.copy(rod.quaternion);
      node.scale.set(r, length, r);
    };
    section(foot, .038, rod.position, .132, .013);
    section(hat, .038, top, -.070, .013);
    section(bypass, .023, top, -.188, .188);
    // The spring mesh is already 88 mm in radius. Seat it between both caps.
    section(coil, .038 / .088, rod.position, .145, rod.scale.y - .215);
  }
  return () => { for (const reset of restore) reset(); };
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
  if (!Number.isFinite(reach) || Math.abs(reach) < .28) return;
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
  return (centerY: number) => {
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
  };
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
    const pivot = new Group();
    tire.getWorldPosition(pivot.position);
    root.parent?.worldToLocal(pivot.position);
    const move = bindSuspension(pivot, parts, tag);
    if (!move) return;
    return { tire, roll, pivot, move, steers: axle === "Front" };
  }));
  // A partial named rig must stay intact. Don't let the generic round-part
  // matcher pull tire meshes out of an assembly with a missing linkage.
  if (!corners.every(corner => corner !== undefined)) return [];
  return corners.map(({ tire, roll, pivot, move, steers }) => {
    const spin = new Group();
    suspension.set(pivot, move);
    registerWheelHub(pivot);
    steering.add(pivot);
    // The brake stays under the steering pivot. Rim, tire and tread blocks
    // rotate together, while both spares stay attached to the bed.
    tire.position.set(0, 0, 0);
    pivot.add(tire, spin);
    spin.add(roll);
    const definition = { name: steers ? "front" : "rear", steers,
      left: pivot.position.x < 0, center: pivot.position.toArray() };
    return { definition, pivot, spin };
  });
}
