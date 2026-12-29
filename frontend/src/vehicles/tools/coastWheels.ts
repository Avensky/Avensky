import { Box3, Group, Mesh, Vector3, type Object3D } from "three";
import { registerWheelHub } from "./wheelAxis.ts";

// The four body options have rigid, separately authored exterior panels. Measure
// only the tread, never the wider wheel plus caliper assembly or the fender.
export function coastHubs(root: Object3D) {
  root.updateMatrixWorld(true);
  return ["FL", "FR", "RL", "RR"].map(corner => {
    const wheel = root.getObjectByName("Wheel" + corner);
    const caliper = root.getObjectByName("Caliper" + corner);
    const tires = wheel?.children.filter(child => child instanceof Mesh && child.material.name === "Tire");
    if (!wheel || wheel.children.length !== 3 || !(caliper instanceof Mesh) ||
      !tires || tires.length !== 1 || !caliper.parent || caliper.parent === wheel) {
      throw Error("Incomplete Coast 86 wheel");
    }
    const bounds = new Box3().setFromObject(tires[0], true);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    if (!Number.isFinite(size.lengthSq() + center.lengthSq()) ||
      size.x < .15 || size.x > .40 || size.y < .5 || size.y > .8 ||
      Math.abs(size.z - size.y) > .015 || Math.abs(bounds.min.y) > .005 ||
      Math.abs(center.x) < .5 || Math.abs(center.z) < .8 ||
      (center.x < 0) !== corner.endsWith("L") || (center.z > 0) !== corner.startsWith("F")) {
      throw Error("Invalid Coast 86 hub");
    }
    return { wheel, caliper, center };
  });
}

export function bindCoastWheels(root: Object3D, steering: Group) {
  // Check all four before taking ownership of any part. Steering and body
  // share one local coordinate system under the same origin adjustment.
  return coastHubs(root).map(({ wheel, caliper, center }) => {
    const pivot = new Group(), spin = new Group();
    pivot.position.copy(center);
    registerWheelHub(pivot);
    steering.add(pivot);
    pivot.add(spin);
    pivot.attach(caliper);
    spin.attach(wheel);
    const definition = { name: wheel.name, left: center.x < 0, steers: center.z > 0, center: center.toArray() };
    // BRZ telemetry is [FL, FR, RL, RR], with FL/RL on positive X.
    // The Coast files have the opposite L/R naming convention.
    const sourceIndex = (definition.steers ? 0 : 2) + (center.x > 0 ? 0 : 1);
    return { definition, pivot, spin, sourceIndex };
  });
}

export type GarageWheelSource = { front: boolean; carrier: Group; radius: number; angle: number };

/** The garage has local-space hubs and wheel paths, not network poses. */
export function followGarageWheels(rig: { wheels: ReturnType<typeof bindCoastWheels>; radius: number },
  sources: readonly GarageWheelSource[]) {
  for (const wheel of rig.wheels) {
    const { steers, center } = wheel.definition;
    const source = sources.find(s => s.front === steers && s.carrier.position.x * center[0] > 0);
    if (!source || !(rig.radius > 0)) continue;
    wheel.pivot.rotation.y = steers ? source.carrier.rotation.y : 0;
    wheel.spin.rotation.x = source.angle * source.radius / rig.radius;
  }
}

/** BRZ rotors have a slight tilt. Their fitted axes always point toward +X.
 * Carry only the signed half-angle to the kit's straight local X axle. */
export function followCoastSpin(spin: Group, source: Group) {
  const { x, y, z, w } = source.quaternion;
  spin.quaternion.set((x < 0 ? -1 : 1) * Math.hypot(x, y, z), 0, 0, w);
}
