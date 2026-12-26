import { seatSupra98Hub } from "./factoryWheelFit.ts";
import { Box3, Group, Matrix4, Mesh, Vector3, type Object3D } from "three";

import { measuredWheelHub } from "./vehicleVisualRig.ts";
import { prepareSocketAxis, registerWheelHub } from "./wheelAxis.ts";
import { fittedSupraWheels } from "./supraVisualRig.ts";
import { extractBrzWheels } from "./brzWheelRig.ts";

const workshopWheels = new WeakMap<Object3D, { axle: Vector3; radius?: number }>();
export function workshopWheelFit(hub: Object3D) { return workshopWheels.get(hub); }

// Apply once, only to the owned, unmounted inspection copy. The driving rig owns its own pivots.
export function prepareWorkshopHubs(root: Object3D, model: string) {
  if (model === "brz") {
    if (root.children.some(child => workshopWheels.has(child))) return;
    for (const wheel of extractBrzWheels(root)) {
      if (!wheel) continue;
      // Keep the named hub as the suspension target. The inner group spins
      // independently so applying a ride-height or tire-width tune cannot erase it.
      const corner = wheel.corner.toUpperCase();
      wheel.carrier.name = "WHEEL_" + corner;
      wheel.spin.name = "SPIN_" + corner;
      wheel.spin.children[0].name += "_SOURCE";
      root.attach(wheel.carrier);
      workshopWheels.set(wheel.carrier, wheel);
    }
    return;
  }
  const corners = ["FL", "FR", "RL", "RR"];
  if (model === "supra") {
    if (root.getObjectByName("WHEEL_FL")) return;
    for (const [i, wheel] of fittedSupraWheels(root).entries()) {
      if (!wheel) continue;
      wheel.carrier.name = "WHEEL_" + corners[i];
      wheel.spinner.name = "SPIN_" + corners[i];
      root.attach(wheel.carrier);
      workshopWheels.set(wheel.carrier, { axle: wheel.axleAxis! });
    }
    return;
  }
  if (model !== "supra-1998") {
    for (const corner of corners) {
      if (model === "ae86") {
        const wheel = root.getObjectByName("Wheel_" + corner);
        if (!wheel || workshopWheels.has(wheel)) continue;
        const { carrier, spin } = measuredWheelHub(wheel, [wheel]);
        carrier.name = wheel.name;
        wheel.name += "_SOURCE";
        spin.name = "SPIN_" + corner;
        root.attach(carrier);
        workshopWheels.set(carrier, { axle: new Vector3(1, 0, 0) });
        continue;
      }
      const hub = root.getObjectByName("WHEEL_" + corner) ?? root.getObjectByName(corner + "_WHEEL");
      if (!hub || workshopWheels.has(hub)) continue;
      const axle = prepareSocketAxis(hub, model, corner);
      workshopWheels.set(hub, { axle });
    }
    return;
  }
  if (root.getObjectByName("WHEEL_FL")) return;
  root.updateWorldMatrix(true, true);
  const undoRoot = root.matrixWorld.clone().invert();
  const list = corners.map((corner) => ({
    corner,
    bounds: new Box3(),
    parts: [] as { obj: Mesh; matrix: Matrix4 }[],
  }));
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    let member = false;
    for (let n: Object3D | null = obj; n && n !== root; n = n.parent) {
      const name = String(n.userData.name ?? n.name);
      if (/^wheel(?:[._]\d+)?$/i.test(name)) {
        member = true;
        break;
      }
    }
    if (!member) return;
    const matrix = new Matrix4().multiplyMatrices(undoRoot, obj.matrixWorld);
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const box = (obj.geometry.boundingBox as Box3).clone().applyMatrix4(matrix);
    const p = box.getCenter(new Vector3());
    const group = list[(p.z > 0 ? 0 : 2) + (p.x < 0 ? 0 : 1)];
    if ([obj.material].flat().some((m) => /^wheel\.0$/i.test(m.name))) group.bounds.union(box);
    group.parts.push({ obj, matrix });
  });
  // Reject partial imports before touching the scene.
  if (list.some((x) => x.bounds.isEmpty() || x.parts.some((p) => p.obj.children.length))) return;
  for (const { corner, bounds, parts } of list) {
    const carrier = new Group();
    carrier.name = "WHEEL_" + corner;
    carrier.position.copy(bounds.getCenter(new Vector3()));
    carrier.updateMatrix();
    root.add(carrier);
    registerWheelHub(carrier);
    const spin = new Group();
    spin.name = "SPIN_" + corner;
    carrier.add(spin);
    const inverse = carrier.matrix.clone().invert();
    seatSupra98Hub(carrier.position);
    for (const { obj, matrix } of parts) {
      obj.matrix.multiplyMatrices(inverse, matrix);
      obj.matrixAutoUpdate = false;
      obj.matrixWorldNeedsUpdate = true;
      spin.add(obj);
    }
  }
  root.updateWorldMatrix(true, true);
}
