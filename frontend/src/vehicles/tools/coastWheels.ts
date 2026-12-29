import { Box3, Group, Mesh, Vector3, type Object3D } from "three";
import { registerWheelHub } from "./wheelAxis.ts";

// These trial cars have rigid, separately authored exterior panels. Measure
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
    return { definition, pivot, spin };
  });
}
